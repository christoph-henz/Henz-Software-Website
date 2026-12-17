<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use PDO;

final class AccountingAuditRepository extends AccountingRepository
{
    public function log(
        string $entityType,
        int $entityId,
        string $action,
        ?array $before,
        ?array $after,
        AccountingAccessContext $access
    ): int {
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_audit_log
                (entity_type, entity_id, action, before_data, after_data, actor_type, actor_user_id, created_at)
             VALUES (:type, :entity_id, :action, :before, :after, :actor_type, :actor_user_id, :created_at)'
        );
        $statement->execute([
            ':type' => $entityType,
            ':entity_id' => $entityId,
            ':action' => $action,
            ':before' => $before === null ? null : json_encode($before, JSON_UNESCAPED_UNICODE),
            ':after' => $after === null ? null : json_encode($after, JSON_UNESCAPED_UNICODE),
            ':actor_type' => $access->internal ? 'internal' : 'user',
            ':actor_user_id' => $access->userId,
            ':created_at' => $this->now(),
        ]);
        return (int) $this->pdo()->lastInsertId();
    }

    public function all(int $entityId, ?string $entityType, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $sql = 'SELECT * FROM accounting_audit_log WHERE entity_id = :entity_id';
        $bindings = [':entity_id' => $entityId];
        if ($entityType !== null) {
            $sql .= ' AND entity_type = :type';
            $bindings[':type'] = $entityType;
        }
        $sql .= ' ORDER BY id DESC';
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($bindings);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
