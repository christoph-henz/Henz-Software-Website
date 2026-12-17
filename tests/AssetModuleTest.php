<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Accounting\Assets\Service\DepreciationCalculator;
use App\Accounting\Domain\Money;

function assetAssert(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$calculator = new DepreciationCalculator();

$rule = [
    'gwg_limit' => '800.00',
    'pool_lower_limit' => '250.01',
    'pool_upper_limit' => '1000.00',
];
$category = [
    'is_movable' => 1,
    'is_depreciable' => 1,
    'supports_computer_rule' => 1,
];

$gwg = $calculator->recommendation([
    'acquisition_cost_net' => '799.99',
    'acquisition_incidental_costs' => '0.00',
    'discounts' => '0.00',
    'non_deductible_input_tax' => '0.00',
    'is_movable' => true,
    'is_depreciable' => true,
    'is_independently_usable' => true,
    'is_asset_treatment' => true,
], $rule, $category);
assetAssert($gwg['recommended_method'] === 'IMMEDIATE_GWG', 'Costs up to 800 EUR must qualify for GWG review.');

$aboveGwg = $calculator->recommendation([
    'acquisition_cost_net' => '1000.01',
    'is_movable' => true,
    'is_depreciable' => true,
    'is_independently_usable' => true,
    'is_asset_treatment' => true,
], $rule, $category);
assetAssert($aboveGwg['recommended_method'] === 'LINEAR', 'Costs above 1000 EUR must require regular depreciation.');

$pool = $calculator->recommendation([
    'acquisition_cost_net' => '600.00',
    'is_movable' => true,
    'is_depreciable' => true,
    'is_independently_usable' => true,
    'is_asset_treatment' => true,
    'use_pool' => true,
], $rule, $category);
assetAssert($pool['recommended_method'] === 'POOL', 'Eligible assets must allow the annual pool election.');

$notIndependent = $calculator->recommendation([
    'acquisition_cost_net' => '100.00',
    'is_independently_usable' => false,
    'is_movable' => true,
    'is_depreciable' => true,
    'is_asset_treatment' => true,
], $rule, $category);
assetAssert($notIndependent['recommended_method'] === 'MANUAL_REVIEW', 'Non-independent goods must not be auto-classified as GWG.');

$basis = $calculator->capitalizableBasis([
    'acquisition_cost_net' => '1000.00',
    'acquisition_incidental_costs' => '50.00',
    'discounts' => '25.00',
    'non_deductible_input_tax' => '190.00',
    'deductible_input_tax' => '0.00',
]);
assetAssert($basis === 121500, 'Capitalizable basis must include non-deductible VAT and incidental costs and subtract discounts.');

$schedule = $calculator->linearSchedule('3000.00', '2026-10-01', 36);
assetAssert(count($schedule) === 4, 'Under-year linear depreciation must produce the first partial year and final year.');
assetAssert($schedule[0]->amount->minorUnits === 24999, 'Three full monthly amounts must be depreciated in the acquisition year.');
assetAssert($schedule[count($schedule) - 1]->bookValue->minorUnits === 0, 'Linear schedule must fully depreciate in the final year.');
assetAssert(
    array_sum(array_map(static fn ($item): int => $item->amount->minorUnits, $schedule)) === 300000,
    'Linear schedule must exactly allocate the complete basis.'
);

$centSchedule = $calculator->linearSchedule('100.01', '2026-01-01', 36);
assetAssert(
    array_sum(array_map(static fn ($item): int => $item->amount->minorUnits, $centSchedule)) === 10001,
    'Rounding remainder must be allocated in the final depreciation year.'
);

$computer = $calculator->recommendation([
    'acquisition_cost_net' => '1800.00',
    'is_movable' => true,
    'is_depreciable' => true,
    'is_independently_usable' => true,
    'is_asset_treatment' => true,
    'computer_rule_applied' => true,
], $rule, $category);
assetAssert($computer['recommended_method'] === 'IMMEDIATE_SPECIAL', 'Documented computer rule must support one-year treatment.');

$nonDepreciable = $calculator->recommendation([
    'acquisition_cost_net' => '50.00',
    'is_movable' => true,
    'is_depreciable' => false,
    'is_independently_usable' => true,
    'is_asset_treatment' => true,
], $rule, $category);
assetAssert($nonDepreciable['recommended_method'] === 'MANUAL_REVIEW', 'Non-depreciable goods must require review.');

$asset = [
    'depreciable_basis' => '1200.00',
    'depreciation_start_date' => '2026-10-01',
    'depreciation_method' => 'LINEAR',
    'useful_life_months' => 12,
    'disposal_date' => null,
];
$partial2026 = $calculator->forYear($asset, 2026, 0);
assetAssert($partial2026['amount'] === 30000, 'A disposal-capable linear calculation must prorate 3 months.');
$disposed = $asset;
$disposed['disposal_date'] = '2026-11-30';
$partialDisposal = $calculator->forYear($disposed, 2026, 0);
assetAssert($partialDisposal['amount'] === 20000, 'Final depreciation must stop at the disposal month.');

$poolAsset = [
    'depreciable_basis' => '1000.00',
    'depreciation_method' => 'POOL',
    'depreciation_start_date' => '2026-08-01',
];
$pool2026 = $calculator->forYear($poolAsset, 2026, 0);
assetAssert($pool2026['amount'] === 0, 'Pool allocation is handled by the pool run, not the individual linear calculator.');

$migration = (string) file_get_contents(dirname(__DIR__) . '/database/migrations/migration_0022_add_accounting_assets.sql');
foreach ([
    'accounting_assets',
    'accounting_asset_categories',
    'accounting_asset_acquisitions',
    'accounting_asset_depreciations',
    'accounting_asset_disposals',
    'accounting_asset_pools',
    'accounting_asset_pool_entries',
    'accounting_depreciation_runs',
    'accounting_depreciation_rules',
    'accounting_asset_audit_log',
] as $table) {
    assetAssert(str_contains($migration, 'CREATE TABLE IF NOT EXISTS ' . $table), 'Missing asset table: ' . $table);
}
assetAssert(!str_contains(strtoupper($migration), ' FLOAT ') && !str_contains(strtoupper($migration), ' DOUBLE '), 'Asset financial values must never use floating point types.');
assetAssert(str_contains($migration, '800.00') && str_contains($migration, '250.01') && str_contains($migration, '1000.00'), '2026 GWG and pool thresholds must be versioned in the migration.');

echo "Asset module checks passed.\n";
