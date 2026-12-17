<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;
use App\Repositories\PermissionRepository;
use App\Repositories\RoleRepository;

final class RolesPageController
{
    public function __construct(
        private readonly RoleRepository $roles,
        private readonly PermissionRepository $permissions,
    ) {
    }

    public function index(Request $request): Response
    {
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = $request->session()[$sessionKey] ?? [];
        $granted = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        if (!Authorization::check($granted, 'user.manage')) {
            $code = 403;
            $title = 'Zugriff verweigert';
            $message = 'Ihre Rolle berechtigt nicht zur Rollen- und Berechtigungsverwaltung.';
            $hints = [];
            ob_start();
            require base_path('public/ui/_templates/error-page.php');
            return new Response((string) ob_get_clean(), 403, ['Content-Type' => 'text/html; charset=utf-8']);
        }

        $rolesConfig = require base_path('public/ui/_config/operations/admin-roles.php');
        $rolesConfig['role_catalog'] = $this->roles->all();
        foreach ($rolesConfig['role_catalog'] as &$role) {
            $role['permissions'] = $this->roles->findPermissions((int) $role['id']);
        }
        unset($role);
        $rolesConfig['permission_catalog'] = $this->permissions->all();
        $pageTitle = 'Rollen & Berechtigungen';
        $logoutAction = '/logout';
        $csrfToken = app(CsrfTokenManager::class)->token();
        ob_start();
        require base_path('public/ui/_templates/operations/admin-roles-page.php');
        return new Response((string) ob_get_clean(), 200, ['Content-Type' => 'text/html; charset=utf-8']);
    }
}