<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

/**
 * RoleAdminController
 *
 * Manages roles and their permission bundles (RBAC). Creating/editing roles
 * is restricted to user.manage since roles can grant permissions to users.
 */

use App\Controllers\Api\BaseApiController;
use App\Core\Database\Database;
use App\Core\Exceptions\NotFoundHttpException;
use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Repositories\PermissionRepository;
use App\Repositories\RoleRepository;

final class RoleAdminController extends BaseApiController
{
    public function __construct(
        private readonly RoleRepository $roles,
        private readonly PermissionRepository $permissions,
    ) {
    }

    public function index(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        return $this->ok(['roles' => $this->roles->all()]);
    }

    public function show(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $role = $this->requireRole($request);
        $role['permissions'] = $this->roles->findPermissions((int) $role['id']);

        return $this->ok(['role' => $role]);
    }

    public function store(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $data = $this->validate($request, ['name' => 'required', 'slug' => 'required']);

        $errors = $this->definitionErrors($data, false);
        if ($errors !== []) {
            return $this->fail('Bitte Name, Slug und Berechtigungen prüfen.', 422, $errors);
        }
        $permissionIds = array_map('intval', (array) ($data['permission_ids'] ?? []));

        $roleId = app(Database::class)->transaction(function () use ($data, $permissionIds): int {
            $roleId = $this->roles->create([
                'name' => trim((string) $data['name']),
                'slug' => trim((string) $data['slug']),
                'description' => isset($data['description']) ? (string) $data['description'] : null,
            ]);
            $this->roles->setPermissions($roleId, $permissionIds);
            return $roleId;
        });

        $role = $this->roles->findById($roleId);
        $role['permissions'] = $this->roles->findPermissions($roleId);

        return $this->ok(['role' => $role], 201);
    }

    public function update(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $role = $this->requireRole($request);
        $roleId = (int) $role['id'];
        $data = $request->all();
        $errors = $this->definitionErrors(array_merge($role, $data), false, $roleId);
        if ($errors !== []) {
            return $this->fail('Bitte Name, Slug und Berechtigungen prüfen.', 422, $errors);
        }

        $payload = array_intersect_key($data, array_flip(['name', 'slug', 'description']));
        foreach (['name', 'slug'] as $field) {
            if (isset($payload[$field])) {
                $payload[$field] = trim((string) $payload[$field]);
            }
        }
        app(Database::class)->transaction(function () use ($roleId, $payload, $data): void {
            if ($payload !== []) {
                $this->roles->update($roleId, $payload);
            }
            if (array_key_exists('permission_ids', $data)) {
                $this->roles->setPermissions($roleId, array_map('intval', (array) $data['permission_ids']));
            }
        });

        $updated = $this->roles->findById($roleId);
        $updated['permissions'] = $this->roles->findPermissions($roleId);

        return $this->ok(['role' => $updated]);
    }

    public function destroy(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        $role = $this->requireRole($request);
        $this->roles->delete((int) $role['id']);

        return $this->ok(['deleted' => true]);
    }

    public function permissionCatalog(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }

        return $this->ok(['permissions' => $this->permissions->all()]);
    }

    public function storePermission(Request $request): Response
    {
        if (!$this->hasPermission($request, 'user.manage')) {
            return $this->fail('Forbidden', 403, ['permission' => ['insufficient_role']]);
        }
        $data = $this->validate($request, ['name' => 'required', 'slug' => 'required']);
        $errors = $this->definitionErrors($data, true);
        if ($errors !== []) {
            return $this->fail('Bitte Name und Slug prüfen; diese müssen eindeutig sein.', 422, $errors);
        }
        $id = (int) db('permissions')->insert([
            'name' => trim((string) $data['name']),
            'slug' => trim((string) $data['slug']),
            'description' => (string) ($data['description'] ?? ''),
        ]);

        return $this->ok(['permission' => $this->permissions->findById($id)], 201);
    }

    private function definitionErrors(array $data, bool $isPermission, int $excludeId = 0): array
    {
        $errors = [];
        $table = $isPermission ? 'permissions' : 'roles';
        foreach (['name', 'slug'] as $field) {
            $value = trim((string) ($data[$field] ?? ''));
            if ($value === '' || mb_strlen($value) > 100) {
                $errors[$field][] = 'invalid';
            }
            $existing = db($table)->where($field, $value)->first();
            if ($existing !== null && (int) $existing['id'] !== $excludeId) {
                $errors[$field][] = 'already_exists';
            }
        }
        $pattern = $isPermission ? '/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/' : '/^[a-z][a-z0-9_-]*$/';
        if (!preg_match($pattern, trim((string) ($data['slug'] ?? '')))) {
            $errors['slug'][] = 'invalid';
        }
        if (!$isPermission && array_key_exists('permission_ids', $data)) {
            if (!is_array($data['permission_ids'])) {
                $errors['permission_ids'][] = 'invalid';
            } else {
                foreach ($data['permission_ids'] as $id) {
                    if (!filter_var($id, FILTER_VALIDATE_INT) || $this->permissions->findById((int) $id) === null) {
                        $errors['permission_ids'][] = 'invalid';
                        break;
                    }
                }
            }
        }

        return $errors;
    }

    /** @return array<string, mixed> */
    private function requireRole(Request $request): array
    {
        $id = (int) $request->attribute('id', 0);
        $role = $id > 0 ? $this->roles->findById($id) : null;
        if ($role === null) {
            throw new NotFoundHttpException('Role not found');
        }

        return $role;
    }
}
