<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class AssetRepository extends AccountingRepository
{
    public function all(AccountingAccessContext $access, array $filters = []): array
    {
        $this->requireView($access);
        $where = [];
        $bindings = [];
        if (!empty($filters['chart_id'])) {
            $where[] = 'a.chart_of_accounts_id = :chart_id';
            $bindings[':chart_id'] = (int) $filters['chart_id'];
        }
        if (!empty($filters['category_id'])) {
            $where[] = 'a.category_id = :category_id';
            $bindings[':category_id'] = (int) $filters['category_id'];
        }
        if (!empty($filters['status'])) {
            $where[] = 'a.status = :status';
            $bindings[':status'] = (string) $filters['status'];
        }
        if (!empty($filters['method'])) {
            $where[] = 'a.depreciation_method = :method';
            $bindings[':method'] = (string) $filters['method'];
        }
        $sql = 'SELECT a.*, c.code AS category_code, c.name AS category_name,
                       COALESCE(SUM(CASE WHEN d.status = "POSTED" THEN d.depreciation_amount ELSE 0 END), 0)
                           AS accumulated_depreciation,
                       MAX(CASE WHEN d.status = "POSTED" THEN d.book_value END) AS current_book_value
                       , MAX(pe.pool_id) AS pool_id
                FROM accounting_assets a
                INNER JOIN accounting_asset_categories c ON c.id = a.category_id
                LEFT JOIN accounting_asset_depreciations d ON d.asset_id = a.id
                LEFT JOIN accounting_asset_pool_entries pe ON pe.asset_id = a.id';
        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' GROUP BY a.id ORDER BY a.acquisition_date DESC, a.id DESC';
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($bindings);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    public function find(int $id, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT a.*, c.code AS category_code, c.name AS category_name
             FROM accounting_assets a
             INNER JOIN accounting_asset_categories c ON c.id = a.category_id
             WHERE a.id = :id'
             . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if (!is_array($row)) {
            return null;
        }
        $row['acquisitions'] = $this->related('accounting_asset_acquisitions', 'asset_id', $id);
        $row['depreciations'] = $this->related('accounting_asset_depreciations', 'asset_id', $id);
        $row['disposals'] = $this->related('accounting_asset_disposals', 'asset_id', $id);
        return $row;
    }

    public function create(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_assets (
                chart_of_accounts_id, asset_number, name, description, category_id, location,
                serial_number, manufacturer, supplier_id, invoice_link_id, voucher_id,
                source_booking_id, rule_id, acquisition_date, commissioning_date, invoice_number,
                acquisition_cost_net, acquisition_incidental_costs, discounts, input_tax_amount,
                deductible_input_tax, non_deductible_input_tax, acquisition_cost_gross,
                depreciable_basis, depreciation_start_date, depreciation_method, useful_life_months,
                is_movable, is_depreciable, is_independently_usable, is_asset_treatment,
                computer_rule_applied, tax_basis_note, source_rule_reference, opening_book_value,
                status, created_by, created_at, updated_at
             ) VALUES (
                :chart_id, :asset_number, :name, :description, :category_id, :location,
                :serial, :manufacturer, :supplier_id, :invoice_id, :voucher_id, :source_booking_id,
                :rule_id, :acquisition_date, :commissioning_date, :invoice_number, :net,
                :incidental, :discounts, :input_tax, :deductible_tax, :non_deductible_tax,
                :gross, :basis, :depreciation_start, :method, :life_months, :movable,
                :depreciable, :independent, :asset_treatment, :computer_rule, :basis_note,
                :rule_reference, :opening_value, :status, :created_by, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':asset_number' => $data['asset_number'],
            ':name' => $data['name'],
            ':description' => $data['description'] ?? null,
            ':category_id' => $data['category_id'],
            ':location' => $data['location'] ?? null,
            ':serial' => $data['serial_number'] ?? null,
            ':manufacturer' => $data['manufacturer'] ?? null,
            ':supplier_id' => $data['supplier_id'] ?? null,
            ':invoice_id' => $data['invoice_link_id'] ?? null,
            ':voucher_id' => $data['voucher_id'] ?? null,
            ':source_booking_id' => $data['source_booking_id'] ?? null,
            ':rule_id' => $data['rule_id'],
            ':acquisition_date' => $data['acquisition_date'],
            ':commissioning_date' => $data['commissioning_date'] ?? null,
            ':invoice_number' => $data['invoice_number'] ?? null,
            ':net' => $data['acquisition_cost_net'],
            ':incidental' => $data['acquisition_incidental_costs'] ?? '0.00',
            ':discounts' => $data['discounts'] ?? '0.00',
            ':input_tax' => $data['input_tax_amount'] ?? '0.00',
            ':deductible_tax' => $data['deductible_input_tax'] ?? '0.00',
            ':non_deductible_tax' => $data['non_deductible_input_tax'] ?? '0.00',
            ':gross' => $data['acquisition_cost_gross'],
            ':basis' => $data['depreciable_basis'],
            ':depreciation_start' => $data['depreciation_start_date'],
            ':method' => $data['depreciation_method'],
            ':life_months' => $data['useful_life_months'],
            ':movable' => $data['is_movable'] ?? 1,
            ':depreciable' => $data['is_depreciable'] ?? 1,
            ':independent' => $data['is_independently_usable'] ?? 1,
            ':asset_treatment' => $data['is_asset_treatment'] ?? 1,
            ':computer_rule' => $data['computer_rule_applied'] ?? 0,
            ':basis_note' => $data['tax_basis_note'] ?? null,
            ':rule_reference' => $data['source_rule_reference'] ?? null,
            ':opening_value' => $data['opening_book_value'] ?? $data['depreciable_basis'],
            ':status' => $data['status'] ?? 'ACTIVE',
            ':created_by' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function reserveNumber(int $chartId): string
    {
        $lock = $this->pdo()->prepare(
            'SELECT id FROM accounting_chart_of_accounts WHERE id = :chart_id'
            . ($this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $lock->execute([':chart_id' => $chartId]);
        $statement = $this->pdo()->prepare(
            'SELECT COUNT(*) + 1 FROM accounting_assets WHERE chart_of_accounts_id = :chart_id'
        );
        $statement->execute([':chart_id' => $chartId]);
        return sprintf('ANL-%06d', (int) $statement->fetchColumn());
    }

    public function accumulatedDepreciation(int $assetId, AccountingAccessContext $access): string
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT COALESCE(SUM(depreciation_amount), 0)
             FROM accounting_asset_depreciations
             WHERE asset_id = :asset_id AND status = "POSTED"'
        );
        $statement->execute([':asset_id' => $assetId]);
        return (string) $statement->fetchColumn();
    }

    public function findByInvoiceLink(int $invoiceLinkId, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_assets
             WHERE invoice_link_id = :invoice_id AND status != "DISPOSED"
             ORDER BY id DESC LIMIT 1'
        );
        $statement->execute([':invoice_id' => $invoiceLinkId]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function updateStatus(
        int $assetId,
        string $status,
        ?string $disposalDate,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_assets
             SET status = :status, disposal_date = :disposal_date, updated_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $statement->execute([
            ':id' => $assetId,
            ':status' => $status,
            ':disposal_date' => $disposalDate,
        ]);
    }

    private function related(string $table, string $column, int $id): array
    {
        $statement = $this->pdo()->prepare(
            sprintf('SELECT * FROM %s WHERE %s = :id ORDER BY id', $table, $column)
        );
        $statement->execute([':id' => $id]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
