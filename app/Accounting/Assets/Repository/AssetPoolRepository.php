<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class AssetPoolRepository extends AccountingRepository
{
    public function all(AccountingAccessContext $access, ?int $chartId = null): array
    {
        $this->requireView($access);
        $sql = 'SELECT * FROM accounting_asset_pools';
        $bindings = [];
        if ($chartId !== null) {
            $sql .= ' WHERE chart_of_accounts_id = :chart_id';
            $bindings[':chart_id'] = $chartId;
        }
        $sql .= ' ORDER BY fiscal_year DESC, id DESC';
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($bindings);
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$row) {
            $entries = $this->pdo()->prepare(
                'SELECT e.*, a.asset_number, a.name
                 FROM accounting_asset_pool_entries e
                 INNER JOIN accounting_assets a ON a.id = e.asset_id
                 WHERE e.pool_id = :pool_id ORDER BY e.entry_date, e.asset_id'
            );
            $entries->execute([':pool_id' => $row['id']]);
            $row['entries'] = $entries->fetchAll(PDO::FETCH_ASSOC);
        }
        unset($row);
        return $rows;
    }

    public function findForYear(int $chartId, int $year, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_asset_pools
             WHERE chart_of_accounts_id = :chart_id AND fiscal_year = :year'
             . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':chart_id' => $chartId, ':year' => $year]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function create(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_pools (
                chart_of_accounts_id, pool_number, fiscal_year, name, rule_id, total_basis,
                status, created_by, created_at, updated_at
             ) VALUES (
                :chart_id, :number, :year, :name, :rule_id, 0, "OPEN", :user_id,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':number' => $data['pool_number'],
            ':year' => $data['fiscal_year'],
            ':name' => $data['name'],
            ':rule_id' => $data['rule_id'],
            ':user_id' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function addAsset(
        int $poolId,
        int $assetId,
        string $date,
        string $basis,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $insert = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_pool_entries
                (asset_id, pool_id, entry_date, source_basis, created_at)
             VALUES (:asset_id, :pool_id, :date, :basis, CURRENT_TIMESTAMP)'
        );
        $insert->execute([
            ':asset_id' => $assetId,
            ':pool_id' => $poolId,
            ':date' => $date,
            ':basis' => $basis,
        ]);
        $update = $this->pdo()->prepare(
            'UPDATE accounting_asset_pools
             SET total_basis = total_basis + :basis, updated_at = CURRENT_TIMESTAMP
             WHERE id = :pool_id'
        );
        $update->execute([':pool_id' => $poolId, ':basis' => $basis]);
    }
}
