<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Domain;

use App\Accounting\Domain\Money;

final class DepreciationScheduleItem
{
    public function __construct(
        public readonly int $year,
        public readonly string $periodStart,
        public readonly string $periodEnd,
        public readonly Money $basis,
        public readonly Money $amount,
        public readonly Money $accumulated,
        public readonly Money $bookValue,
        public readonly DepreciationMethod $method,
    ) {
    }
}
