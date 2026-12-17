<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Exports\Elster\Repository\TaxExportRepository;
use App\Accounting\Exports\Elster\Services\ElsterExportService;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Controllers\Api\BaseApiController;
use App\Core\Exceptions\NotFoundHttpException;
use App\Core\Http\Request;
use App\Core\Http\Response;

final class TaxExportAdminController extends BaseApiController
{
    public function __construct(
        private readonly ElsterExportService $taxExports,
        private readonly TaxExportRepository $repository,
        private readonly AccountingCatalogRepository $catalog,
    ) {
    }

    public function availableTypes(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $access = $this->access($request);
        $chartId = (int) $request->query('chart_id', 0);
        $year = (int) $request->query('year', date('Y'));
        if ($chartId <= 0) {
            return $this->fail('Validation failed', 422, ['chart_id' => ['required']]);
        }
        return $this->ok([
            'types' => $this->taxExports->availableTypes($chartId, $year, $access),
        ]);
    }

    public function years(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $periods = $this->catalog->periods($this->access($request));
        $years = array_values(array_unique(array_map(
            static fn (array $period): int => (int) $period['year'],
            $periods
        )));
        rsort($years);
        return $this->ok(['years' => $years, 'periods' => $periods]);
    }

    public function profile(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $chartId = (int) $request->query('chart_id', 0);
        if ($chartId <= 0) {
            return $this->fail('Validation failed', 422, ['chart_id' => ['required']]);
        }
        return $this->ok([
            'profile' => $this->repository->profile($chartId, $this->access($request)),
        ]);
    }

    public function saveProfile(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $access = $this->manage($request);
        $data = $request->all();
        $chartId = (int) ($data['chart_of_accounts_id'] ?? 0);
        if ($chartId <= 0 || trim((string) ($data['taxpayer_name'] ?? '')) === ''
            || trim((string) ($data['legal_form'] ?? '')) === '') {
            return $this->fail('Validation failed', 422, [
                'profile' => ['name_legal_form_and_chart_required'],
            ]);
        }
        $data['profit_determination'] = strtoupper((string) ($data['profit_determination'] ?? 'EUR'));
        $data['ustva_cycle'] = strtoupper((string) ($data['ustva_cycle'] ?? 'NONE'));
        if (!in_array($data['profit_determination'], ['EUR', 'BALANCE'], true)
            || !in_array($data['ustva_cycle'], ['NONE', 'MONTHLY', 'QUARTERLY', 'ANNUAL'], true)) {
            return $this->fail('Validation failed', 422, ['profile' => ['invalid_enum']]);
        }
        $id = $this->repository->saveProfile($chartId, $data, $access);
        return $this->ok([
            'profile_id' => $id,
            'profile' => $this->repository->profile($chartId, $access),
        ]);
    }

    public function history(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        return $this->ok(['exports' => $this->taxExports->history($this->access($request))]);
    }

    public function validateExport(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        return $this->ok($this->preview($request));
    }

    public function export(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $access = $this->manage($request);
        $input = $this->exportInput($request);
        $validation = $this->taxExports->preview(
            $input['type'],
            $input['chart_id'],
            $input['tax_year'],
            $input['from'],
            $input['to'],
            $access
        );
        if (!$validation['can_export']) {
            return $this->fail('Tax export has blocking validation errors', 422, [
                'validations' => $validation['validations'],
            ]);
        }
        return $this->ok($this->taxExports->export(
            $input['type'],
            $input['chart_id'],
            $input['tax_year'],
            $input['from'],
            $input['to'],
            strtoupper((string) ($request->input('format') ?? 'PDF')),
            $access
        ), 201);
    }

    public function show(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        return $this->ok($this->taxExports->show(
            (int) $request->attribute('id', 0),
            $this->access($request)
        ));
    }

    public function download(Request $request): Response
    {
        if ($response = $this->migrationRequired()) {
            return $response;
        }
        $access = $this->access($request);
        $id = (int) $request->attribute('id', 0);
        $detail = $this->taxExports->show($id, $access);
        $path = $this->taxExports->downloadPath($id, $access);
        $export = $detail['export'];
        $extension = strtolower((string) ($export['export_format'] ?? 'pdf')) === 'xml' ? 'xml' : 'pdf';
        $mime = $extension === 'xml' ? 'application/xml; charset=utf-8' : 'application/pdf';
        $body = file_get_contents($path);
        if ($body === false) {
            throw new NotFoundHttpException('Tax export file could not be read');
        }
        return new Response($body, 200, [
            'Content-Type' => $mime,
            'Content-Disposition' => 'attachment; filename="tax-export-'
                . (int) $export['id'] . '-' . strtolower((string) $export['tax_type']) . '.' . $extension . '"',
            'Content-Length' => (string) strlen($body),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** @return array<string, mixed> */
    private function preview(Request $request): array
    {
        $input = $this->exportInput($request);
        return $this->taxExports->preview(
            $input['type'],
            $input['chart_id'],
            $input['tax_year'],
            $input['from'],
            $input['to'],
            $this->access($request)
        );
    }

    /** @return array{type:string,chart_id:int,tax_year:int,from:string,to:string} */
    private function exportInput(Request $request): array
    {
        $data = $request->all();
        $type = strtoupper((string) ($request->attribute('type', $data['tax_type'] ?? '')));
        $chartId = (int) ($data['chart_id'] ?? 0);
        $year = (int) ($data['tax_year'] ?? 0);
        $from = (string) ($data['from'] ?? sprintf('%d-01-01', $year));
        $to = (string) ($data['to'] ?? sprintf('%d-12-31', $year));
        if ($type === 'EÜR') {
            $type = 'EUER';
        }
        $errors = [];
        if ($chartId <= 0) {
            $errors['chart_id'][] = 'required';
        }
        if ($year < 2026) {
            $errors['tax_year'][] = 'invalid';
        }
        if (!in_array($type, ['EUER', 'USTVA', 'UST', 'GEWST'], true)) {
            $errors['tax_type'][] = 'invalid';
        }
        if ($errors !== []) {
            throw new \App\Core\Exceptions\ValidationHttpException($errors);
        }
        return [
            'type' => $type,
            'chart_id' => $chartId,
            'tax_year' => $year,
            'from' => $from,
            'to' => $to,
        ];
    }

    private function access(Request $request): AccountingAccessContext
    {
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $user = $request->session()[$sessionKey] ?? [];
        $permissions = is_array($user['permissions'] ?? null) ? $user['permissions'] : [];
        $id = isset($user['id']) ? (int) $user['id'] : null;
        return AccountingAccessContext::user($id, $permissions);
    }

    private function manage(Request $request): AccountingAccessContext
    {
        $access = $this->access($request);
        if (!$access->canManage()) {
            throw new \App\Core\Exceptions\HttpException('Forbidden', 403);
        }
        return $access;
    }

    private function migrationRequired(): ?Response
    {
        $pdo = app(\App\Core\Database\Database::class)->connection();
        $statement = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.tables
             WHERE table_schema = DATABASE()
               AND table_name IN (
                   "accounting_tax_profiles",
                   "accounting_tax_form_versions",
                   "accounting_tax_exports",
                   "accounting_tax_export_validations"
               )'
        );
        $statement->execute();
        if ((int) $statement->fetchColumn() === 4) {
            return null;
        }
        return $this->fail('Tax export migration required', 503, [
            'migration' => ['0021_add_tax_exports.sql'],
        ]);
    }
}
