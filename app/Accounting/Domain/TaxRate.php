<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class TaxRate
{
    public function __construct(
        public readonly int $id,
        public readonly int $taxKeyId,
        public readonly string $ratePercent,
        public readonly string $validFrom,
        public readonly ?string $validUntil,
    ) {
    }

    /** @param array<string, mixed> $row */
    public static function fromRow(array $row): self
    {
        return new self(
            (int) $row['id'],
            (int) $row['tax_key_id'],
            (string) $row['rate_percent'],
            (string) $row['valid_from'],
            isset($row['valid_until']) ? (string) $row['valid_until'] : null,
        );
    }
}
