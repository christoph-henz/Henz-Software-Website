<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Service;

use App\Accounting\Assets\Repository\AssetAuditRepository;
use App\Accounting\Assets\Repository\AssetCategoryRepository;
use App\Accounting\Assets\Repository\AssetDepreciationRepository;
use App\Accounting\Assets\Repository\AssetDisposalRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Service\AccountingService;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class AssetDisposalService
{
    public function __construct(
        private readonly Database $db,
        private readonly AssetRepository $assets,
        private readonly AssetCategoryRepository $categories,
        private readonly AssetDepreciationRepository $depreciations,
        private readonly AssetDisposalRepository $disposals,
        private readonly AssetAuditRepository $audit,
        private readonly AccountingService $accounting,
        private readonly DepreciationCalculator $calculator,
    ) {
    }

    public function preview(int $assetId, array $input, AccountingAccessContext $access): array
    {
        $asset = $this->assets->find($assetId, $access);
        if ($asset === null) {
            throw new HttpException('Asset not found', 404);
        }
        if ($asset['status'] === 'DISPOSED') {
            throw new HttpException('Asset is already disposed', 409);
        }
        $date = (string) ($input['disposal_date'] ?? '');
        $this->validDate($date);
        $basis = Money::fromDecimal($asset['depreciable_basis']);
        $posted = Money::fromDecimal($this->assets->accumulatedDepreciation($assetId, $access));
        $year = (int) substr($date, 0, 4);
        $assetForDisposal = $asset;
        $assetForDisposal['disposal_date'] = $date;
        $partial = $this->calculator->forYear($assetForDisposal, $year, $posted->minorUnits);
        $finalDep = new Money('EUR', max(0, $partial['amount']));
        $bookValue = new Money('EUR', max(0, $basis->minorUnits - $posted->minorUnits - $finalDep->minorUnits));
        $proceeds = Money::fromDecimal($input['disposal_proceeds'] ?? '0.00');
        $gainLoss = $proceeds->minorUnits - $bookValue->minorUnits;
        return [
            'asset_id' => $assetId,
            'disposal_date' => $date,
            'final_depreciation_amount' => $finalDep->decimal(),
            'book_value' => $bookValue->decimal(),
            'disposal_proceeds' => $proceeds->decimal(),
            'gain_loss_amount' => (new Money('EUR', $gainLoss))->decimal(),
            'accumulated_before' => $posted->decimal(),
            'warnings' => $this->warnings($input, $asset, $bookValue, $proceeds),
        ];
    }

    public function dispose(int $assetId, array $input, AccountingAccessContext $access): array
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        $preview = $this->preview($assetId, $input, $access);
        return $this->db->transaction(function () use ($assetId, $input, $preview, $access): array {
            $asset = $this->assets->find($assetId, $access, true);
            if ($asset === null || $asset['status'] === 'DISPOSED') {
                throw new HttpException('Asset cannot be disposed', 409);
            }
            $category = $this->categories->find((int) $asset['category_id'], $access);
            $finalDep = Money::fromDecimal($preview['final_depreciation_amount']);
            $bookings = [];
            if ($finalDep->minorUnits > 0) {
                $posted = Money::fromDecimal(
                    $this->assets->accumulatedDepreciation($assetId, $access)
                );
                $booking = $this->accounting->create([
                    'booking_date' => $preview['disposal_date'],
                    'voucher_date' => $preview['disposal_date'],
                    'payment_date' => $preview['disposal_date'],
                    'description' => 'Abschreibung bis Anlagenabgang · ' . $asset['asset_number'],
                    'booking_type' => 'EXPENSE',
                    'status' => 'POSTED',
                    'net_amount' => $finalDep->decimal(),
                    'tax_amount' => '0.00',
                    'gross_amount' => $finalDep->decimal(),
                    'currency_code' => 'EUR',
                    'account_id' => (int) ($category['account_id'] ?? 0),
                    'eur_category_id' => (int) ($category['depreciation_eur_category_id'] ?? 0),
                    'source_type' => 'asset_disposal_depreciation',
                    'source_reference' => 'asset:' . $assetId . ':disposal:' . $preview['disposal_date'],
                    'source_id' => $assetId,
                ], $access);
                $bookings[] = $booking;
                $this->depreciations->insertDepreciation([
                    'asset_id' => $assetId,
                    'pool_id' => null,
                    'run_id' => null,
                    'fiscal_year' => (int) substr($preview['disposal_date'], 0, 4),
                    'depreciation_date' => $preview['disposal_date'],
                    'period_start' => substr($preview['disposal_date'], 0, 4) . '-01-01',
                    'period_end' => $preview['disposal_date'],
                    'depreciation_type' => 'DISPOSAL',
                    'calculation_basis' => $asset['depreciable_basis'],
                    'depreciation_amount' => $finalDep->decimal(),
                    'accumulated_depreciation' => $posted->add($finalDep)->decimal(),
                    'book_value' => $preview['book_value'],
                    'booking_id' => (int) $booking['id'],
                    'source_reference' => 'asset:' . $assetId . ':disposal:' . $preview['disposal_date'],
                    'status' => 'POSTED',
                    'calculation_data' => $preview,
                ], $access);
            }
            $gainLoss = Money::fromDecimal($preview['gain_loss_amount']);
            if ($gainLoss->minorUnits !== 0) {
                $isGain = $gainLoss->minorUnits > 0;
                $amount = new Money('EUR', abs($gainLoss->minorUnits));
                $categoryId = (int) ($isGain
                    ? ($category['disposal_gain_eur_category_id'] ?? 0)
                    : ($category['disposal_loss_eur_category_id'] ?? 0));
                $accountId = (int) ($category['disposal_account_id'] ?? 0);
                if ($accountId <= 0 || $categoryId <= 0) {
                    throw new HttpException(
                        'Disposal account and gain/loss EÜR category must be configured',
                        422
                    );
                }
                $booking = $this->accounting->create([
                    'booking_date' => $preview['disposal_date'],
                    'voucher_date' => $preview['disposal_date'],
                    'payment_date' => $preview['disposal_date'],
                    'description' => ($isGain ? 'Veräußerungsgewinn' : 'Veräußerungsverlust') . ' · ' . $asset['asset_number'],
                    'booking_type' => $isGain ? 'INCOME' : 'EXPENSE',
                    'status' => 'POSTED',
                    'net_amount' => $amount->decimal(),
                    'tax_amount' => '0.00',
                    'gross_amount' => $amount->decimal(),
                    'currency_code' => 'EUR',
                    'account_id' => $accountId,
                    'eur_category_id' => $categoryId,
                    'source_type' => 'asset_disposal_result',
                    'source_reference' => 'asset:' . $assetId . ':result:' . $preview['disposal_date'],
                    'source_id' => $assetId,
                ], $access);
                $bookings[] = $booking;
            }
            $disposalId = $this->disposals->create([
                ...$preview,
                'asset_id' => $assetId,
                'disposal_type' => (string) ($input['disposal_type'] ?? 'OTHER'),
                'tax_amount' => $input['tax_amount'] ?? '0.00',
                'notes' => $input['notes'] ?? null,
                'booking_id' => isset($bookings[0]['id']) ? (int) $bookings[0]['id'] : null,
            ], $access);
            $this->assets->updateStatus($assetId, 'DISPOSED', $preview['disposal_date'], $access);
            $this->audit->log('asset', $assetId, 'disposed', $asset, [
                'disposal_id' => $disposalId,
                'preview' => $preview,
                'bookings' => array_column($bookings, 'id'),
            ], $access);
            return ['disposal_id' => $disposalId, 'preview' => $preview, 'bookings' => $bookings];
        });
    }

    private function warnings(array $input, array $asset, Money $bookValue, Money $proceeds): array
    {
        $warnings = [];
        if ((bool) ($input['vat_effects_reviewed'] ?? false) === false
            && $proceeds->minorUnits > 0) {
            $warnings[] = 'Umsatzsteuerliche Folgen der Veräußerung manuell prüfen.';
        }
        if ($asset['depreciation_method'] === 'POOL') {
            $warnings[] = 'Der Sammelposten läuft auch nach dem Abgang gemäß Poolregelung weiter; keine vorzeitige Einzelauflösung.';
        }
        if ($bookValue->minorUnits === 0) {
            $warnings[] = 'Die Anlage ist vollständig abgeschrieben.';
        }
        return $warnings;
    }

    private function validDate(string $date): void
    {
        $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
        if ($parsed === false || $parsed->format('Y-m-d') !== $date) {
            throw new HttpException('Invalid disposal date', 422);
        }
    }
}
