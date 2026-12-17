<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Database\Database;
use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;
use App\Repositories\ArticleRepository;
use App\Repositories\MenuArticleRepository;
use App\Repositories\MenuRepository;
use App\Repositories\MenuSectionArticleRepository;
use App\Repositories\MenuSectionRepository;
use App\Services\FormRecordValidationService;
use App\Services\FormTemplatePdfService;
use App\Services\FormTemplateService;

final class FormUsagePageController
{
    public function index(Request $request): Response
    {
        $adminUser = $this->adminUser($request);
        if (!$this->canUseForms($adminUser)) {
            return $this->errorPage(403, 'Zugriff verweigert', 'Ihre Rolle darf keine Formulare ausfüllen.');
        }

        $templates = [];
        try {
            $result = app(FormTemplateService::class)->list(['is_active' => 1], 'name', 'ASC', 1, 100);
            foreach ($result['data'] as $template) {
                $versions = app(FormTemplateService::class)->listVersions((int) $template['id']);
                foreach ($versions as $version) {
                    if (empty($version['published_at'])) {
                        continue;
                    }
                    $templates[] = [
                        'id' => (int) $template['id'],
                        'name' => (string) $template['name'],
                        'description' => (string) ($template['description'] ?? ''),
                        'version_id' => (int) $version['id'],
                        'version_no' => (int) $version['version_no'],
                        'schema_json' => is_array($version['schema_json'] ?? null) ? $version['schema_json'] : [],
                    ];
                    break;
                }
            }
        } catch (\Throwable) {
            $templates = [];
        }

        $pageTitle = 'Formulare ausfüllen – Dionysos';
        $logoutAction = '/logout';
        $formUsageConfig = [
            'templates' => $templates,
            'pdf_url' => '/form-use/pdf',
            'csrf_token' => app(CsrfTokenManager::class)->token(),
            'payment_settings' => $this->loadPaymentSettings(),
        ];
        ob_start();
        require base_path('public/ui/_templates/operations/form-usage-page.php');
        return new Response((string) ob_get_clean(), 200, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    public function generatePdf(Request $request): Response
    {
        if (!$this->canUseForms($this->adminUser($request))) {
            return Response::json(['success' => false, 'error' => true, 'message' => 'Forbidden'], 403);
        }

        $payload = $request->all();
        $templateId = (int) ($payload['template_id'] ?? 0);
        $versionId = (int) ($payload['version_id'] ?? 0);
        $values = is_array($payload['values'] ?? null) ? $payload['values'] : [];
        $clientName = trim((string) ($payload['client_name'] ?? ''));

        try {
            $templateService = app(FormTemplateService::class);
            $template = $templateService->getById($templateId);
            if (empty($template['is_active'])) {
                return Response::json(['success' => false, 'error' => true, 'message' => 'Formular ist nicht aktiv.'], 422);
            }
            $version = $templateService->getVersionById($templateId, $versionId);
            $schema = is_array($version['schema_json'] ?? null) ? $version['schema_json'] : [];
            $schema = $this->refreshMenuSnapshots($schema);
            $version['schema_json'] = $schema;
            $values = app(FormRecordValidationService::class)->validateAndNormalizePayload(
                $values,
                $schema,
                'Europe/Berlin',
                true
            );
            $pdf = app(FormTemplatePdfService::class)->renderFilledTemplateVersionPdf($template, $version, $values, $clientName);
        } catch (\App\Core\Exceptions\NotFoundHttpException $exception) {
            return Response::json(['success' => false, 'error' => true, 'message' => $exception->getMessage()], 404);
        } catch (\App\Core\Exceptions\ValidationHttpException $exception) {
            return Response::json(['success' => false, 'error' => true, 'message' => $exception->getMessage(), 'errors' => $exception->errors()], 422);
        } catch (\Throwable $exception) {
            error_log(sprintf('[form-use/pdf] %s: %s', $exception::class, $exception->getMessage()));
            $message = (bool) config('app.debug', false)
                ? $exception->getMessage()
                : 'PDF konnte nicht erstellt werden.';
            return Response::json(['success' => false, 'error' => true, 'message' => $message], 500);
        }

        return new Response((string) $pdf['content'], 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="' . (string) $pdf['file_name'] . '"',
            'Content-Length' => (string) strlen((string) $pdf['content']),
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** @return array<string, string> */
    private function loadPaymentSettings(): array
    {
        try {
            $pdo = app(Database::class)->connection();
            $stmt = $pdo->prepare("SELECT `key`, `value` FROM settings WHERE `key` IN ('bank_data_name', 'bank_data_iban', 'bank_data_bic')");
            $stmt->execute();
            $settings = [];
            foreach ($stmt->fetchAll(\PDO::FETCH_ASSOC) as $row) {
                $settings[(string) ($row['key'] ?? '')] = trim((string) ($row['value'] ?? ''));
            }
            return $settings;
        } catch (\Throwable) {
            return [];
        }
    }

    /** @param array<int, mixed> $schema @return array<int, mixed> */
    private function refreshMenuSnapshots(array $schema): array
    {
        foreach ($schema as $index => $item) {
            if (!is_array($item)) continue;

            if (strtolower((string) ($item['type'] ?? '')) === 'section') {
                $children = $item['items'] ?? [];
                $schema[$index]['items'] = is_array($children) ? $this->refreshMenuSnapshots($children) : [];
                continue;
            }

            if (strtolower((string) ($item['type'] ?? '')) !== 'menu_list') continue;
            $menus = [];
            foreach (is_array($item['selected_items'] ?? null) ? $item['selected_items'] : [] as $selected) {
                $menuId = (int) (is_array($selected) ? ($selected['id'] ?? 0) : $selected);
                if ($menuId <= 0) continue;
                $menu = $this->currentMenuSnapshot($menuId);
                if ($menu !== null) $menus[] = $menu;
            }
            $schema[$index]['selected_items'] = $menus;
        }

        return $schema;
    }

    /** @return array<string, mixed>|null */
    private function currentMenuSnapshot(int $menuId): ?array
    {
        $menu = app(MenuRepository::class)->findById($menuId);
        if ($menu === null || (string) ($menu['status'] ?? '') !== 'ACTIVE') return null;

        $menuArticles = [];
        foreach (app(MenuArticleRepository::class)->findByMenu($menuId) as $menuArticle) {
            if ((string) ($menuArticle['status'] ?? '') !== 'AVAILABLE') continue;
            $articleId = (int) ($menuArticle['article_id'] ?? 0);
            $article = $articleId > 0 ? app(ArticleRepository::class)->findById($articleId) : null;
            if ($article === null || (string) ($article['status'] ?? '') !== 'ACTIVE') continue;
            $displayName = trim((string) ($article['display_name'] ?? ''));
            if ($displayName !== '') $article['name'] = $displayName;
            $menuArticles[(int) $menuArticle['id']] = $article;
        }

        $articles = [];
        $sortOrder = 0;
        foreach (app(MenuSectionRepository::class)->findByMenu($menuId) as $section) {
            if ((string) ($section['status'] ?? '') !== 'ACTIVE') continue;
            foreach (app(MenuSectionArticleRepository::class)->findBySection((int) $section['id']) as $sectionArticle) {
                if ((string) ($sectionArticle['status'] ?? '') !== 'VISIBLE') continue;
                $article = $menuArticles[(int) ($sectionArticle['menu_article_id'] ?? 0)] ?? null;
                if ($article === null) continue;
                $articles[] = [
                    'id' => (int) ($article['id'] ?? 0),
                    'name' => (string) ($article['name'] ?? ''),
                    'description' => (string) ($article['description'] ?? ''),
                    'plu' => $article['plu'] ?? null,
                    'base_price' => $article['base_price'] ?? null,
                    'section_name' => (string) ($section['name'] ?? ''),
                    'sort_order' => $sortOrder++,
                ];
            }
        }

        return [
            'id' => $menuId,
            'name' => (string) ($menu['name'] ?? ''),
            'description' => (string) ($menu['description'] ?? ''),
            'articles' => $articles,
        ];
    }

    /** @return array<string, mixed> */
    private function adminUser(Request $request): array
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        return is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];
    }

    /** @param array<string, mixed> $adminUser */
    private function canUseForms(array $adminUser): bool
    {
        $permissions = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        return Authorization::check($permissions, 'form_template.use_for_clients');
    }

    private function errorPage(int $status, string $title, string $message): Response
    {
        $code = $status;
        $hints = [];
        ob_start();
        require base_path('public/ui/_templates/error-page.php');
        return new Response((string) ob_get_clean(), $status, ['Content-Type' => 'text/html; charset=utf-8']);
    }
}