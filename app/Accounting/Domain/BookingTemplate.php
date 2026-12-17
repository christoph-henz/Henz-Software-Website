<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class BookingTemplate
{
    /** @param array<string, mixed> $definition */
    public function __construct(
        public readonly int $id,
        public readonly string $name,
        public readonly BookingType $bookingType,
        public readonly array $definition,
        public readonly bool $active,
    ) {
    }
}
