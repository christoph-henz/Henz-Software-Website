<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class AssetCategoryRepository extends AccountingRepository
{
    public function all(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_asset_categories ORDER BY is_active DESC, name'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function find(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_asset_categories WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function create(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_categories (
                code, name, description, default_useful_life_months, afa_table_reference,
                account_id, depreciation_eur_category_id, disposal_account_id,
                disposal_gain_eur_category_id, disposal_loss_eur_category_id,
                is_movable, is_depreciable,
                supports_computer_rule, is_active, created_at, updated_at
             ) VALUES (
                :code, :name, :description, :life, :afa_reference, :account_id, :eur_id,
                :disposal_account, :gain_eur_id, :loss_eur_id,
                :movable, :depreciable, :computer, :active, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':code' => $data['code'],
            ':name' => $data['name'],
            ':description' => $data['description'] ?? null,
            ':life' => $data['default_useful_life_months'] ?? null,
            ':afa_reference' => $data['afa_table_reference'] ?? null,
            ':account_id' => self::nullableId($data['account_id'] ?? null),
            ':eur_id' => self::nullableId($data['depreciation_eur_category_id'] ?? null),
            ':disposal_account' => self::nullableId($data['disposal_account_id'] ?? null),
            ':gain_eur_id' => self::nullableId($data['disposal_gain_eur_category_id'] ?? null),
            ':loss_eur_id' => self::nullableId($data['disposal_loss_eur_category_id'] ?? null),
            ':movable' => $data['is_movable'] ?? 1,
            ':depreciable' => $data['is_depreciable'] ?? 1,
            ':computer' => $data['supports_computer_rule'] ?? 0,
            ':active' => $data['is_active'] ?? 1,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function accountingIdsForMethod(
        int $categoryId,
        string $method,
        AccountingAccessContext $access
    ): array {
        $this->requireView($access);
        $category = $this->find($categoryId, $access);
        if ($category === null) {
            return ['account_id' => 0, 'eur_category_id' => 0];
        }
        $overrideNumber = match ($method) {
            'IMMEDIATE_GWG' => '6260',
            'POOL' => '6262',
            default => null,
        };
        $accountId = (int) ($category['account_id'] ?? 0);
        if ($overrideNumber !== null) {
            $statement = $this->pdo()->prepare(
                'SELECT id FROM accounting_accounts
                 WHERE account_number = :number
                 ORDER BY id DESC LIMIT 1'
            );
            $statement->execute([':number' => $overrideNumber]);
            $resolved = (int) $statement->fetchColumn();
            if ($resolved > 0) {
                $accountId = $resolved;
            }
        }
        return [
            'account_id' => $accountId,
            'eur_category_id' => (int) ($category['depreciation_eur_category_id'] ?? 0),
        ];
    }

    public function update(int $id, array $data, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $allowed = [
            'name', 'description', 'default_useful_life_months', 'afa_table_reference',
            'account_id', 'depreciation_eur_category_id', 'disposal_account_id',
            'disposal_gain_eur_category_id', 'disposal_loss_eur_category_id',
            'is_movable', 'is_depreciable', 'supports_computer_rule', 'is_active',
        ];
        $updates = [];
        $bindings = [':id' => $id];
        foreach ($allowed as $field) {
            if (!array_key_exists($field, $data)) {
                continue;
            }
            $updates[] = $field . ' = :' . $field;
            $value = $data[$field];
            $bindings[':' . $field] = str_ends_with($field, '_id')
                ? self::nullableId($value)
                : $value;
        }
        if ($updates === []) {
            return;
        }
        $updates[] = 'updated_at = CURRENT_TIMESTAMP';
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_asset_categories SET ' . implode(', ', $updates) . ' WHERE id = :id'
        );
        $statement->execute($bindings);
    }

    private static function nullableId(mixed $value): ?int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT);
        return $id !== false && $id > 0 ? $id : null;
    }
}
