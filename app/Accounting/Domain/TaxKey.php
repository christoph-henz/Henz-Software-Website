<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class TaxKey
{
    public function __construct(
        public readonly int $id,
        public readonly string $code,
        public readonly string $name,
        public readonly bool $vatRelevant,
        public readonly bool $inputTaxDeductible,
        public readonly bool $active,
    ) {
    }

    /** @param array<string, mixed> $row */
    public static function fromRow(array $row): self
    {
        return new self(
            (int) $row['id'],
            (string) $row['code'],
            (string) $row['name'],
            (bool) ($row['is_vat_relevant'] ?? false),
            (bool) ($row['is_input_tax_deductible'] ?? false),
            (bool) ($row['is_active'] ?? true),
        );
    }
}
