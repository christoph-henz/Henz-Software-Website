<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class EurCategory
{
    public function __construct(
        public readonly int $id,
        public readonly string $code,
        public readonly string $name,
        public readonly string $section,
        public readonly DebitCredit $reportSide,
        public readonly bool $deductible,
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
            (string) $row['section'],
            DebitCredit::from((string) $row['report_side']),
            (bool) ($row['is_deductible'] ?? true),
            (bool) ($row['is_active'] ?? true),
        );
    }
}
