<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use PDO;

final class AccountingCatalogRepository extends AccountingRepository
{
    public function charts(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_chart_of_accounts ORDER BY is_active DESC, code'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function createChart(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_chart_of_accounts
                (code, name, version, vat_regime, is_vat_liable, is_active, created_by, created_at, updated_at)
             VALUES (:code, :name, :version, :vat_regime, :vat_liable, :is_active, :created_by, :created_at, :updated_at)'
        );
        $now = $this->now();
        $statement->execute([
            ':code' => $data['code'],
            ':name' => $data['name'],
            ':version' => $data['version'] ?? '',
            ':vat_regime' => $data['vat_regime'] ?? 'STANDARD',
            ':vat_liable' => ($data['vat_regime'] ?? 'STANDARD') === 'SMALL_BUSINESS'
                ? 0
                : ($data['is_vat_liable'] ?? 1),
            ':is_active' => $data['is_active'] ?? 1,
            ':created_by' => $access->userId,
            ':created_at' => $now,
            ':updated_at' => $now,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function updateChart(int $id, array $data, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $allowed = ['name', 'version', 'vat_regime', 'is_vat_liable', 'is_active'];
        $updates = [];
        $bindings = [':id' => $id, ':updated_at' => $this->now()];
        foreach ($allowed as $field) {
            if (!array_key_exists($field, $data)) {
                continue;
            }
            $updates[] = $field . ' = :' . $field;
            $bindings[':' . $field] = $data[$field];
        }
        if ($updates === []) {
            return;
        }
        $updates[] = 'updated_at = :updated_at';
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_chart_of_accounts SET ' . implode(', ', $updates) . ' WHERE id = :id'
        );
        $statement->execute($bindings);
    }

    public function findChart(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_chart_of_accounts WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function accounts(AccountingAccessContext $access, ?int $chartId = null): array
    {
        $this->requireView($access);
        $sql = 'SELECT a.*, c.code AS chart_code, c.name AS chart_name,
                       e.code AS eur_category_code, e.name AS eur_category_name
                FROM accounting_accounts a
                INNER JOIN accounting_chart_of_accounts c ON c.id = a.chart_of_accounts_id
                LEFT JOIN accounting_eur_categories e ON e.id = a.eur_category_id';
        $bindings = [];
        if ($chartId !== null) {
            $sql .= ' WHERE a.chart_of_accounts_id = :chart_id';
            $bindings[':chart_id'] = $chartId;
        }
        $sql .= ' ORDER BY a.account_number, a.id';
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($bindings);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    public function findAccount(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_accounts WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function findEurCategory(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_eur_categories WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function createAccount(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_accounts (
                chart_of_accounts_id, account_number, name, account_class, account_group,
                account_type, account_character, eur_category_id, tax_key_id, is_vat_relevant,
                is_asset_account, is_liability_account, is_expense_account, is_revenue_account,
                tax_properties, is_active, created_by, created_at, updated_at
             ) VALUES (
                :chart_id, :number, :name, :class, :group, :type, :character, :eur_category_id,
                :tax_key_id, :vat_relevant, :asset, :liability, :expense, :revenue,
                :tax_properties, :is_active, :created_by, :created_at, :updated_at
             )'
        );
        $now = $this->now();
        $statement->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':number' => $data['account_number'],
            ':name' => $data['name'],
            ':class' => $data['account_class'] ?? '',
            ':group' => $data['account_group'] ?? null,
            ':type' => $data['account_type'] ?? 'SUCCESS',
            ':character' => $data['account_character'] ?? 'EXPENSE',
            ':eur_category_id' => $data['eur_category_id'] ?? null,
            ':tax_key_id' => $data['tax_key_id'] ?? null,
            ':vat_relevant' => $data['is_vat_relevant'] ?? 0,
            ':asset' => $data['is_asset_account'] ?? 0,
            ':liability' => $data['is_liability_account'] ?? 0,
            ':expense' => $data['is_expense_account'] ?? 0,
            ':revenue' => $data['is_revenue_account'] ?? 0,
            ':tax_properties' => json_encode($data['tax_properties'] ?? [], JSON_UNESCAPED_UNICODE),
            ':is_active' => $data['is_active'] ?? 1,
            ':created_by' => $access->userId,
            ':created_at' => $now,
            ':updated_at' => $now,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function upsertAccount(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_accounts (
                chart_of_accounts_id, account_number, name, account_class, account_group,
                account_type, account_character, eur_category_id, tax_key_id, is_vat_relevant,
                is_asset_account, is_liability_account, is_expense_account, is_revenue_account,
                tax_properties, is_active, created_by, created_at, updated_at
             ) VALUES (
                :chart_id, :number, :name, :class, :group, :type, :character, :eur_category_id,
                :tax_key_id, :vat_relevant, :asset, :liability, :expense, :revenue,
                :tax_properties, :is_active, :created_by, :created_at, :updated_at
             )
             ON DUPLICATE KEY UPDATE
                name = VALUES(name), account_class = VALUES(account_class),
                account_group = VALUES(account_group), account_type = VALUES(account_type),
                account_character = VALUES(account_character),
                eur_category_id = VALUES(eur_category_id), tax_key_id = VALUES(tax_key_id),
                is_vat_relevant = VALUES(is_vat_relevant),
                is_asset_account = VALUES(is_asset_account),
                is_liability_account = VALUES(is_liability_account),
                is_expense_account = VALUES(is_expense_account),
                is_revenue_account = VALUES(is_revenue_account),
                tax_properties = VALUES(tax_properties), is_active = VALUES(is_active),
                updated_at = VALUES(updated_at)'
        );
        $now = $this->now();
        $statement->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':number' => $data['account_number'],
            ':name' => $data['name'],
            ':class' => $data['account_class'] ?? '',
            ':group' => $data['account_group'] ?? null,
            ':type' => $data['account_type'] ?? 'SUCCESS',
            ':character' => $data['account_character'] ?? 'EXPENSE',
            ':eur_category_id' => $data['eur_category_id'] ?? null,
            ':tax_key_id' => $data['tax_key_id'] ?? null,
            ':vat_relevant' => $data['is_vat_relevant'] ?? 0,
            ':asset' => $data['is_asset_account'] ?? 0,
            ':liability' => $data['is_liability_account'] ?? 0,
            ':expense' => $data['is_expense_account'] ?? 0,
            ':revenue' => $data['is_revenue_account'] ?? 0,
            ':tax_properties' => json_encode($data['tax_properties'] ?? [], JSON_UNESCAPED_UNICODE),
            ':is_active' => $data['is_active'] ?? 1,
            ':created_by' => $access->userId,
            ':created_at' => $now,
            ':updated_at' => $now,
        ]);
        $find = $this->pdo()->prepare(
            'SELECT id FROM accounting_accounts
             WHERE chart_of_accounts_id = :chart_id AND account_number = :number'
        );
        $find->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':number' => $data['account_number'],
        ]);
        return (int) $find->fetchColumn();
    }

    public function updateAccount(int $id, array $data, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $allowed = [
            'name', 'account_class', 'account_group', 'account_type', 'account_character',
            'eur_category_id', 'tax_key_id', 'is_vat_relevant', 'is_asset_account',
            'is_liability_account', 'is_expense_account', 'is_revenue_account',
            'is_active',
        ];
        $updates = [];
        $bindings = [':id' => $id, ':updated_at' => $this->now()];
        foreach ($allowed as $field) {
            if (!array_key_exists($field, $data)) {
                continue;
            }
            $updates[] = $field . ' = :' . $field;
            $bindings[':' . $field] = $data[$field];
        }
        if (array_key_exists('tax_properties', $data)) {
            $updates[] = 'tax_properties = :tax_properties';
            $bindings[':tax_properties'] = json_encode($data['tax_properties'], JSON_UNESCAPED_UNICODE);
        }
        if ($updates === []) {
            return;
        }
        $updates[] = 'updated_at = :updated_at';
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_accounts SET ' . implode(', ', $updates) . ' WHERE id = :id'
        );
        $statement->execute($bindings);
    }

    public function eurCategories(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_eur_categories ORDER BY section, code'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function createEurCategory(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_eur_categories
                (code, name, section, report_side, is_deductible, is_active, configuration, created_at, updated_at)
             VALUES (:code, :name, :section, :report_side, :deductible, :active, :configuration, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':code' => $data['code'],
            ':name' => $data['name'],
            ':section' => $data['section'],
            ':report_side' => $data['report_side'] ?? 'DEBIT',
            ':deductible' => $data['is_deductible'] ?? 1,
            ':active' => $data['is_active'] ?? 1,
            ':configuration' => json_encode($data['configuration'] ?? [], JSON_UNESCAPED_UNICODE),
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function taxKeys(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_tax_keys ORDER BY code'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function createTaxKey(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_tax_keys
                (code, name, is_vat_relevant, is_input_tax_deductible, tax_category, is_active, created_at, updated_at)
             VALUES (:code, :name, :vat, :deductible, :category, :active, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':code' => $data['code'],
            ':name' => $data['name'],
            ':vat' => $data['is_vat_relevant'] ?? 0,
            ':deductible' => $data['is_input_tax_deductible'] ?? 0,
            ':category' => $data['tax_category'] ?? null,
            ':active' => $data['is_active'] ?? 1,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function taxRates(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT r.*, k.code AS tax_key_code
             FROM accounting_tax_rates r
             INNER JOIN accounting_tax_keys k ON k.id = r.tax_key_id
             ORDER BY k.code, r.valid_from'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function createTaxRate(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_tax_rates (tax_key_id, rate_percent, valid_from, valid_until, is_active, created_at, updated_at)
             VALUES (:key_id, :rate, :from, :until, :active, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':key_id' => $data['tax_key_id'],
            ':rate' => $data['rate_percent'],
            ':from' => $data['valid_from'],
            ':until' => $data['valid_until'] ?? null,
            ':active' => $data['is_active'] ?? 1,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function periods(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_periods ORDER BY start_date DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function findPeriod(int $id, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_periods WHERE id = :id'
            . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function updatePeriodStatus(int $id, string $status, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_periods SET status = :status, updated_at = :updated_at WHERE id = :id'
        );
        $statement->execute([':id' => $id, ':status' => $status, ':updated_at' => $this->now()]);
    }

    public function createPeriod(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_periods (year, start_date, end_date, status, chart_of_accounts_id, created_at, updated_at)
             VALUES (:year, :start_date, :end_date, :status, :chart_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':year' => $data['year'],
            ':start_date' => $data['start_date'],
            ':end_date' => $data['end_date'],
            ':status' => $data['status'] ?? 'OPEN',
            ':chart_id' => $data['chart_of_accounts_id'],
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function hasOverlappingPeriod(
        int $chartId,
        string $startDate,
        string $endDate,
        AccountingAccessContext $access
    ): bool {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'SELECT 1 FROM accounting_periods
             WHERE chart_of_accounts_id = :chart_id
               AND start_date <= :end_date
               AND end_date >= :start_date
             LIMIT 1'
        );
        $statement->execute([
            ':chart_id' => $chartId,
            ':start_date' => $startDate,
            ':end_date' => $endDate,
        ]);
        return $statement->fetchColumn() !== false;
    }

    public function periodForDate(string $date, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_periods
             WHERE start_date <= :start_date AND end_date >= :end_date
             ORDER BY id DESC LIMIT 1'
        );
        $statement->execute([
            ':start_date' => $date,
            ':end_date' => $date,
        ]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function templates(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_booking_templates ORDER BY name'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function createTemplate(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_booking_templates
                (name, description, booking_type, definition, is_active, created_by, created_at, updated_at)
             VALUES (:name, :description, :type, :definition, :active, :user, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':name' => $data['name'],
            ':description' => $data['description'] ?? null,
            ':type' => $data['booking_type'],
            ':definition' => json_encode($data['definition'] ?? [], JSON_UNESCAPED_UNICODE),
            ':active' => $data['is_active'] ?? 1,
            ':user' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function vouchers(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_vouchers ORDER BY voucher_date DESC, id DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function findVoucher(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare('SELECT * FROM accounting_vouchers WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function findVoucherBySource(
        string $sourceType,
        int $sourceId,
        AccountingAccessContext $access
    ): ?array {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_vouchers
             WHERE source_type = :source_type AND source_id = :source_id
             ORDER BY id DESC LIMIT 1'
        );
        $statement->execute([
            ':source_type' => $sourceType,
            ':source_id' => $sourceId,
        ]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function updateVoucher(int $id, array $data, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_vouchers SET
                reference = :reference,
                voucher_date = :voucher_date,
                file_path = :file_path,
                mime_type = :mime_type,
                file_size = :file_size,
                checksum_sha256 = :checksum_sha256,
                updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $statement->execute([
            ':id' => $id,
            ':reference' => $data['reference'],
            ':voucher_date' => $data['voucher_date'],
            ':file_path' => $data['file_path'],
            ':mime_type' => $data['mime_type'],
            ':file_size' => $data['file_size'],
            ':checksum_sha256' => $data['checksum_sha256'],
        ]);
    }

    public function createVoucher(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_vouchers
                (reference, voucher_date, file_path, mime_type, file_size, checksum_sha256, source_type, source_id, created_by, created_at, updated_at)
             VALUES (:reference, :date, :path, :mime, :size, :checksum, :source_type, :source_id, :user, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $statement->execute([
            ':reference' => $data['reference'],
            ':date' => $data['voucher_date'],
            ':path' => $data['file_path'] ?? null,
            ':mime' => $data['mime_type'] ?? null,
            ':size' => $data['file_size'] ?? null,
            ':checksum' => $data['checksum_sha256'] ?? null,
            ':source_type' => $data['source_type'] ?? 'manual',
            ':source_id' => $data['source_id'] ?? null,
            ':user' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }
}
