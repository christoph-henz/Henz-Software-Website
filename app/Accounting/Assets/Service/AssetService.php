<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Service;

use App\Accounting\Assets\Repository\AssetAcquisitionRepository;
use App\Accounting\Assets\Repository\AssetAuditRepository;
use App\Accounting\Assets\Repository\AssetCategoryRepository;
use App\Accounting\Assets\Repository\AssetDepreciationRepository;
use App\Accounting\Assets\Repository\AssetPoolRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\BookingRepository;
use App\Accounting\Service\AccountingService;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class AssetService
{
    public function __construct(
        private readonly Database $db,
        private readonly AssetRepository $assets,
        private readonly AssetCategoryRepository $categories,
        private readonly AssetAcquisitionRepository $acquisitions,
        private readonly AssetDepreciationRepository $depreciations,
        private readonly AssetPoolRepository $pools,
        private readonly AssetAuditRepository $audit,
        private readonly AccountingCatalogRepository $catalog,
        private readonly BookingRepository $bookings,
        private readonly AccountingService $accounting,
        private readonly DepreciationCalculator $calculator,
    ) {
    }

    public function proposal(array $input, AccountingAccessContext $access): array
    {
        $this->requireManage($access);
        $category = $this->categories->find((int) ($input['category_id'] ?? 0), $access);
        if ($category === null) {
            throw new HttpException('Asset category not found', 422);
        }
        $year = (int) substr((string) ($input['acquisition_date'] ?? ''), 0, 4);
        $rule = $this->depreciations->ruleForYear($year, $access);
        if ($rule === null) {
            throw new HttpException('No depreciation rule configured for acquisition year', 409);
        }
        $basisMinor = $this->calculator->capitalizableBasis($input);
        $recommendation = $this->calculator->recommendation($input, $rule, $category);
        $requestedMethod = strtoupper((string) ($input['depreciation_method'] ?? $recommendation['recommended_method']));
        $life = (int) ($input['useful_life_months'] ?? 0);
        $computer = (bool) ($input['computer_rule_applied'] ?? false);
        if ($requestedMethod === 'IMMEDIATE_SPECIAL' && !$computer) {
            throw new HttpException('The computer/software special rule requires explicit confirmation', 422);
        }
        if ($requestedMethod === 'LINEAR' && $life <= 0) {
            throw new HttpException('A useful life is required for linear depreciation', 422);
        }
        return [
            'recommendation' => $recommendation,
            'depreciable_basis' => (new Money('EUR', $basisMinor))->decimal(),
            'rule' => [
                'id' => (int) $rule['id'],
                'year' => (int) $rule['tax_year'],
                'version' => (string) $rule['version'],
                'gwg_limit' => (string) $rule['gwg_limit'],
                'pool_lower_limit' => (string) $rule['pool_lower_limit'],
                'pool_upper_limit' => (string) $rule['pool_upper_limit'],
                'recording_limit' => (string) $rule['recording_limit'],
                'computer_useful_life_months' => (int) $rule['computer_useful_life_months'],
                'pool_useful_life_months' => (int) $rule['pool_useful_life_months'],
                'source_url' => (string) ($rule['source_url'] ?? ''),
            ],
            'category' => $category,
        ];
    }

    public function create(array $input, AccountingAccessContext $access): array
    {
        $this->requireManage($access);
        $proposal = $this->proposal($input, $access);
        $method = strtoupper((string) ($input['depreciation_method'] ?? $proposal['recommendation']['recommended_method']));
        if ($method === 'EXPENSE') {
            throw new HttpException('Expense treatment is managed in the booking module and is not an asset', 422);
        }
        $this->validateInput($input, $method, $proposal);

        return $this->db->transaction(function () use ($input, $access, $proposal, $method): array {
            $chartId = (int) $input['chart_of_accounts_id'];
            $invoiceLinkId = (int) ($input['invoice_link_id'] ?? 0);
            $capitalizationCorrections = [];
            if ($invoiceLinkId > 0) {
                foreach ($this->bookings->postedPaymentBookingsForInvoice($invoiceLinkId, $access) as $paymentBooking) {
                    $capitalizationCorrections[] = $this->accounting->reverseForAssetCapitalization(
                        (int) $paymentBooking['id'],
                        (string) ($input['acquisition_date'] ?? $paymentBooking['payment_date']),
                        'Aktivierung von Rechnung ' . (string) ($input['invoice_number'] ?? $invoiceLinkId),
                        $access
                    );
                }
            }
            $sourceBookingId = (int) ($input['source_booking_id'] ?? 0);
            if ($sourceBookingId > 0) {
                $sourceBooking = $this->bookings->find($sourceBookingId, $access, true);
                if ($sourceBooking === null) {
                    throw new HttpException('Source booking not found', 422);
                }
                if ((string) $sourceBooking['status'] === 'POSTED') {
                    $capitalizationCorrections[] = $this->accounting->reverseForAssetCapitalization(
                        $sourceBookingId,
                        (string) ($input['acquisition_date'] ?? $sourceBooking['payment_date'] ?? date('Y-m-d')),
                        'Aktivierung aus Buchung ' . $sourceBooking['booking_number'],
                        $access
                    );
                }
            }
            $basis = (new Money('EUR', $this->calculator->capitalizableBasis($input)))->decimal();
            $life = $method === 'IMMEDIATE_GWG'
                ? 12
                : ($method === 'POOL'
                    ? (int) $proposal['rule']['pool_useful_life_months']
                    : ($method === 'IMMEDIATE_SPECIAL'
                        ? (int) $proposal['rule']['computer_useful_life_months']
                        : (int) $input['useful_life_months']));
            $assetId = $this->assets->create([
                ...$input,
                'asset_number' => $input['asset_number'] ?? $this->assets->reserveNumber($chartId),
                'description' => $input['description'] ?? null,
                'rule_id' => (int) $proposal['rule']['id'],
                'depreciable_basis' => $basis,
                'acquisition_cost_gross' => $this->moneyOr($input['acquisition_cost_gross'] ?? null, $basis),
                'depreciation_method' => $method,
                'useful_life_months' => $life,
                'depreciation_start_date' => $input['depreciation_start_date']
                    ?? $input['commissioning_date']
                    ?? $input['acquisition_date'],
                'computer_rule_applied' => $method === 'IMMEDIATE_SPECIAL' ? 1 : 0,
                'opening_book_value' => $basis,
                'source_rule_reference' => $proposal['rule']['source_url'],
                'status' => (bool) ($input['needs_review'] ?? false) ? 'REVIEW' : 'ACTIVE',
            ], $access);
            $this->acquisitions->create([
                'asset_id' => $assetId,
                'acquisition_date' => $input['acquisition_date'],
                'description' => $input['acquisition_description'] ?? 'Initial acquisition',
                'amount_net' => $input['acquisition_cost_net'],
                'deductible_input_tax' => $input['deductible_input_tax'] ?? '0.00',
                'non_deductible_input_tax' => $input['non_deductible_input_tax'] ?? '0.00',
                'incidental_costs' => $input['acquisition_incidental_costs'] ?? '0.00',
                'discount' => $input['discounts'] ?? '0.00',
                'capitalizable_amount' => $basis,
                'invoice_link_id' => $input['invoice_link_id'] ?? null,
                'voucher_id' => $input['voucher_id'] ?? null,
                'booking_id' => $sourceBookingId > 0 ? $sourceBookingId : null,
                'source_reference' => 'asset:' . $assetId . ':initial',
            ], $access);
            if ($method === 'POOL') {
                $pool = $this->pools->findForYear(
                    $chartId,
                    (int) substr((string) $input['acquisition_date'], 0, 4),
                    $access,
                    true
                );
                if ($pool === null) {
                    $poolId = $this->pools->create([
                        'chart_of_accounts_id' => $chartId,
                        'pool_number' => sprintf('POOL-%d', (int) substr((string) $input['acquisition_date'], 0, 4)),
                        'fiscal_year' => (int) substr((string) $input['acquisition_date'], 0, 4),
                        'name' => 'Sammelposten ' . substr((string) $input['acquisition_date'], 0, 4),
                        'rule_id' => (int) $proposal['rule']['id'],
                    ], $access);
                } else {
                    $poolId = (int) $pool['id'];
                }
                $this->pools->addAsset(
                    $poolId,
                    $assetId,
                    (string) $input['acquisition_date'],
                    $basis,
                    $access
                );
            }
            $asset = $this->assets->find($assetId, $access);
            $this->audit->log('asset', $assetId, 'created', null, $asset, $access);
            foreach ($capitalizationCorrections as $correction) {
                $this->audit->log('asset', $assetId, 'expense_reversed_for_capitalization', null, $correction, $access);
            }
            return $asset ?? [];
        });
    }

    private function validateInput(array $input, string $method, array $proposal): void
    {
        foreach (['chart_of_accounts_id', 'name', 'category_id', 'acquisition_date'] as $field) {
            if (!isset($input[$field]) || $input[$field] === '') {
                throw new HttpException('Missing required asset field: ' . $field, 422);
            }
        }
        if ($method === 'POOL' && $proposal['recommendation']['recommended_method'] !== 'POOL'
            && !(($input['use_pool'] ?? false) && $proposal['recommendation']['eligible'])) {
            throw new HttpException('Asset is not eligible for pool treatment', 422);
        }
        if (!in_array($method, [
            'LINEAR', 'IMMEDIATE_GWG', 'POOL', 'IMMEDIATE_SPECIAL',
        ], true)) {
            throw new HttpException('Invalid depreciation method', 422);
        }
        if ((int) ($input['useful_life_months'] ?? 0) <= 0 && $method === 'LINEAR') {
            throw new HttpException('Useful life is required', 422);
        }
    }

    private function moneyOr(mixed $value, string $fallback): string
    {
        return $value === null || $value === '' ? $fallback : Money::fromDecimal($value)->decimal();
    }

    private function requireManage(AccountingAccessContext $access): void
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
    }
}
