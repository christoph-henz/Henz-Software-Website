<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Services;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Exports\Elster\Contracts\TaxExporterInterface;
use App\Accounting\Exports\Elster\Domain\ValidationResult;
use App\Accounting\Exports\Elster\Exporters\EuerTaxExporter;
use App\Accounting\Exports\Elster\Exporters\GewStTaxExporter;
use App\Accounting\Exports\Elster\Exporters\UstTaxExporter;
use App\Accounting\Exports\Elster\Exporters\UstvaTaxExporter;
use App\Accounting\Exports\Elster\Repository\TaxExportRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class ElsterExportService
{
    private const TYPES = [
        'EUER' => 'Einnahmenüberschussrechnung',
        'USTVA' => 'Umsatzsteuervoranmeldung',
        'UST' => 'Umsatzsteuer-Jahreserklärung',
        'GEWST' => 'Gewerbesteuererklärung',
    ];

    /** @var array<string, TaxExporterInterface> */
    private array $exporters;

    public function __construct(
        private readonly Database $db,
        private readonly AccountingCatalogRepository $catalog,
        private readonly TaxExportRepository $exports,
        private readonly TaxDataProvider $provider,
        private readonly AccountingAuditRepository $audit,
        EuerTaxExporter $euer,
        UstvaTaxExporter $ustva,
        UstTaxExporter $ust,
        GewStTaxExporter $gewst,
    ) {
        $this->exporters = [
            'EUER' => $euer,
            'USTVA' => $ustva,
            'UST' => $ust,
            'GEWST' => $gewst,
        ];
    }

    public function availableTypes(int $chartId, int $year, AccountingAccessContext $access): array
    {
        $chart = $this->catalog->findChart($chartId, $access);
        if ($chart === null) {
            throw new HttpException('Accounting chart not found', 404);
        }
        $profile = $this->exports->profile($chartId, $access);
        $result = [];
        foreach (self::TYPES as $type => $label) {
            $version = $this->exports->activeVersion($type, $year, $access);
            $enabled = true;
            $reason = null;
            if ($type === 'EUER' && (($profile['profit_determination'] ?? 'EUR') !== 'EUR')) {
                $enabled = false;
                $reason = 'Gewinnermittlungsart ist nicht EÜR.';
            }
            if ($type === 'USTVA' && (int) ($chart['is_vat_liable'] ?? 1) === 0) {
                $enabled = false;
                $reason = 'Kleinunternehmerregelung nach § 19 UStG.';
            }
            $result[] = [
                'type' => $type,
                'label' => $label,
                'enabled' => $enabled,
                'disabled_reason' => $reason,
                'xml_available' => true,
                'pdf_available' => true,
                'xml_official' => (bool) ($version['supports_official_xml'] ?? false),
                'pdf_official' => (bool) ($version['supports_official_pdf'] ?? false),
                'schema_version' => $version['schema_version'] ?? null,
                'form_version' => $version['form_version'] ?? null,
                'official_source_url' => $version['official_source_url'] ?? null,
            ];
        }
        return $result;
    }

    public function preview(
        string $type,
        int $chartId,
        int $taxYear,
        string $from,
        string $to,
        AccountingAccessContext $access
    ): array {
        $exporter = $this->exporter($type);
        $context = $this->context($type, $chartId, $taxYear, $from, $to, $access);
        $validation = $exporter->validate($context);
        $preview = $this->safePreview($exporter, $context);
        return [
            'tax_type' => $type,
            'tax_year' => $taxYear,
            'period_from' => $from,
            'period_to' => $to,
            'preview' => $preview,
            'validations' => $validation->items,
            'can_export' => !$validation->hasErrors(),
            'official_xml' => (bool) ($context['version']['supports_official_xml'] ?? false),
            'official_pdf' => (bool) ($context['version']['supports_official_pdf'] ?? false),
        ];
    }

    public function export(
        string $type,
        int $chartId,
        int $taxYear,
        string $from,
        string $to,
        string $format,
        AccountingAccessContext $access
    ): array {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        $format = strtoupper($format);
        if (!in_array($format, ['XML', 'PDF'], true)) {
            throw new HttpException('Invalid export format', 422);
        }
        $exporter = $this->exporter($type);
        $context = $this->context($type, $chartId, $taxYear, $from, $to, $access);
        $validation = $exporter->validate($context);
        if ($validation->hasErrors()) {
            throw new HttpException('Tax export has blocking validation errors', 422);
        }
        return $this->db->transaction(function () use (
            $exporter, $context, $type, $chartId, $taxYear, $from, $to, $format, $access
        ): array {
            $result = $exporter->export($context, $format);
            if ($result->filePath === null) {
                throw new HttpException('Tax export could not be generated', 500);
            }
            $version = $context['version'] ?? [];
            $warnings = count(array_filter(
                $result->validations,
                static fn (array $item): bool => ($item['severity'] ?? '') === 'WARNING'
            ));
            $errors = count(array_filter(
                $result->validations,
                static fn (array $item): bool => ($item['severity'] ?? '') === 'ERROR'
            ));
            $snapshot = $result->payload;
            unset($snapshot['source_snapshot']);
            $snapshot['source_summary'] = $context['source_summary'] ?? [];
            $exportId = $this->exports->createExport([
                'chart_of_accounts_id' => $chartId,
                'tax_type' => $type,
                'tax_year' => $taxYear,
                'period_from' => $from,
                'period_to' => $to,
                'export_format' => $format,
                'schema_version' => $version['schema_version'] ?? null,
                'form_version' => $version['form_version'] ?? null,
                'data_basis' => 'posted_payment_flows',
                'is_official_format' => $result->official ? 1 : 0,
                'status' => 'CREATED',
                'file_path' => $result->filePath,
                'checksum_sha256' => $result->checksumSha256,
                'source_snapshot' => $snapshot,
                'warnings_count' => $warnings,
                'errors_count' => $errors,
            ], $result->validations, $access);
            $export = $this->exports->find($exportId, $access);
            $this->audit->log('tax_export', $exportId, 'created', null, $export, $access);
            return [
                'export' => $export,
                'validations' => $this->exports->validations($exportId, $access),
                'official_format' => $result->official,
            ];
        });
    }

    public function history(AccountingAccessContext $access): array
    {
        return $this->exports->all($access);
    }

    public function show(int $id, AccountingAccessContext $access): array
    {
        $export = $this->exports->find($id, $access);
        if ($export === null) {
            throw new HttpException('Tax export not found', 404);
        }
        return [
            'export' => $export,
            'validations' => $this->exports->validations($id, $access),
        ];
    }

    public function downloadPath(int $id, AccountingAccessContext $access): string
    {
        $export = $this->exports->find($id, $access);
        if ($export === null) {
            throw new HttpException('Tax export not found', 404);
        }
        $path = base_path((string) ($export['file_path'] ?? ''));
        $root = realpath(base_path('storage/accounting/tax-exports'));
        $absolute = realpath($path);
        if ($root === false || $absolute === false
            || !str_starts_with($absolute, $root . DIRECTORY_SEPARATOR)
            || !is_file($absolute)) {
            throw new HttpException('Tax export file not found', 404);
        }
        return $absolute;
    }

    private function context(
        string $type,
        int $chartId,
        int $taxYear,
        string $from,
        string $to,
        AccountingAccessContext $access
    ): array {
        $this->validateDates($taxYear, $from, $to);
        $this->validateWithinPeriod($chartId, $from, $to, $access);
        $context = $this->provider->collect($chartId, $taxYear, $from, $to, $type, $access);
        $context['version'] = $this->exports->activeVersion($type, $taxYear, $access) ?? [];
        return $context;
    }

    private function validateDates(int $year, string $from, string $to): void
    {
        $dates = [];
        foreach ([$from, $to] as $date) {
            $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
            if ($parsed === false || $parsed->format('Y-m-d') !== $date) {
                throw new HttpException('Invalid tax export date range', 422);
            }
            $dates[] = $parsed;
        }

        [$fromDate, $toDate] = $dates;
        if ($fromDate > $toDate
            || (int) $fromDate->format('Y') !== $year
            || (int) $toDate->format('Y') !== $year) {
            throw new HttpException('Tax export dates must be within the selected tax year', 422);
        }
    }

    private function validateWithinPeriod(
        int $chartId,
        string $from,
        string $to,
        AccountingAccessContext $access
    ): void {
        $contained = false;
        foreach ($this->catalog->periods($access) as $period) {
            if ((int) $period['chart_of_accounts_id'] !== $chartId) {
                continue;
            }
            if ($from >= (string) $period['start_date']
                && $to <= (string) $period['end_date']) {
                $contained = true;
                break;
            }
        }
        if (!$contained) {
            throw new HttpException('Tax export range must be within an accounting period', 422);
        }
    }

    private function exporter(string $type): TaxExporterInterface
    {
        $type = strtoupper($type);
        if (!isset($this->exporters[$type])) {
            throw new HttpException('Unsupported tax type', 422);
        }
        return $this->exporters[$type];
    }

    private function safePreview(TaxExporterInterface $exporter, array $context): array
    {
        return $exporter->preview($context);
    }
}
