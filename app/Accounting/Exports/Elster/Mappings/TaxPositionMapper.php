<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Mappings;

final class TaxPositionMapper
{
    /** @return array<string, array<string, mixed>> */
    public function forYear(int $year): array
    {
        if ($year < 2026) {
            throw new \InvalidArgumentException('Tax export mappings are not configured before 2026.');
        }
        return [
            'EUER' => [
                'kind' => 'internal-workpaper',
                'positions' => [
                    'business_income' => ['source' => 'BUSINESS_INCOME', 'label' => 'Betriebseinnahmen'],
                    'vat_payment' => ['source' => 'VAT_PAYMENT', 'label' => 'Umsatzsteuerzahlungen/-erstattungen'],
                    'operating_expenses' => ['source' => 'OPERATING_EXPENSE', 'label' => 'Betriebsausgaben'],
                    'input_vat' => ['source' => 'INPUT_VAT', 'label' => 'Vorsteuer'],
                    'depreciation' => ['source' => 'DEPRECIATION', 'label' => 'Abschreibungen'],
                    'non_deductible_expenses' => ['source' => 'NON_DEDUCTIBLE_EXPENSE', 'label' => 'Nicht abzugsfähige Betriebsausgaben'],
                    'private_withdrawals' => ['source' => 'PRIVATE_WITHDRAWAL', 'label' => 'Privatentnahmen'],
                    'private_deposits' => ['source' => 'PRIVATE_DEPOSIT', 'label' => 'Privateinlagen'],
                    'other_adjustments' => ['source' => 'ADJUSTMENT', 'label' => 'Sonstige Korrekturen'],
                ],
            ],
            'USTVA' => [
                'kind' => 'internal-workpaper',
                'positions' => [
                    'taxable_turnover_19' => ['source' => 'VAT_RATE_19_OUTPUT', 'label' => 'Steuerpflichtige Umsätze 19 %'],
                    'output_tax_19' => ['source' => 'VAT_RATE_19_OUTPUT_TAX', 'label' => 'Umsatzsteuer 19 %'],
                    'taxable_turnover_7' => ['source' => 'VAT_RATE_7_OUTPUT', 'label' => 'Steuerpflichtige Umsätze 7 %'],
                    'output_tax_7' => ['source' => 'VAT_RATE_7_OUTPUT_TAX', 'label' => 'Umsatzsteuer 7 %'],
                    'input_tax' => ['source' => 'INPUT_VAT', 'label' => 'Abziehbare Vorsteuer'],
                ],
            ],
            'UST' => [
                'kind' => 'internal-workpaper',
                'positions' => [
                    'year_output_tax' => ['source' => 'VAT_OUTPUT_TOTAL', 'label' => 'Geschuldete Umsatzsteuer'],
                    'year_input_tax' => ['source' => 'VAT_INPUT_TOTAL', 'label' => 'Abziehbare Vorsteuer'],
                    'year_balance' => ['source' => 'VAT_BALANCE', 'label' => 'Abschluss-Zahllast/-Erstattung'],
                ],
            ],
            'GEWST' => [
                'kind' => 'internal-workpaper',
                'positions' => [
                    'business_profit' => ['source' => 'EUR_PROFIT', 'label' => 'Gewinn laut Gewinnermittlung'],
                    'additions' => ['source' => 'MANUAL_MISSING', 'label' => 'Hinzurechnungen nach § 8 GewStG'],
                    'deductions' => ['source' => 'MANUAL_MISSING', 'label' => 'Kürzungen nach § 9 GewStG'],
                    'trade_tax_allowance' => ['source' => 'PROFILE', 'label' => 'Freibetrag'],
                ],
            ],
        ];
    }
}
