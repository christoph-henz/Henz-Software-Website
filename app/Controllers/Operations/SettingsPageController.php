<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;
final class SettingsPageController
{
    public function index(Request $request): Response
    {
        $adminUser = $this->adminUser($request);

        if (!$this->hasPermission($adminUser, 'setting.view')) {
            return $this->renderError(
                403,
                'Zugriff verweigert',
                'Du hast keine Berechtigung, die Einstellungen aufzurufen.',
            );
        }

        $canManageAdmin = $this->hasPermission($adminUser, 'admin_setting.manage');
        $settingsConfig  = require base_path('public/ui/_config/operations/admin-settings.php');
        $hiddenKeys = $this->resolveHiddenKeys($settingsConfig);
        $settingsByGroup = $this->loadSettings($hiddenKeys);

        return $this->render('admin-settings-page.php', [
            'pageTitle'       => 'Einstellungen – Henz Software',
            'adminUser'       => $adminUser,
            'logoutAction'    => '/logout',
            'csrfToken'       => app(CsrfTokenManager::class)->token(),
            'settingsByGroup' => $settingsByGroup,
            'settingsConfig'  => $settingsConfig,
            'canManageAdmin'  => $canManageAdmin,
        ]);
    }

    public function save(Request $request): Response
    {
        $adminUser = $this->adminUser($request);

        if (!$this->hasPermission($adminUser, 'setting.manage')) {
            return $this->renderError(
                403,
                'Zugriff verweigert',
                'Du hast keine Berechtigung, Einstellungen zu ändern.',
            );
        }

        $canManageAdmin = $this->hasPermission($adminUser, 'admin_setting.manage');
        $settingsConfig  = require base_path('public/ui/_config/operations/admin-settings.php');
        $hiddenKeys = $this->resolveHiddenKeys($settingsConfig);

        // CSRF validation
        $submittedToken = trim((string) $request->input('_csrf', ''));

        if (!app(CsrfTokenManager::class)->isValid($submittedToken)) {
            return $this->renderError(
                403,
                'Ungültige Anfrage',
                'Das Sicherheitstoken ist ungültig. Bitte lade die Seite neu und versuche es erneut.',
            );
        }

        // Load settings the user is allowed to see/edit
        $settingsByGroup = $this->loadSettings($hiddenKeys);
        $flat = [];
        foreach ($settingsByGroup as $rows) {
            foreach ($rows as $row) {
                $flat[(string) $row['key']] = $row;
            }
        }

        $errors = [];

        foreach ($flat as $key => $setting) {
            $rawValue = $request->input($key);
            $type     = (string) ($setting['type'] ?? 'string');

            switch ($type) {
                case 'boolean':
                    // Unchecked checkboxes are absent from POST – treat as false
                    $coerced = ($rawValue !== null && $rawValue !== '0' && $rawValue !== 'false')
                        ? '1'
                        : '0';
                    break;

                case 'integer':
                    if ($rawValue === null || (string) $rawValue === '') {
                        $errors[$key] = 'Dieses Feld ist erforderlich.';
                        continue 2;
                    }
                    if (!is_numeric($rawValue)) {
                        $errors[$key] = 'Nur Ganzzahlen erlaubt.';
                        continue 2;
                    }
                    $coerced = (string) (int) $rawValue;
                    break;

                case 'json':
                    $jsonStr = (string) ($rawValue ?? '');
                    if ($jsonStr !== '') {
                        json_decode($jsonStr);
                        if (json_last_error() !== JSON_ERROR_NONE) {
                            $errors[$key] = 'Ungültiges JSON-Format.';
                            continue 2;
                        }
                    }
                    $coerced = $jsonStr;
                    break;

                default:
                    // string / email / url / text
                    $coerced = trim((string) ($rawValue ?? ''));
                    break;
            }

            db('settings')->where('`key`', $key)->update(['value' => $coerced]);
        }

        if ($errors !== []) {
            admin_flash('error', 'Einige Felder konnten nicht gespeichert werden. Bitte prüfe deine Eingaben.');
        } else {
            admin_flash('success', 'Einstellungen wurden erfolgreich gespeichert.');
        }

        return Response::redirect('/settings');
    }

    /**
     * Load all permitted settings rows from the database, grouped by group.
     *
     * @return array<string, list<array<string, mixed>>>
     */
    private function loadSettings(array $hiddenKeys = []): array
    {
        $rows    = db('settings')->select(['*'])->get();
        $grouped = [];

        foreach ($rows as $row) {
            $key = (string) ($row['key'] ?? '');
            if ($key !== '' && in_array($key, $hiddenKeys, true)) {
                continue;
            }

            $group             = (string) ($row['group'] ?? 'general');
            $grouped[$group][] = $row;
        }

        return $grouped;
    }

    /** @param array<string, mixed> $settingsConfig
     *  @return array<int, string>
     */
    private function resolveHiddenKeys(array $settingsConfig): array
    {
        $raw = $settingsConfig['hidden_keys'] ?? [];
        if (!is_array($raw)) {
            return [];
        }

        $keys = [];
        foreach ($raw as $entry) {
            $key = trim((string) $entry);
            if ($key !== '') {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    /** @return array<string, mixed> */
    private function adminUser(Request $request): array
    {
        $session    = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');

        return is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];
    }

    private function hasPermission(array $adminUser, string $permission): bool
    {
        $granted = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        return Authorization::check($granted, $permission);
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
