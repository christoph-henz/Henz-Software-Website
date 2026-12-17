<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class InvoiceLink
{
    public function __construct(
        public readonly int $id,
        public readonly string $sourceType,
        public readonly string $sourceReference,
        public readonly ?int $sourceId,
        public readonly string $direction,
        public readonly string $invoiceNumber,
        public readonly string $invoiceDate,
        public readonly string $dueDate,
        public readonly Money $netAmount,
        public readonly Money $taxAmount,
        public readonly Money $grossAmount,
        public readonly Money $openAmount,
        public readonly string $status,
        public readonly string $paymentStatus,
        public readonly ?int $accountId,
        public readonly ?int $eurCategoryId,
    ) {
    }

    /** @param array<string, mixed> $row */
    public static function fromRow(array $row): self
    {
        $currency = (string) ($row['currency_code'] ?? 'EUR');
        return new self(
            (int) $row['id'],
            (string) $row['source_type'],
            (string) $row['source_reference'],
            isset($row['source_id']) ? (int) $row['source_id'] : null,
            (string) $row['invoice_direction'],
            (string) $row['invoice_number'],
            (string) $row['invoice_date'],
            (string) $row['due_date'],
            Money::fromDecimal($row['net_amount'], $currency),
            Money::fromDecimal($row['tax_amount'], $currency),
            Money::fromDecimal($row['gross_amount'], $currency),
            Money::fromDecimal($row['open_amount'], $currency),
            (string) $row['status'],
            (string) $row['payment_status'],
            isset($row['account_id']) ? (int) $row['account_id'] : null,
            isset($row['eur_category_id']) ? (int) $row['eur_category_id'] : null,
        );
    }
}
