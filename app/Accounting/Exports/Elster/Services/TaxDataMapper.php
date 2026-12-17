<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Services;

use App\Accounting\Domain\Money;

final class TaxDataMapper
{
    /** @param array<string, mixed> $context */
    public function eur(array $context): array
    {
        $categories = [];
        $income = 0;
        $expense = 0;
        $privateDeposits = 0;
        $privateWithdrawals = 0;
        foreach ($context['bookings'] as $booking) {
            foreach ($booking['entries'] as $entry) {
                $section = (string) ($entry['eur_section'] ?? '');
                if ($section === '') {
                    continue;
                }
                $minor = Money::fromDecimal($entry['amount'])->minorUnits;
                $signed = ($entry['side'] ?? '') === ($entry['eur_report_side'] ?? '') ? $minor : -$minor;
                $categories[$section] = ($categories[$section] ?? 0) + $signed;
                if ($section === 'BUSINESS_INCOME') {
                    $income += $signed;
                } elseif (in_array($section, [
                    'OPERATING_EXPENSE', 'DEPRECIATION', 'ADJUSTMENT',
                ], true)) {
                    $expense += $signed;
                } elseif ($section === 'PRIVATE_DEPOSIT') {
                    $privateDeposits += $signed;
                } elseif ($section === 'PRIVATE_WITHDRAWAL') {
                    $privateWithdrawals += $signed;
                }
            }
        }
        return [
            'business_income_minor' => $income,
            'business_expenses_minor' => $expense,
            'private_deposits_minor' => $privateDeposits,
            'private_withdrawals_minor' => $privateWithdrawals,
            'profit_minor' => $income - $expense,
            'categories_minor' => $categories,
        ];
    }

    /** @param array<string, mixed> $context */
    public function vat(array $context): array
    {
        $rates = [];
        $outputTax = 0;
        $inputTax = 0;
        $unclassified = [];
        foreach ($context['bookings'] as $booking) {
            $tax = Money::fromDecimal($booking['tax_amount'] ?? '0.00')->minorUnits;
            if ($tax === 0) {
                continue;
            }
            $net = Money::fromDecimal($booking['net_amount'] ?? '0.00')->minorUnits;
            $rate = $net > 0 ? $this->classifyRate($tax, $net) : null;
            if ($rate === null) {
                $unclassified[] = [
                    'booking_id' => (int) $booking['id'],
                    'booking_number' => (string) $booking['booking_number'],
                    'tax_amount_minor' => $tax,
                ];
                continue;
            }
            $key = (string) $rate;
            $direction = (string) ($booking['source_type'] ?? '') === 'payment_reversal'
                || (int) ($booking['reverses_booking_id'] ?? 0) > 0 ? -1 : 1;
            $signedNet = $net * $direction;
            $signedTax = $tax * $direction;
            if ($booking['booking_type'] === 'INCOME') {
                $rates[$key]['output_net_minor'] = ($rates[$key]['output_net_minor'] ?? 0) + $signedNet;
                $rates[$key]['output_tax_minor'] = ($rates[$key]['output_tax_minor'] ?? 0) + $signedTax;
                $outputTax += $signedTax;
            } elseif ($booking['booking_type'] === 'EXPENSE') {
                $rates[$key]['input_net_minor'] = ($rates[$key]['input_net_minor'] ?? 0) + $signedNet;
                $rates[$key]['input_tax_minor'] = ($rates[$key]['input_tax_minor'] ?? 0) + $signedTax;
                $inputTax += $signedTax;
            }
        }
        return [
            'rates' => $rates,
            'output_tax_minor' => $outputTax,
            'input_tax_minor' => $inputTax,
            'balance_minor' => $outputTax - $inputTax,
            'unclassified_tax_bookings' => $unclassified,
        ];
    }

    /** @param array<string, mixed> $context */
    public function tradeTax(array $context, array $eur): array
    {
        $profile = $context['profile'] ?? [];
        $profit = (int) $eur['profit_minor'];
        $additionRate = $profile['trade_tax_addition_rate'] ?? null;
        $allowance = $profile['trade_tax_allowance'] ?? null;
        $additions = 0;
        $deductions = 0;
        $tradeIncome = $profit + $additions - $deductions;
        $allowanceMinor = $allowance !== null ? Money::fromDecimal($allowance)->minorUnits : 0;
        $taxableTradeIncome = max(0, $tradeIncome - $allowanceMinor);
        $assessmentBase = $additionRate !== null
            ? (int) round($taxableTradeIncome * (float) $additionRate)
            : null;
        $municipalityRate = $profile['municipality_trade_tax_rate'] ?? null;
        $estimatedTax = $assessmentBase !== null && $municipalityRate !== null
            ? (int) round($assessmentBase * (float) $municipalityRate / 100)
            : null;
        return [
            'business_profit_minor' => $profit,
            'additions_minor' => $additions,
            'deductions_minor' => $deductions,
            'trade_income_minor' => $tradeIncome,
            'allowance_minor' => $allowanceMinor,
            'taxable_trade_income_minor' => $taxableTradeIncome,
            'assessment_base_minor' => $assessmentBase,
            'estimated_trade_tax_minor' => $estimatedTax,
        ];
    }

    private function classifyRate(int $taxMinor, int $netMinor): ?int
    {
        $ratio = $taxMinor / $netMinor;
        if (abs($ratio - 0.07) <= 0.003) {
            return 7;
        }
        if (abs($ratio - 0.19) <= 0.003) {
            return 19;
        }
        return null;
    }
}
