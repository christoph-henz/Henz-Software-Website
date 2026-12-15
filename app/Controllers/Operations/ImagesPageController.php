<?php

declare(strict_types=1);

namespace App\Controllers\Operations;

use App\Core\Http\Request;
use App\Core\Http\Response;
use App\Core\Security\CsrfTokenManager;
use App\Core\Support\Authorization;

final class ImagesPageController
{
    private const DEFAULT_MAX_FILE_SIZE_MB = 5;

    public function index(Request $request): Response
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $adminUser = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];

        $granted = is_array($adminUser['permissions'] ?? null) ? $adminUser['permissions'] : [];
        $canManage = Authorization::check($granted, 'media.manage');

        if (!$canManage) {
            return Response::json([
                'success' => false,
                'message' => 'Forbidden',
                'errors' => [
                    'permission' => ['insufficient_role'],
                ],
            ], 403);
        }

        $config = require base_path('public/ui/_config/operations/admin-images.php');
        $config['can_manage_media'] = $canManage;
        $config['gallery_slots'] = $this->buildGallerySlotsFromAssignments();

        $configuredMax = $this->readMediaMaxFileSizeBytes();
        $chunkSize = (int) ($config['upload_chunk_size_bytes'] ?? (500 * 1024));

        $config['max_file_size_bytes'] = $configuredMax;
        $config['max_file_size_label'] = $this->formatBytesLabel($configuredMax);
        $config['upload_chunk_size_bytes'] = $chunkSize > 0 ? $chunkSize : (500 * 1024);
        $config['upload_chunk_size_label'] = $this->formatBytesLabel((int) $config['upload_chunk_size_bytes']);

        return $this->render('admin-images-page.php', [
            'pageTitle' => 'Bilderverwaltung - Henz Software',
            'adminUser' => $adminUser,
            'logoutAction' => '/logout',
            'csrfToken' => app(CsrfTokenManager::class)->token(),
            'imagesConfig' => $config,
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

    private function readMediaMaxFileSizeBytes(): int
    {
        return $this->readMediaMaxFileSizeMb() * 1024 * 1024;
    }

    private function readMediaMaxFileSizeMb(): int
    {
        try {
            $row = db('settings')
                ->where('`key`', 'media_max_file_size')
                ->select(['value'])
                ->first();
        } catch (\Throwable) {
            return self::DEFAULT_MAX_FILE_SIZE_MB;
        }

        $value = (string) ($row['value'] ?? '');
        if (!is_numeric($value)) {
            return self::DEFAULT_MAX_FILE_SIZE_MB;
        }

        $parsed = (int) $value;
        if ($parsed < 1) {
            return self::DEFAULT_MAX_FILE_SIZE_MB;
        }

        return min($parsed, 5120);
    }

    /**
     * @return array<int, array{page_key:string,label:string,sections:array<int, array{section_key:string,label:string,slots:array<int, string>}>}>
     */
    private function buildGallerySlotsFromAssignments(): array
    {
        $rows = [];
        $catalogue = require base_path('public/ui/_config/media-slots.php');

        foreach ($catalogue as $page) {
            foreach ($page['sections'] as $section) {
                foreach ($section['slots'] as $slot) {
                    $rows[] = [
                        'page_key' => $page['page_key'],
                        'page_label' => $page['label'] ?? '',
                        'section_key' => $section['section_key'],
                        'section_label' => $section['label'] ?? '',
                        'slot_key' => $slot,
                    ];
                }
            }
        }

        $this->appendStructuredSlotRows($rows, 'services', 'service', 'name', 'slug');
        $this->appendStructuredSlotRows($rows, 'referenced_projects', 'project', 'title', 'project_slug');

        /** @var array<string, array{page_key:string,label:string,sections:array<string, array{section_key:string,label:string,slots:array<int, string>}>}> $pages */
        $pages = [];

        foreach ($rows as $row) {
            $pageKey = trim((string) ($row['page_key'] ?? ''));
            $sectionKey = trim((string) ($row['section_key'] ?? 'default'));
            $slotKey = trim((string) ($row['slot_key'] ?? ''));

            if ($pageKey === '' || $slotKey === '') {
                continue;
            }

            if (!isset($pages[$pageKey])) {
                $pages[$pageKey] = [
                    'page_key' => $pageKey,
                    'label' => trim((string) ($row['page_label'] ?? '')) ?: $this->galleryPageLabel($pageKey),
                    'sections' => [],
                ];
            }

            if (!isset($pages[$pageKey]['sections'][$sectionKey])) {
                $pages[$pageKey]['sections'][$sectionKey] = [
                    'section_key' => $sectionKey,
                    'label' => trim((string) ($row['section_label'] ?? '')) ?: $this->gallerySectionLabel($sectionKey),
                    'slots' => [],
                ];
            }

            if (!in_array($slotKey, $pages[$pageKey]['sections'][$sectionKey]['slots'], true)) {
                $pages[$pageKey]['sections'][$sectionKey]['slots'][] = $slotKey;
            }
        }

        $result = [];
        foreach ($pages as $page) {
            $sections = [];
            foreach ($page['sections'] as $section) {
                $section['slots'] = array_values(array_unique($section['slots']));
                $sections[] = $section;
            }

            $page['sections'] = $sections;
            $result[] = $page;
        }

        return $result;
    }

    /** @param array<int, array<string, string>> $rows */
    private function appendStructuredSlotRows(array &$rows, string $table, string $pageKey, string $labelColumn, string $slugColumn): void
    {
        try {
            $records = db($table)
                ->where('is_active', 1)
                ->select(['*'])
                ->orderBy($labelColumn, 'ASC')
                ->get();
        } catch (\Throwable $error) {
            error_log('Media slot catalogue for ' . $table . ': ' . $error->getMessage());
            return;
        }

        if (!is_array($records)) {
            return;
        }

        foreach ($records as $record) {
            if (!is_array($record)) {
                continue;
            }

            $sectionKey = trim((string) ($record[$slugColumn] ?? ''));
            if ($sectionKey === '') {
                continue;
            }

            $structure = $record['structure'] ?? [];
            if (is_string($structure)) {
                $structure = json_decode($structure, true);
            }

            if (!is_array($structure) || $structure === []) {
                if ($pageKey !== 'project') {
                    continue;
                }

                $structure = project_page_default_payload($record)['structure'];
            }

            foreach (structured_page_image_slots($structure) as $slotKey) {
                $rows[] = [
                    'page_key' => $pageKey,
                    'page_label' => $this->galleryPageLabel($pageKey),
                    'section_key' => $sectionKey,
                    'section_label' => trim((string) ($record[$labelColumn] ?? '')) ?: $this->gallerySectionLabel($sectionKey),
                    'slot_key' => $slotKey,
                ];
            }
        }
    }

    private function galleryPageLabel(string $pageKey): string
    {
        $labels = [
            'home' => 'Startseite',
            'gallery' => 'Galerie',
            'private-events' => 'Feste & Feiern',
            'ueber-mich' => 'Über mich',
            'meine-geschichte' => 'Meine Geschichte',
            'booking' => 'Termin buchen',
            'prices' => 'Honorar & Ablauf',
            'begleitung' => 'Begleitung',
            'service' => 'Leistungen',
            'project' => 'Referenzen',
        ];

        if (isset($labels[$pageKey])) {
            return $labels[$pageKey];
        }

        return $this->labelFromKey($pageKey);
    }

    private function gallerySectionLabel(string $sectionKey): string
    {
        $labels = [
            'hero' => 'Hero',
            'about' => 'Restaurant',
            'content' => 'Galeriebilder',
            'intro' => 'Intro',
            'planning' => 'Planung Ihrer Feier',
            'celebrations' => 'Einblicke in Feste & Feiern',
        ];

        if (isset($labels[$sectionKey])) {
            return $labels[$sectionKey];
        }

        return $this->labelFromKey($sectionKey);
    }

    private function labelFromKey(string $value): string
    {
        $value = trim(str_replace(['-', '_'], ' ', $value));
        if ($value === '') {
            return 'Unbenannt';
        }

        if (function_exists('mb_convert_case')) {
            return mb_convert_case($value, MB_CASE_TITLE, 'UTF-8');
        }

        return ucwords($value);
    }

    private function formatBytesLabel(int $bytes): string
    {
        if ($bytes >= 1024 * 1024 * 1024) {
            return rtrim(rtrim(number_format($bytes / (1024 * 1024 * 1024), 2, '.', ''), '0'), '.') . ' GB';
        }
        if ($bytes >= 1024 * 1024) {
            return rtrim(rtrim(number_format($bytes / (1024 * 1024), 2, '.', ''), '0'), '.') . ' MB';
        }
        if ($bytes >= 1024) {
            return rtrim(rtrim(number_format($bytes / 1024, 2, '.', ''), '0'), '.') . ' KB';
        }

        return $bytes . ' B';
    }
}
