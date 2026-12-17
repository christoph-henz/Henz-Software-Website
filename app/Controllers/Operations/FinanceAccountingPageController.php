<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;

final class FinanceAccountingPageController
{
    public function index(Request $request): Response
    {
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = $request->session()[$sessionKey] ?? [];
        $permissions = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        if (!Authorization::check($permissions, 'finance.view')) {
            return $this->renderError(
                403,
                'Zugriff verweigert',
                'Du hast keine Berechtigung, die Buchhaltung aufzurufen.'
            );
        }

        $path = (string) parse_url($request->path(), PHP_URL_PATH);
        $section = str_replace('/finance/accounting', '', $path);
        $section = $section === '' ? 'dashboard' : trim($section, '/');
        $section = preg_replace('#/\d+$#', '', $section) ?: $section;
        $allowed = [
            'dashboard', 'bookings', 'bookings/create', 'income', 'expenses',
            'invoices', 'assets', 'accounts', 'periods', 'vouchers', 'euer', 'tax-exports', 'settings',
        ];
        if (!in_array($section, $allowed, true)) {
            return $this->renderError(404, 'Seite nicht gefunden', 'Der Buchhaltungsbereich wurde nicht gefunden.');
        }

        $config = require base_path('public/ui/_config/operations/admin-accounting.php');
        $config['can_manage'] = Authorization::check($permissions, 'finance.manage');
        $config['section'] = $section;
        $config['year'] = (int) date('Y');
        $config['booking_id'] = (int) $request->attribute('id', 0);

        $pageTitle = 'Buchhaltung - Henz Software Operations';
        $logoutAction = '/logout';
        $csrfToken = app(CsrfTokenManager::class)->token();

        ob_start();
        require base_path('public/ui/_templates/operations/admin-accounting-page.php');
        return new Response((string) ob_get_clean(), 200, [
            'Content-Type' => 'text/html; charset=utf-8',
        ]);
    }

    private function renderError(int $status, string $title, string $message): Response
    {
        $hints = [];
        ob_start();
        require base_path('public/ui/_templates/error-page.php');
        return new Response((string) ob_get_clean(), $status, [
            'Content-Type' => 'text/html; charset=utf-8',
        ]);
    }
}
