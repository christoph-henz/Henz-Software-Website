<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;
use App\Repositories\RoleRepository;

final class UsersPageController
{
    public function __construct(private readonly RoleRepository $roles)
    {
    }

    public function index(Request $request): Response
    {
        $session    = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser  = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];

        $granted = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        $canManage = Authorization::check($granted, 'user.manage');

        if (!Authorization::check($granted, 'user.view')) {
            return $this->renderError(403, 'Zugriff verweigert', 'Ihre Rolle berechtigt nicht zur Benutzerverwaltung.');
        }

        $config                               = require base_path('public/ui/_config/operations/admin-users.php');
        $config['can_manage']                 = $canManage;
        $config['current_user_id']            = (int) ($adminUser['id'] ?? 0);
        $config['current_permissions']        = $granted;
        $config['can_manage_settings']        = Authorization::check($granted, 'setting.manage');
        $config['can_manage_admin_settings']  = Authorization::check($granted, 'admin_setting.manage');
        $config['role_catalog']               = $this->roles->all();
        foreach ($config['role_catalog'] as &$role) {
            $role['permissions'] = $this->roles->findPermissions((int) $role['id']);
        }
        unset($role);

        return $this->render('admin-users-page.php', [
            'pageTitle'    => 'Benutzerverwaltung – Henz Software',
            'adminUser'    => $adminUser,
            'logoutAction' => '/logout',
            'csrfToken'    => app(CsrfTokenManager::class)->token(),
            'usersConfig'  => $config,
        ]);
    }

    private function renderError(int $code, string $title, string $message): Response
    {
        $hints = [];
        ob_start();
        require base_path('public/ui/_templates/error-page.php');
        $html = (string) ob_get_clean();

        return new Response($html, $code, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    /** @param array<string, mixed> $data */
    private function render(string $template, array $data = [], int $status = 200): Response
    {
        extract($data, EXTR_SKIP);

        ob_start();
        require base_path('public/ui/_templates/operations/' . $template);
        $html = (string) ob_get_clean();

        return new Response($html, $status, ['Content-Type' => 'text/html; charset=utf-8']);
    }
}
