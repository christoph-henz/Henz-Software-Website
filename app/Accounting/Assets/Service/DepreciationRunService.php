<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Service;

use App\Accounting\Assets\Repository\AssetCategoryRepository;
use App\Accounting\Assets\Repository\AssetDepreciationRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Service\AccountingService;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class DepreciationRunService
{
    public function __construct(
        private readonly Database $db,
        private readonly AssetRepository $assets,
        private readonly AssetCategoryRepository $categories,
        private readonly AssetDepreciationRepository $depreciations,
        private readonly AccountingCatalogRepository $catalog,
        private readonly AccountingService $accounting,
        private readonly DepreciationCalculator $calculator,
    ) {
    }

    public function preview(int $chartId, int $year, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $existing = $this->depreciations->findRun($chartId, $year, $access);
        if ($existing !== null) {
            if ((string) $existing['status'] === 'POSTED') {
                return [
                    'run' => $existing,
                    'items' => json_decode((string) $existing['calculation_snapshot'], true)['items'] ?? [],
                    'warnings' => ['already_posted' => 'AfA-Lauf wurde bereits abgeschlossen.'],
                    'errors' => [],
                ];
            }
            $snapshot = json_decode((string) $existing['calculation_snapshot'], true);
            return [
                'run' => $existing,
                'items' => is_array($snapshot['items'] ?? null) ? $snapshot['items'] : [],
                'warnings' => is_array($snapshot['warnings'] ?? null) ? $snapshot['warnings'] : [],
                'errors' => is_array($snapshot['errors'] ?? null) ? $snapshot['errors'] : [],
            ];
        }
        $period = $this->periodForYear($chartId, $year, $access);
        if ($period === null) {
            throw new HttpException('No accounting period for fiscal year', 409);
        }
        $assets = $this->assets->all($access, ['chart_id' => $chartId]);
        $items = [];
        $warnings = [];
        $errors = [];
        $total = 0;
        foreach ($assets as $asset) {
            $status = (string) $asset['status'];
            if ($status === 'REVIEW') {
                $warnings[] = $this->warning('ASSET_REVIEW', 'Anlage steht zur Prüfung: ' . $asset['asset_number']);
                continue;
            }
            if ($asset['depreciation_method'] === 'POOL') {
                $poolAge = $year - (int) substr((string) $asset['acquisition_date'], 0, 4);
                $depreciation = $this->poolDepreciation($asset, $poolAge);
            } else {
                $posted = Money::fromDecimal(
                    $this->assets->accumulatedDepreciation((int) $asset['id'], $access)
                )->minorUnits;
                $depreciation = $this->calculator->forYear($asset, $year, $posted);
            }
            if (($depreciation['amount'] ?? 0) <= 0) {
                continue;
            }
            $category = $this->categories->find((int) $asset['category_id'], $access);
            $mapping = $this->categories->accountingIdsForMethod(
                (int) $asset['category_id'],
                (string) $asset['depreciation_method'],
                $access
            );
            if ((int) $mapping['account_id'] <= 0 || (int) $mapping['eur_category_id'] <= 0) {
                $errors[] = $this->error(
                    'MISSING_DEPRECIATION_MAPPING',
                    'Abschreibungskonto und EÜR-Kategorie fehlen für Anlage ' . $asset['asset_number'] . '.',
                    (string) $asset['id']
                );
            }
            $amount = $depreciation['amount'];
            $total += $amount;
            $items[] = [
                'asset_id' => (int) $asset['id'],
                'pool_id' => isset($asset['pool_id']) ? (int) $asset['pool_id'] : null,
                'asset_number' => (string) $asset['asset_number'],
                'asset_name' => (string) $asset['name'],
                'category_id' => (int) $asset['category_id'],
                'account_id' => (int) $mapping['account_id'],
                'eur_category_id' => (int) $mapping['eur_category_id'],
                'depreciation_type' => $asset['depreciation_method'] === 'IMMEDIATE_GWG'
                    ? 'GWG_IMMEDIATE'
                    : ($asset['depreciation_method'] === 'IMMEDIATE_SPECIAL'
                        ? 'SPECIAL_IMMEDIATE'
                        : ($asset['depreciation_method'] === 'POOL'
                            ? 'POOL'
                            : 'TAX_LINEAR')),
                'period_start' => (string) $depreciation['period_start'],
                'period_end' => (string) $depreciation['period_end'],
                'calculation_basis' => (string) $asset['depreciable_basis'],
                'depreciation_amount' => (new Money('EUR', $amount))->decimal(),
                'accumulated_depreciation' => (new Money('EUR', $depreciation['accumulated']))->decimal(),
                'book_value' => (new Money('EUR', $depreciation['book_value']))->decimal(),
                'source_reference' => sprintf('asset:%d:%d:%s', (int) $asset['id'], $year, strtolower((string) $asset['depreciation_method'])),
            ];
        }
        $snapshot = [
            'items' => $items,
            'warnings' => $warnings,
            'errors' => $errors,
            'warning_count' => count($warnings),
            'error_count' => count($errors),
            'total_amount' => (new Money('EUR', $total))->decimal(),
        ];
        $runId = $this->depreciations->createRun(
            $chartId,
            $year,
            sprintf('AFA-%d-%d', $chartId, $year),
            $snapshot,
            $access
        );
        return array_merge($snapshot, [
            'run' => $this->depreciations->findRun($chartId, $year, $access),
            'run_id' => $runId,
        ]);
    }

    public function post(int $chartId, int $year, AccountingAccessContext $access): array
    {
        $preview = $this->preview($chartId, $year, $access);
        if (($preview['errors'] ?? []) !== []) {
            throw new HttpException('Depreciation run has blocking errors', 422);
        }
        $runId = (int) ($preview['run']['id'] ?? 0);
        if ((string) ($preview['run']['status'] ?? '') === 'POSTED') {
            return $preview;
        }
        return $this->db->transaction(function () use ($preview, $runId, $year, $access): array {
            $total = 0;
            foreach ($preview['items'] as $item) {
                $source = (string) $item['source_reference'];
                if ($this->depreciations->hasPostedSource($source, $access)) {
                    continue;
                }
                $amount = Money::fromDecimal($item['depreciation_amount']);
                $booking = $this->accounting->create([
                    'booking_date' => (string) $item['period_end'],
                    'voucher_date' => (string) $item['period_end'],
                    'payment_date' => (string) $item['period_end'],
                    'description' => 'AfA ' . $year . ' · ' . $item['asset_number'] . ' · ' . $item['asset_name'],
                    'booking_type' => 'EXPENSE',
                    'status' => 'POSTED',
                    'net_amount' => $amount->decimal(),
                    'tax_amount' => '0.00',
                    'gross_amount' => $amount->decimal(),
                    'currency_code' => 'EUR',
                    'account_id' => (int) $item['account_id'],
                    'eur_category_id' => (int) $item['eur_category_id'],
                    'source_type' => 'depreciation',
                    'source_reference' => $source,
                    'source_id' => (int) $item['asset_id'],
                ], $access);
                $depreciationId = $this->depreciations->insertDepreciation([
                    ...$item,
                    'run_id' => $runId,
                    'fiscal_year' => $year,
                    'depreciation_date' => $item['period_end'],
                    'period_start' => $item['period_start'],
                    'period_end' => $item['period_end'],
                    'booking_id' => (int) $booking['id'],
                    'source_reference' => $source,
                    'status' => 'POSTED',
                    'calculation_data' => $item,
                ], $access);
                $total += $amount->minorUnits;
                $asset = $this->assets->find((int) $item['asset_id'], $access, true);
                if ($asset !== null && Money::fromDecimal($item['book_value'])->minorUnits === 0) {
                    $this->assets->updateStatus((int) $item['asset_id'], 'FULLY_DEPRECIATED', null, $access);
                }
                unset($depreciationId);
            }
            $this->depreciations->markRunPosted($runId, (new Money('EUR', $total))->decimal(), $access);
            return $this->preview($preview['run']['chart_of_accounts_id'], $year, $access);
        });
    }

    private function poolDepreciation(array $asset, int $age): array
    {
        if ($age < 0 || $age > 4) {
            return [
                'amount' => 0,
                'accumulated' => 0,
                'book_value' => 0,
                'period_start' => sprintf('%d-01-01', (int) substr((string) $asset['acquisition_date'], 0, 4) + max(0, $age)),
                'period_end' => sprintf('%d-12-31', (int) substr((string) $asset['acquisition_date'], 0, 4) + max(0, $age)),
            ];
        }
        $basis = Money::fromDecimal($asset['depreciable_basis'])->minorUnits;
        $annual = intdiv($basis, 5);
        $amount = $age === 4 ? $basis - ($annual * 4) : $annual;
        $accumulated = $annual * $age + $amount;
        return [
            'amount' => $amount,
            'accumulated' => $accumulated,
            'book_value' => max(0, $basis - $accumulated),
            'period_start' => sprintf('%04d-01-01', (int) substr((string) $asset['acquisition_date'], 0, 4) + $age),
            'period_end' => sprintf('%04d-12-31', (int) substr((string) $asset['acquisition_date'], 0, 4) + $age),
        ];
    }

    private function periodForYear(int $chartId, int $year, AccountingAccessContext $access): ?array
    {
        foreach ($this->catalog->periods($access) as $period) {
            if ((int) $period['chart_of_accounts_id'] === $chartId && (int) $period['year'] === $year) {
                return $period;
            }
        }
        return null;
    }

    private function warning(string $code, string $message): array
    {
        return ['severity' => 'WARNING', 'code' => $code, 'message' => $message];
    }

    private function error(string $code, string $message, string $reference): array
    {
        return ['severity' => 'ERROR', 'code' => $code, 'message' => $message, 'reference' => $reference];
    }

    private function requireView(AccountingAccessContext $access): void
    {
        if (!$access->canView()) {
            throw new HttpException('Forbidden', 403);
        }
    }
}
