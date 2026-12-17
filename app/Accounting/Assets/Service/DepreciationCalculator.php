<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Service;

use App\Accounting\Assets\Domain\DepreciationScheduleItem;
use App\Accounting\Assets\Domain\DepreciationMethod;
use App\Accounting\Domain\Money;
use DateTimeImmutable;
use InvalidArgumentException;

final class DepreciationCalculator
{
    /** @return array<string, mixed> */
    public function recommendation(array $input, array $rule, array $category): array
    {
        $basis = $this->capitalizableBasis($input);
        $movable = (bool) ($input['is_movable'] ?? $category['is_movable'] ?? false);
        $depreciable = (bool) ($input['is_depreciable'] ?? $category['is_depreciable'] ?? false);
        $independent = (bool) ($input['is_independently_usable'] ?? true);
        $assetTreatment = (bool) ($input['is_asset_treatment'] ?? true);
        $gwgLimit = Money::fromDecimal($rule['gwg_limit'] ?? '0.00')->minorUnits;
        $poolLower = Money::fromDecimal($rule['pool_lower_limit'] ?? '0.00')->minorUnits;
        $poolUpper = Money::fromDecimal($rule['pool_upper_limit'] ?? '0.00')->minorUnits;
        $computerRule = (bool) ($input['computer_rule_applied'] ?? false)
            && (bool) ($category['supports_computer_rule'] ?? false);

        if (!$assetTreatment) {
            return ['recommended_method' => 'EXPENSE', 'eligible' => false, 'reason' => 'Als laufende Betriebsausgabe eingeordnet.'];
        }
        if (!$movable || !$depreciable || !$independent) {
            return ['recommended_method' => 'MANUAL_REVIEW', 'eligible' => false, 'reason' => 'GWG-Voraussetzungen nicht vollständig erfüllt; steuerliche Prüfung erforderlich.'];
        }
        if ((bool) ($input['use_pool'] ?? false) && $basis > $poolLower && $basis <= $poolUpper) {
            return ['recommended_method' => 'POOL', 'eligible' => true, 'reason' => 'Sammelpostenwertebereich erfüllt; Wahlrechtsausübung erforderlich.'];
        }
        if ($basis <= $gwgLimit) {
            return ['recommended_method' => 'IMMEDIATE_GWG', 'eligible' => true, 'reason' => 'GWG-Grenze nicht überschritten.'];
        }
        if ($computerRule) {
            return ['recommended_method' => 'IMMEDIATE_SPECIAL', 'eligible' => true, 'reason' => 'Einjährige Computer-/Software-Nutzungsdauer nach dokumentierter BMF-Regelung gewählt.'];
        }
        return ['recommended_method' => 'LINEAR', 'eligible' => false, 'reason' => 'Reguläre lineare AfA; Nutzungsdauer anhand amtlicher AfA-Tabelle prüfen.'];
    }

    public function capitalizableBasis(array $input): int
    {
        $currency = strtoupper((string) ($input['currency_code'] ?? 'EUR'));
        $net = Money::fromDecimal($input['acquisition_cost_net'] ?? '0.00', $currency);
        $incidental = Money::fromDecimal($input['acquisition_incidental_costs'] ?? '0.00', $currency);
        $discount = Money::fromDecimal($input['discounts'] ?? '0.00', $currency);
        $nonDeductibleTax = Money::fromDecimal($input['non_deductible_input_tax'] ?? '0.00', $currency);
        $basis = $net->add($incidental)->add($nonDeductibleTax)->subtract($discount);
        if ($basis->minorUnits < 0) {
            throw new InvalidArgumentException('Capitalizable acquisition cost must not be negative.');
        }
        return $basis->minorUnits;
    }

    /** @return list<DepreciationScheduleItem> */
    public function linearSchedule(
        string $basis,
        string $startDate,
        int $lifeMonths,
        string $currency = 'EUR',
        ?string $disposalDate = null
    ): array {
        if ($lifeMonths <= 0) {
            throw new InvalidArgumentException('Useful life must be positive.');
        }
        $start = $this->date($startDate);
        $end = $disposalDate === null ? null : $this->date($disposalDate);
        $basisMoney = Money::fromDecimal($basis, $currency);
        $basisMinor = $basisMoney->minorUnits;
        $monthlyMinor = intdiv($basisMinor, $lifeMonths);
        $remainder = $basisMinor % $lifeMonths;
        $accumulated = 0;
        $schedule = [];
        $remainingMonths = $lifeMonths;
        $cursor = $start->modify('first day of this month');
        while ($remainingMonths > 0) {
            $yearStart = $start > $cursor ? $start : $cursor;
            $yearEndCandidate = new DateTimeImmutable($cursor->format('Y') . '-12-31');
            if ($end !== null && $end < $yearEndCandidate) {
                $yearEndCandidate = $end;
            }
            if ($yearEndCandidate < $yearStart) {
                break;
            }
            $monthsInYear = min($remainingMonths, $this->inclusiveMonths($yearStart, $yearEndCandidate));
            $amount = $monthlyMinor * $monthsInYear;
            if ($remainingMonths - $monthsInYear <= 0) {
                $amount += $remainder;
                $remainder = 0;
            }
            $amount = min($amount, $basisMinor - $accumulated);
            $accumulated += $amount;
            $schedule[] = new DepreciationScheduleItem(
                (int) $yearStart->format('Y'),
                $yearStart->format('Y-m-d'),
                $yearEndCandidate->format('Y-m-d'),
                $basisMoney,
                new Money($currency, $amount),
                new Money($currency, $accumulated),
                new Money($currency, max(0, $basisMinor - $accumulated)),
                DepreciationMethod::Linear
            );
            $remainingMonths -= $monthsInYear;
            $cursor = new DateTimeImmutable(((int) $cursor->format('Y') + 1) . '-01-01');
        }
        return $schedule;
    }

    /** @return array{amount:int,accumulated:int,book_value:int,period_start:string,period_end:string} */
    public function forYear(array $asset, int $year, int $postedAccumulated = 0): array
    {
        $basisMinor = Money::fromDecimal($asset['depreciable_basis'])->minorUnits;
        $method = DepreciationMethod::from((string) $asset['depreciation_method']);
        $start = $asset['depreciation_start_date'];
        $startYear = (int) substr((string) $start, 0, 4);
        $yearStart = sprintf('%04d-01-01', $year);
        $yearEnd = sprintf('%04d-12-31', $year);
        $disposal = isset($asset['disposal_date']) ? (string) $asset['disposal_date'] : null;
        $end = $disposal !== null && $disposal < $yearEnd ? $disposal : $yearEnd;
        if ($year < $startYear || $start > $end) {
            return [
                'amount' => 0, 'accumulated' => $postedAccumulated,
                'book_value' => max(0, $basisMinor - $postedAccumulated),
                'period_start' => $yearStart, 'period_end' => $end,
            ];
        }
        if ($method === DepreciationMethod::ImmediateGwg || $method === DepreciationMethod::ImmediateSpecial) {
            $amount = $year === $startYear ? max(0, $basisMinor - $postedAccumulated) : 0;
            $accumulated = $postedAccumulated + $amount;
            return [
                'amount' => $amount, 'accumulated' => $accumulated,
                'book_value' => max(0, $basisMinor - $accumulated),
                'period_start' => max($start, $yearStart), 'period_end' => $end,
            ];
        }
        if ($method === DepreciationMethod::Pool) {
            return [
                'amount' => 0, 'accumulated' => $postedAccumulated,
                'book_value' => max(0, $basisMinor - $postedAccumulated),
                'period_start' => $yearStart, 'period_end' => $yearEnd,
            ];
        }
        $schedule = $this->linearSchedule(
            (string) $asset['depreciable_basis'],
            (string) $start,
            (int) $asset['useful_life_months'],
            'EUR',
            $disposal
        );
        $item = null;
        foreach ($schedule as $candidate) {
            if ($candidate->year === $year) {
                $item = $candidate;
                break;
            }
        }
        if ($item === null) {
            return [
                'amount' => 0, 'accumulated' => $postedAccumulated,
                'book_value' => max(0, $basisMinor - $postedAccumulated),
                'period_start' => $yearStart, 'period_end' => $end,
            ];
        }
        $remaining = max(0, $basisMinor - $postedAccumulated);
        $amount = min($item->amount->minorUnits, $remaining);
        return [
            'amount' => $amount,
            'accumulated' => $postedAccumulated + $amount,
            'book_value' => max(0, $basisMinor - $postedAccumulated - $amount),
            'period_start' => $item->periodStart,
            'period_end' => $item->periodEnd,
        ];
    }

    private function inclusiveMonths(DateTimeImmutable $start, DateTimeImmutable $end): int
    {
        return ((int) $end->format('Y') - (int) $start->format('Y')) * 12
            + (int) $end->format('n') - (int) $start->format('n') + 1;
    }

    private function date(string $value): DateTimeImmutable
    {
        $date = DateTimeImmutable::createFromFormat('Y-m-d', $value);
        if ($date === false || $date->format('Y-m-d') !== $value) {
            throw new InvalidArgumentException('Invalid date: ' . $value);
        }
        return $date;
    }
}
