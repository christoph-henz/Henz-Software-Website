<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class AssetDepreciationRepository extends AccountingRepository
{
    public function rules(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_depreciation_rules ORDER BY tax_year DESC, id DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function ruleForYear(int $year, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_depreciation_rules
             WHERE tax_year = :year AND is_active = TRUE ORDER BY id DESC LIMIT 1'
        );
        $statement->execute([':year' => $year]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function findRun(int $chartId, int $year, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_depreciation_runs
             WHERE chart_of_accounts_id = :chart_id AND fiscal_year = :year LIMIT 1'
        );
        $statement->execute([':chart_id' => $chartId, ':year' => $year]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function createRun(int $chartId, int $year, string $reference, array $snapshot, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_depreciation_runs (
                chart_of_accounts_id, fiscal_year, status, run_reference, calculated_amount,
                posted_amount, warning_count, error_count, calculation_snapshot, created_by,
                created_at, updated_at
             ) VALUES (
                :chart_id, :year, "PREVIEW", :reference, :amount, 0, :warnings, :errors,
                :snapshot, :user_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':chart_id' => $chartId,
            ':year' => $year,
            ':reference' => $reference,
            ':amount' => $snapshot['total_amount'] ?? '0.00',
            ':warnings' => $snapshot['warning_count'] ?? 0,
            ':errors' => $snapshot['error_count'] ?? 0,
            ':snapshot' => json_encode($snapshot, JSON_UNESCAPED_UNICODE),
            ':user_id' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function markRunPosted(int $runId, string $postedAmount, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_depreciation_runs
             SET status = "POSTED", posted_amount = :amount, posted_by = :user_id,
                 posted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE id = :id AND status = "PREVIEW"'
        );
        $statement->execute([
            ':id' => $runId,
            ':amount' => $postedAmount,
            ':user_id' => $access->userId,
        ]);
        if ($statement->rowCount() !== 1) {
            throw new \App\Core\Exceptions\HttpException('Depreciation run is no longer in preview state', 409);
        }
    }

    public function insertDepreciation(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_depreciations (
                asset_id, pool_id, run_id, fiscal_year, depreciation_date, period_start, period_end,
                depreciation_type, calculation_basis, depreciation_amount, accumulated_depreciation,
                book_value, booking_id, source_reference, status, calculation_data, created_at, updated_at
             ) VALUES (
                :asset_id, :pool_id, :run_id, :year, :date, :from, :to, :type, :basis, :amount,
                :accumulated, :book_value, :booking_id, :source, :status, :data,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':asset_id' => $data['asset_id'] ?? null,
            ':pool_id' => $data['pool_id'] ?? null,
            ':run_id' => $data['run_id'] ?? null,
            ':year' => $data['fiscal_year'],
            ':date' => $data['depreciation_date'],
            ':from' => $data['period_start'],
            ':to' => $data['period_end'],
            ':type' => $data['depreciation_type'],
            ':basis' => $data['calculation_basis'],
            ':amount' => $data['depreciation_amount'],
            ':accumulated' => $data['accumulated_depreciation'],
            ':book_value' => $data['book_value'],
            ':booking_id' => $data['booking_id'] ?? null,
            ':source' => $data['source_reference'],
            ':status' => $data['status'] ?? 'POSTED',
            ':data' => json_encode($data['calculation_data'] ?? [], JSON_UNESCAPED_UNICODE),
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function hasPostedSource(string $sourceReference, AccountingAccessContext $access): bool
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT 1 FROM accounting_asset_depreciations
             WHERE source_reference = :source AND status = "POSTED" LIMIT 1'
        );
        $statement->execute([':source' => $sourceReference]);
        return $statement->fetchColumn() !== false;
    }

    public function yearlyRows(int $chartId, int $year, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT d.*, a.asset_number, a.name AS asset_name, c.name AS category_name
             FROM accounting_asset_depreciations d
             LEFT JOIN accounting_assets a ON a.id = d.asset_id
             LEFT JOIN accounting_asset_categories c ON c.id = a.category_id
             WHERE d.fiscal_year = :year
               AND d.status = "POSTED"
               AND (
                   a.chart_of_accounts_id = :chart_id
                   OR EXISTS (
                       SELECT 1 FROM accounting_asset_pools p
                       WHERE p.id = d.pool_id AND p.chart_of_accounts_id = :chart_id_pool
                   )
               )
             ORDER BY d.depreciation_date, d.id'
        );
        $statement->execute([
            ':year' => $year,
            ':chart_id' => $chartId,
            ':chart_id_pool' => $chartId,
        ]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
