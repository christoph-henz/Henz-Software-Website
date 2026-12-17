<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class BookingEntry
{
    public function __construct(
        public readonly int $accountId,
        public readonly DebitCredit $side,
        public readonly Money $amount,
        public readonly ?int $taxKeyId = null,
        public readonly ?int $eurCategoryId = null,
        public readonly ?string $description = null,
    ) {
        if ($amount->minorUnits < 0) {
            throw new \InvalidArgumentException('Booking entry amounts must not be negative.');
        }
    }
}
