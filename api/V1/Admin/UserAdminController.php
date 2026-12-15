<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

use App\Controllers\Api\BaseApiController;
use App\Core\Database\Database;
use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Support\Authorization;
use App\Repositories\RoleRepository;
use App\Repositories\PermissionRepository;

final class UserAdminController extends BaseApiController
{
    public function __construct(
        private readonly RoleRepository $roles,
        private readonly PermissionRepository $permissions,
    )
    {
    }

    // ── List ─────────────────────────────────────────────────────────────────

    public function index(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.view')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $page    = max(1, (int) $request->query('page', 1));
        $perPage = min(100, max(1, (int) $request->query('per_page', 20)));
        $offset  = ($page - 1) * $perPage;
        $search  = trim((string) $request->query('q', ''));

        $pdo = app(Database::class)->connection();

        $where    = 'WHERE u.deleted_at IS NULL';
        $bindings = [];

        // Users without admin_setting.manage must not see users that have it.
        if (!$this->hasPermission($request, 'admin_setting.manage')) {
            $where .= ' AND u.id NOT IN (
                SELECT ur.user_id FROM user_roles ur
                INNER JOIN role_permissions rp ON rp.role_id = ur.role_id
                INNER JOIN permissions p ON p.id = rp.permission_id
                WHERE p.slug = :admin_slug_role
                UNION
                SELECT up.user_id FROM user_permissions up
                INNER JOIN permissions p2 ON p2.id = up.permission_id
                WHERE p2.slug = :admin_slug_direct
            )';
            $bindings[':admin_slug_role'] = 'admin_setting.manage';
            $bindings[':admin_slug_direct'] = 'admin_setting.manage';
        }

        if ($search !== '') {
            $where .= ' AND (u.first_name LIKE :q_first OR u.last_name LIKE :q_last OR u.email LIKE :q_email)';
            $searchLike = '%' . $search . '%';
            $bindings[':q_first'] = $searchLike;
            $bindings[':q_last'] = $searchLike;
            $bindings[':q_email'] = $searchLike;
        }

        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM users u $where");
        $countStmt->execute($bindings);
        $total = (int) $countStmt->fetchColumn();

        $stmt = $pdo->prepare(
            "SELECT u.id, u.first_name, u.last_name, u.email,
                    u.is_active, u.last_login_at, u.created_at
             FROM users u $where
             ORDER BY u.created_at DESC
             LIMIT :limit OFFSET :offset"
        );
        foreach ($bindings as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':limit', $perPage, \PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, \PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC);

        return $this->ok([
            'users' => array_map(
                fn (array $row): array => $this->formatUser($row),
                is_array($rows) ? $rows : []
            ),
            'meta' => [
                'page'        => $page,
                'per_page'    => $perPage,
                'total'       => $total,
                'total_pages' => (int) max(1, (int) ceil($total / $perPage)),
                'q'           => $search,
            ],
        ]);
    }

    // ── Create ────────────────────────────────────────────────────────────────

    public function store(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $firstName = trim((string) $request->input('first_name', ''));
        $lastName  = trim((string) $request->input('last_name', ''));
        $email     = strtolower(trim((string) $request->input('email', '')));
        $roleIds   = array_values(array_unique(array_map('intval', (array) $request->input('role_ids', []))));
        $permissionIds = array_values(array_unique(array_map('intval', (array) $request->input('permission_ids', []))));

        $errors = [];
        foreach (['role_ids', 'permission_ids'] as $field) {
            if (!$this->validAssignmentInput($request->input($field, []))) {
                $errors[$field][] = 'invalid';
            }
        }
        if ($firstName === '') {
            $errors['first_name'][] = 'required';
        }
        if ($lastName === '') {
            $errors['last_name'][] = 'required';
        }
        if ($email === '') {
            $errors['email'][] = 'required';
        } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'][] = 'invalid';
        }
        if ($roleIds !== [] && !$this->canAssignRoles($request, $roleIds)) {
            $errors['role_ids'][] = 'forbidden_roles';
        }
        if (!$this->canAssignPermissions($request, $permissionIds)) {
            $errors['permission_ids'][] = 'forbidden_permissions';
        }
        if ($errors !== []) {
            return $this->fail('Validation failed', 422, $errors);
        }

        $pdo = app(Database::class)->connection();

        $dup = $pdo->prepare('SELECT id FROM users WHERE email = :email AND deleted_at IS NULL LIMIT 1');
        $dup->execute([':email' => $email]);
        if ($dup->fetchColumn() !== false) {
            return $this->fail('Validation failed', 422, ['email' => ['already_exists']]);
        }

        [$userId, $inviteLink] = app(Database::class)->transaction(function (\PDO $pdo) use ($firstName, $lastName, $email, $roleIds, $permissionIds): array {
            $now = date('Y-m-d H:i:s');
            $username = substr(strstr($email, '@', true) ?: 'user', 0, 33) . '_' . bin2hex(random_bytes(8));
            $ins = $pdo->prepare(
                'INSERT INTO users (username, first_name, last_name, email, password_hash, is_active, created_at, updated_at)
                 VALUES (:username, :fn, :ln, :email, :ph, 0, :ca, :ua)'
            );
            $ins->execute([
                ':username' => $username,
                ':fn'    => $firstName,
                ':ln'    => $lastName,
                ':email' => $email,
                ':ph'    => '*LOCKED*',
                ':ca'    => $now,
                ':ua'    => $now,
            ]);
            $userId = (int) $pdo->lastInsertId();

            if ($roleIds !== []) {
                $this->roles->setForUser($userId, $roleIds);
            }
            $this->permissions->setDirectForUser($userId, $permissionIds);

            $inviteLink = $this->generateInviteToken($pdo, $userId);
            return [$userId, $inviteLink];
        });

        $row = $pdo->prepare(
            'SELECT id, first_name, last_name, email, is_active, created_at FROM users WHERE id = :id'
        );
        $row->execute([':id' => $userId]);
        $userData = $row->fetch(\PDO::FETCH_ASSOC);

        return $this->ok([
            'user'         => $this->formatUser(is_array($userData) ? $userData : []),
            'invite_link'  => $inviteLink,
        ], 201);
    }

    // ── Update ────────────────────────────────────────────────────────────────

    public function update(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $id = (int) $request->attribute('id', 0);
        if ($id <= 0) {
            return $this->fail('Validation failed', 422, ['id' => ['required']]);
        }

        $pdo   = app(Database::class)->connection();
        $check = $pdo->prepare('SELECT id FROM users WHERE id = :id AND deleted_at IS NULL LIMIT 1');
        $check->execute([':id' => $id]);
        if ($check->fetchColumn() === false) {
            return $this->fail('User not found', 404);
        }

        $fields   = [];
        $bindings = [];

        $firstName = trim((string) $request->input('first_name', ''));
        if ($firstName !== '') {
            $fields[]       = 'first_name = :fn';
            $bindings[':fn'] = $firstName;
        }

        $lastName = trim((string) $request->input('last_name', ''));
        if ($lastName !== '') {
            $fields[]       = 'last_name = :ln';
            $bindings[':ln'] = $lastName;
        }

        // Prevent self-modification of roles
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $selfId     = (int) ((($request->session())[$sessionKey] ?? [])['id'] ?? 0);

        $newRoleIds = null;
        $newPermissionIds = null;
        foreach (['role_ids', 'permission_ids'] as $field) {
            if ($request->input($field) !== null && !$this->validAssignmentInput($request->input($field))) {
                return $this->fail('Validation failed', 422, [$field => ['invalid']]);
            }
        }
        if ($request->input('role_ids') !== null) {
            if ($id === $selfId) {
                return $this->fail('Forbidden', 403, ['role_ids' => ['cannot_edit_own_permissions']]);
            }
            $newRoleIds = array_values(array_unique(array_map('intval', (array) $request->input('role_ids', []))));
            $oldRoleIds = array_column($this->roles->findForUser($id), 'id');
            $changedRoleIds = array_merge(array_diff($newRoleIds, $oldRoleIds), array_diff($oldRoleIds, $newRoleIds));
            if (!$this->canAssignRoles($request, $changedRoleIds)) {
                return $this->fail('Validation failed', 422, ['role_ids' => ['forbidden_roles']]);
            }
        }
        if ($request->input('permission_ids') !== null) {
            if ($id === $selfId) {
                return $this->fail('Forbidden', 403, ['permission_ids' => ['cannot_edit_own_permissions']]);
            }
            $newPermissionIds = array_values(array_unique(array_map('intval', (array) $request->input('permission_ids', []))));
            $oldPermissionIds = array_column($this->permissions->findDirectForUser($id), 'id');
            $changedPermissionIds = array_merge(array_diff($newPermissionIds, $oldPermissionIds), array_diff($oldPermissionIds, $newPermissionIds));
            if (!$this->canAssignPermissions($request, $changedPermissionIds)) {
                return $this->fail('Validation failed', 422, ['permission_ids' => ['forbidden_permissions']]);
            }
        }

        // Prevent self-deactivation
        if ($request->input('is_active') !== null) {
            $isActive = (int) (bool) $request->input('is_active', 1);
            if ($id === $selfId && $isActive === 0) {
                return $this->fail('Forbidden', 403, ['is_active' => ['cannot_deactivate_self']]);
            }
            if ($id !== $selfId) {
                $fields[]       = 'is_active = :ia';
                $bindings[':ia'] = $isActive;
            }
        }

        if ($fields === [] && $newRoleIds === null && $newPermissionIds === null) {
            return $this->fail('No fields to update', 422);
        }

        app(Database::class)->transaction(function (\PDO $pdo) use ($id, $newRoleIds, $newPermissionIds, $fields, $bindings): void {
            if ($newRoleIds !== null) {
                $this->roles->setForUser($id, $newRoleIds);
            }
            if ($newPermissionIds !== null) {
                $this->permissions->setDirectForUser($id, $newPermissionIds);
            }
            if ($fields !== []) {
                $fields[] = 'updated_at = :ua';
                $bindings[':ua'] = date('Y-m-d H:i:s');
                $bindings[':id'] = $id;
                $pdo->prepare('UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = :id')->execute($bindings);
            }
        });

        $row = $pdo->prepare(
            'SELECT id, first_name, last_name, email, is_active, last_login_at, created_at FROM users WHERE id = :id'
        );
        $row->execute([':id' => $id]);
        $userData = $row->fetch(\PDO::FETCH_ASSOC);

        return $this->ok(['user' => $this->formatUser(is_array($userData) ? $userData : [])]);
    }

    // ── Soft-delete ───────────────────────────────────────────────────────────

    public function destroy(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $id = (int) $request->attribute('id', 0);
        if ($id <= 0) {
            return $this->fail('Validation failed', 422, ['id' => ['required']]);
        }

        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $selfId     = (int) ((($request->session())[$sessionKey] ?? [])['id'] ?? 0);
        if ($id === $selfId) {
            return $this->fail('Cannot delete your own account', 403);
        }

        $pdo   = app(Database::class)->connection();
        $check = $pdo->prepare('SELECT id FROM users WHERE id = :id AND deleted_at IS NULL LIMIT 1');
        $check->execute([':id' => $id]);
        if ($check->fetchColumn() === false) {
            return $this->fail('User not found', 404);
        }

        $now = date('Y-m-d H:i:s');
        $pdo->prepare('UPDATE users SET deleted_at = :ua, updated_at = :ua WHERE id = :id')
            ->execute([':ua' => $now, ':id' => $id]);

        return $this->ok(['deleted' => true, 'id' => $id]);
    }

    // ── Regenerate invite ─────────────────────────────────────────────────────

    public function invite(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $id = (int) $request->attribute('id', 0);
        if ($id <= 0) {
            return $this->fail('Validation failed', 422, ['id' => ['required']]);
        }

        $pdo   = app(Database::class)->connection();
        $check = $pdo->prepare('SELECT id FROM users WHERE id = :id AND deleted_at IS NULL LIMIT 1');
        $check->execute([':id' => $id]);
        if ($check->fetchColumn() === false) {
            return $this->fail('User not found', 404);
        }

        $inviteLink = $this->generateInviteToken($pdo, $id);

        return $this->ok(['invite_link' => $inviteLink]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function generateInviteToken(\PDO $pdo, int $userId): string
    {
        $token     = bin2hex(random_bytes(32)); // 64 hex chars
        $expiresAt = date('Y-m-d H:i:s', time() + 7200); // +2 hours

        $pdo->prepare(
            'INSERT INTO password_resets (user_id, token, expires_at) VALUES (:uid, :token, :exp)'
        )->execute([':uid' => $userId, ':token' => $token, ':exp' => $expiresAt]);

        // Log invite link – email sending added in E-001/E-002
        error_log('Invite link for user_id=' . $userId . ': /login?token=' . $token);

        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $host   = $_SERVER['HTTP_HOST'] ?? 'localhost';

        return $scheme . '://' . $host . '/login?token=' . $token;
    }

    /** @param array<string, mixed> $row */
    private function formatUser(array $row): array
    {
        $userId = (int) ($row['id'] ?? 0);

        return [
            'id'            => $userId,
            'first_name'    => (string) ($row['first_name'] ?? ''),
            'last_name'     => (string) ($row['last_name'] ?? ''),
            'email'         => (string) ($row['email'] ?? ''),
            'roles'         => $userId > 0 ? $this->roles->findForUser($userId) : [],
            'direct_permissions' => $userId > 0 ? $this->permissions->findDirectForUser($userId) : [],
            'is_active'     => (bool) ($row['is_active'] ?? false),
            'last_login_at' => $row['last_login_at'] ?? null,
            'created_at'    => (string) ($row['created_at'] ?? ''),
        ];
    }

    /**
     * A user may only assign roles whose permissions they already possess
     * themselves, unless they hold admin_setting.manage (superuser override).
     *
     * @param array<int, int> $roleIds
     */
    private function canAssignRoles(Request $request, array $roleIds): bool
    {
        $actorPermissions = $this->grantedPermissions($request);

        foreach ($roleIds as $roleId) {
            if ($this->roles->findById((int) $roleId) === null) {
                return false;
            }
            foreach ($this->roles->findPermissions((int) $roleId) as $permission) {
                if (!$this->hasPermission($request, 'admin_setting.manage') && !Authorization::check($actorPermissions, (string) $permission['slug'])) {
                    return false;
                }
            }
        }

        return true;
    }

    private function canAssignPermissions(Request $request, array $permissionIds): bool
    {
        foreach ($permissionIds as $permissionId) {
            $permission = $this->permissions->findById((int) $permissionId);
            if ($permission === null || (!$this->hasPermission($request, 'admin_setting.manage') &&
                !Authorization::check($this->grantedPermissions($request), (string) $permission['slug']))) {
                return false;
            }
        }

        return true;
    }

    private function validAssignmentInput(mixed $value): bool
    {
        if (!is_array($value)) {
            return false;
        }
        foreach ($value as $id) {
            if (filter_var($id, FILTER_VALIDATE_INT) === false || (int) $id <= 0) {
                return false;
            }
        }

        return true;
    }
}
