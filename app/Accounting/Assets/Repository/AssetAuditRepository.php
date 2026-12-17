<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class AssetAuditRepository extends AccountingRepository
{
    public function log(
        string $entityType,
        int $entityId,
        string $action,
        ?array $before,
        ?array $after,
        AccountingAccessContext $access
    ): void {
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_audit_log (
                entity_type, entity_id, action, before_data, after_data, actor_type,
                actor_user_id, created_at
             ) VALUES (
                :type, :id, :action, :before, :after, :actor_type, :user_id, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':type' => $entityType,
            ':id' => $entityId,
            ':action' => $action,
            ':before' => $before === null ? null : json_encode($before, JSON_UNESCAPED_UNICODE),
            ':after' => $after === null ? null : json_encode($after, JSON_UNESCAPED_UNICODE),
            ':actor_type' => $access->internal ? 'internal' : 'user',
            ':user_id' => $access->userId,
        ]);
    }

    public function all(string $entityType, int $entityId, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_asset_audit_log
             WHERE entity_type = :type AND entity_id = :id ORDER BY id DESC'
        );
        $statement->execute([':type' => $entityType, ':id' => $entityId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
