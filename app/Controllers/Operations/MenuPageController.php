<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;

final class MenuPageController
{
    public function index(Request $request): Response
    {
        return $this->renderPage($request, null);
    }

    public function show(Request $request): Response
    {
        $id = (int) $request->attribute('id', 0);

        return $this->renderPage($request, $id > 0 ? $id : null);
    }

    private function renderPage(Request $request, ?int $initialMenuId): Response
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];

        $granted = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        $canView = Authorization::check($granted, 'menu.view');

        if (!$canView) {
            return $this->renderError(403, 'Zugriff verweigert', 'Ihre Rolle berechtigt nicht zur Menüverwaltung.');
        }

        $config = require base_path('public/ui/_config/operations/admin-menus.php');
        $config['can_manage'] = Authorization::check($granted, 'menu.manage');
        $config['initial_menu_id'] = $initialMenuId;

        return $this->render('admin-menus-page.php', [
            'pageTitle' => 'Menüverwaltung - Henz Software',
            'adminUser' => $adminUser,
            'logoutAction' => '/logout',
            'csrfToken' => app(CsrfTokenManager::class)->token(),
            'menusConfig' => $config,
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
