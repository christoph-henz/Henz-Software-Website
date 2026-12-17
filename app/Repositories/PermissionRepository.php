<?php

declare(strict_types=1);

namespace App\Repositories;

final class PermissionRepository extends BaseRepository
{
    protected function table(): string
    {
        return 'permissions';
    }

    /** @return array<int, array<string, mixed>> */
    public function all(): array
    {
        return $this->pdo()
            ->query('SELECT id, name, slug, description FROM permissions ORDER BY slug, id')
            ->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $statement = $this->pdo()->prepare(
            'SELECT id, name, slug, description FROM permissions WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(\PDO::FETCH_ASSOC);

        return is_array($row) ? $row : null;
    }

    /** @return array<int, array<string, mixed>> */
    public function findDirectForUser(int $userId): array
    {
        $statement = $this->pdo()->prepare(
            'SELECT p.id, p.name, p.slug, p.description
             FROM user_permissions up
             INNER JOIN permissions p ON p.id = up.permission_id
             WHERE up.user_id = :user_id
             ORDER BY p.slug, p.id'
        );
        $statement->execute([':user_id' => $userId]);

        return $statement->fetchAll(\PDO::FETCH_ASSOC);
    }

    /** @param array<int, int> $permissionIds */
    public function setDirectForUser(int $userId, array $permissionIds): void
    {
        $pdo = $this->pdo();
        $permissionIds = array_values(array_unique(array_map('intval', $permissionIds)));
        $ownTransaction = !$pdo->inTransaction();

        if ($ownTransaction) {
            $pdo->beginTransaction();
        }

        try {
            $delete = $pdo->prepare('DELETE FROM user_permissions WHERE user_id = :user_id');
            $delete->execute([':user_id' => $userId]);

            if ($permissionIds !== []) {
                $insert = $pdo->prepare(
                    'INSERT INTO user_permissions (user_id, permission_id) VALUES (:user_id, :permission_id)'
                );
                foreach ($permissionIds as $permissionId) {
                    $insert->execute([
                        ':user_id' => $userId,
                        ':permission_id' => $permissionId,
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

    /** @return array<int, string> */
    public function effectiveSlugsForUser(int $userId): array
    {
        $statement = $this->pdo()->prepare(
            'SELECT DISTINCT p.slug
             FROM permissions p
             LEFT JOIN user_permissions up
                ON up.permission_id = p.id AND up.user_id = :direct_user_id
             LEFT JOIN role_permissions rp ON rp.permission_id = p.id
             LEFT JOIN user_roles ur
                ON ur.role_id = rp.role_id AND ur.user_id = :role_user_id
             WHERE up.user_id IS NOT NULL OR ur.user_id IS NOT NULL
             ORDER BY p.slug'
        );
        $statement->execute([
            ':direct_user_id' => $userId,
            ':role_user_id' => $userId,
        ]);

        return array_values(array_map(
            static fn (mixed $slug): string => (string) $slug,
            $statement->fetchAll(\PDO::FETCH_COLUMN)
        ));
    }
}
