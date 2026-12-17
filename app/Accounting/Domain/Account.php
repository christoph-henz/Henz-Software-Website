<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class Account
{
    public function __construct(
        public readonly int $id,
        public readonly int $chartOfAccountsId,
        public readonly string $number,
        public readonly string $name,
        public readonly string $accountClass,
        public readonly ?string $accountGroup,
        public readonly string $type,
        public readonly string $character,
        public readonly ?int $eurCategoryId,
        public readonly ?int $taxKeyId,
        public readonly bool $vatRelevant,
        public readonly bool $assetAccount,
        public readonly bool $liabilityAccount,
        public readonly bool $expenseAccount,
        public readonly bool $revenueAccount,
        public readonly array $taxProperties,
        public readonly bool $active,
    ) {
    }

    /** @param array<string, mixed> $row */
    public static function fromRow(array $row): self
    {
        return new self(
            (int) $row['id'],
            (int) $row['chart_of_accounts_id'],
            (string) $row['account_number'],
            (string) $row['name'],
            (string) ($row['account_class'] ?? ''),
            isset($row['account_group']) ? (string) $row['account_group'] : null,
            (string) ($row['account_type'] ?? 'SUCCESS'),
            (string) ($row['account_character'] ?? ''),
            isset($row['eur_category_id']) ? (int) $row['eur_category_id'] : null,
            isset($row['tax_key_id']) ? (int) $row['tax_key_id'] : null,
            (bool) ($row['is_vat_relevant'] ?? false),
            (bool) ($row['is_asset_account'] ?? false),
            (bool) ($row['is_liability_account'] ?? false),
            (bool) ($row['is_expense_account'] ?? false),
            (bool) ($row['is_revenue_account'] ?? false),
            self::decodeProperties($row['tax_properties'] ?? null),
            (bool) ($row['is_active'] ?? true),
        );
    }

    /** @return array<string, mixed> */
    private static function decodeProperties(mixed $value): array
    {
        if (is_array($value)) {
            return $value;
        }
        $decoded = is_string($value) ? json_decode($value, true) : null;
        return is_array($decoded) ? $decoded : [];
    }
}
