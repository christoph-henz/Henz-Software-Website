<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;
final class ClientsPageController
{
    public function index(Request $request): Response
    {
        return $this->renderPage($request, null, 'list');
    }

    public function show(Request $request): Response
    {
        $id = (int) $request->attribute('id', 0);
        if ($id <= 0) {
            return Response::redirect('/clients', 302);
        }

        return $this->renderPage($request, $id, 'record');
    }

    public function tickets(Request $request): Response
    {
        return $this->renderPage($request, null, 'tickets');
    }

    private function renderPage(Request $request, ?int $pathClientId, string $viewMode): Response
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];

        $permissions = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        $canView = Authorization::check($permissions, 'client.view');
        $canManage = Authorization::check($permissions, 'client.manage');
        $canUseFormTemplates = Authorization::check($permissions, 'form_template.use_for_clients');
        $canViewProjects = Authorization::check($permissions, 'project.view');

        if (!$canView) {
            return $this->renderError(403, 'Zugriff verweigert', 'Ihre Rolle berechtigt nicht zur Clientverwaltung.');
        }

        $config = require base_path('public/ui/_config/operations/admin-clients.php');
        $queryClientId = (int) $request->query('client_id', 0);
        $initialClientId = $pathClientId ?? ($queryClientId > 0 ? $queryClientId : null);

        $packagesRaw = strtolower(trim((string) $request->query('packages', '0')));
        $openPackages = in_array($packagesRaw, ['1', 'true', 'yes'], true);
        $invoicesRaw = strtolower(trim((string) $request->query('invoices', '0')));
        $openInvoices = in_array($invoicesRaw, ['1', 'true', 'yes'], true);

        $config['can_view_clients'] = $canView;
        $config['can_manage_clients'] = $canManage;
        $config['can_use_form_templates_for_clients'] = $canUseFormTemplates;
        $config['can_view_projects'] = $canViewProjects;
        $config['initial_client_id'] = $initialClientId;
        $config['initial_packages_open'] = $openPackages;
        $config['initial_invoices_open'] = $openInvoices;
        $config['view_mode'] = $viewMode;

        $title = 'Clientverwaltung - Henz Software';
        if ($viewMode === 'tickets') {
            $config['default_sort'] = 'created_at';
            $config['default_direction'] = 'desc';
            $title = 'Tickets - Henz Software';
        }

        return $this->render('admin-clients-page.php', [
            'pageTitle' => $title,
            'adminUser' => $adminUser,
            'logoutAction' => '/logout',
            'csrfToken' => app(CsrfTokenManager::class)->token(),
            'clientsConfig' => $config,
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
