<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class Payment
{
    /** @param list<PaymentAllocation> $allocations */
    public function __construct(
        public readonly ?int $id,
        public readonly string $sourceReference,
        public readonly string $paymentDate,
        public readonly Money $amount,
        public readonly string $direction,
        public readonly string $method,
        public readonly array $allocations,
        public readonly ?string $externalReference = null,
    ) {
    }
}
