<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class AccountingPeriod
{
    public function __construct(
        public readonly int $id,
        public readonly int $year,
        public readonly string $startDate,
        public readonly string $endDate,
        public readonly string $status,
    ) {
    }

    /** @param array<string, mixed> $row */
    public static function fromRow(array $row): self
    {
        return new self(
            (int) $row['id'],
            (int) $row['year'],
            (string) $row['start_date'],
            (string) $row['end_date'],
            (string) $row['status'],
        );
    }
}
