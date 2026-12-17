<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class ChartOfAccounts
{
    public function __construct(
        public readonly int $id,
        public readonly string $code,
        public readonly string $name,
        public readonly string $version,
        public readonly string $vatRegime,
        public readonly bool $vatLiable,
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
            (string) ($row['version'] ?? ''),
            (string) ($row['vat_regime'] ?? 'STANDARD'),
            (bool) ($row['is_vat_liable'] ?? true),
            (bool) ($row['is_active'] ?? true),
        );
    }
}
