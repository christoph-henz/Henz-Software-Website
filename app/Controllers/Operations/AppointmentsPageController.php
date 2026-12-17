<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;

final class AppointmentsPageController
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

    private function renderPage(Request $request, ?int $bookingId): Response
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];

        $permissions = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        $canView = Authorization::check($permissions, 'booking.view');
        $canManage = Authorization::check($permissions, 'booking.manage');
        $canStorno = $canManage;

        if (!$canView) {
            return Response::json([
                'success' => false,
                'message' => 'Forbidden',
                'errors' => [
                    'permission' => ['insufficient_role'],
                ],
            ], 403);
        }

        $config = require base_path('public/ui/_config/operations/admin-appointments.php');
        $config['can_view_appointments'] = $canView;
        $config['can_manage_appointments'] = $canManage;
        $config['can_storno_appointments'] = $canStorno;
        $config['can_storno_appointments'] = $canStorno;
        $config['initial_appointment_id'] = $bookingId;

        return $this->render('admin-appointments-page.php', [
            'pageTitle' => 'Termine – Henz Software',
            'adminUser' => $adminUser,
            'logoutAction' => '/logout',
            'csrfToken' => app(CsrfTokenManager::class)->token(),
            'appointmentsConfig' => $config,
        ]);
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