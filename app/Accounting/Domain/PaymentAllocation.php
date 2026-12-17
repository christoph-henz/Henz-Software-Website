<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class PaymentAllocation
{
    public function __construct(
        public readonly int $invoiceLinkId,
        public readonly Money $amount,
    ) {
    }
}
