<?php

declare(strict_types=1);

namespace App\Repositories;

final class RoleRepository extends BaseRepository
{
    protected function table(): string
    {
        return 'roles';
    }

    /** @return array<int, array<string, mixed>> */
    public function all(): array
    {
        return $this->pdo()
            ->query('SELECT id, name, slug, description, created_at, updated_at FROM roles ORDER BY name, id')
            ->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $statement = $this->pdo()->prepare(
            'SELECT id, name, slug, description, created_at, updated_at FROM roles WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(\PDO::FETCH_ASSOC);

        return is_array($row) ? $row : null;
    }

    /** @param array{name: string, slug: string, description?: string|null} $data */
    public function create(array $data): int
    {
        $now = date('Y-m-d H:i:s');
        $statement = $this->pdo()->prepare(
            'INSERT INTO roles (name, slug, description, created_at, updated_at)
             VALUES (:name, :slug, :description, :created_at, :updated_at)'
        );
        $statement->execute([
            ':name' => (string) $data['name'],
            ':slug' => (string) $data['slug'],
            ':description' => $data['description'] ?? null,
            ':created_at' => $now,
            ':updated_at' => $now,
        ]);

        return (int) $this->pdo()->lastInsertId();
    }

    /** @param array<string, mixed> $data */
    public function update(int $id, array $data): void
    {
        $updates = [];
        $bindings = [':id' => $id, ':updated_at' => date('Y-m-d H:i:s')];
        foreach (['name', 'slug', 'description'] as $field) {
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
            'UPDATE roles SET ' . implode(', ', $updates) . ' WHERE id = :id'
        );
        $statement->execute($bindings);
    }

    public function delete(int $id): void
    {
        $statement = $this->pdo()->prepare('DELETE FROM roles WHERE id = :id');
        $statement->execute([':id' => $id]);
    }

    /** @return array<int, array<string, mixed>> */
    public function findPermissions(int $roleId): array
    {
        $statement = $this->pdo()->prepare(
            'SELECT p.id, p.name, p.slug, p.description
             FROM role_permissions rp
             INNER JOIN permissions p ON p.id = rp.permission_id
             WHERE rp.role_id = :role_id
             ORDER BY p.slug, p.id'
        );
        $statement->execute([':role_id' => $roleId]);

        return $statement->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** @param array<int, int> $permissionIds */
    public function setPermissions(int $roleId, array $permissionIds): void
    {
        $this->replaceRelations('role_permissions', 'role_id', $roleId, 'permission_id', $permissionIds);
    }

    /** @return array<int, array<string, mixed>> */
    public function findForUser(int $userId): array
    {
        $statement = $this->pdo()->prepare(
            'SELECT r.id, r.name, r.slug, r.description
             FROM user_roles ur
             INNER JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = :user_id
             ORDER BY r.name, r.id'
        );
        $statement->execute([':user_id' => $userId]);

        return $statement->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** @param array<int, int> $roleIds */
    public function setForUser(int $userId, array $roleIds): void
    {
        $this->replaceRelations('user_roles', 'user_id', $userId, 'role_id', $roleIds);
    }

    /** @param array<int, int> $relatedIds */
    private function replaceRelations(
        string $table,
        string $ownerColumn,
        int $ownerId,
        string $relatedColumn,
        array $relatedIds
    ): void {
        $pdo = $this->pdo();
        $relatedIds = array_values(array_unique(array_map('intval', $relatedIds)));
        $ownTransaction = !$pdo->inTransaction();

        if ($ownTransaction) {
            $pdo->beginTransaction();
        }

        try {
            $delete = $pdo->prepare("DELETE FROM {$table} WHERE {$ownerColumn} = :owner_id");
            $delete->execute([':owner_id' => $ownerId]);

            if ($relatedIds !== []) {
                $insert = $pdo->prepare(
                    "INSERT INTO {$table} ({$ownerColumn}, {$relatedColumn}) VALUES (:owner_id, :related_id)"
                );
                foreach ($relatedIds as $relatedId) {
                    $insert->execute([
                        ':owner_id' => $ownerId,
                        ':related_id' => $relatedId,
                    ]);
                }
            }

            if ($ownTransaction) {
                $pdo->commit();
            }
        } catch (\Throwable $exception) {
            if ($ownTransaction && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $exception;
        }
    }
}
