<?php

declare(strict_types=1);

namespace App\Services;

use DateTimeImmutable;
use DateTimeZone;
use Dompdf\Dompdf;
use Dompdf\Options;

final class FormTemplatePdfService
{
    /**
     * @param array<string, mixed> $template
     * @param array<string, mixed> $version
     * @return array{content: string, mime_type: string, file_name: string}
     */
    public function renderTemplateVersionPdf(array $template, array $version): array
    {
        $html = $this->renderHtml($template, $version);
        $pdfContent = $this->renderPdf($html);

        $templateKey = trim((string) ($template['template_key'] ?? 'template'));
        $safeKey = $this->slugify($templateKey !== '' ? $templateKey : 'template');
        $versionNo = max(1, (int) ($version['version_no'] ?? 1));

        return [
            'content' => $pdfContent,
            'mime_type' => 'application/pdf',
            'file_name' => sprintf('%s-v%d.pdf', $safeKey, $versionNo),
        ];
    }

    /** @param array<string, mixed> $template @param array<string, mixed> $version @param array<string, mixed> $values */
    public function renderFilledTemplateVersionPdf(array $template, array $version, array $values, string $clientName = ''): array
    {
        $html = $this->renderHtml($template, $version, $values, $clientName);
        $pdfContent = $this->renderPdf($html);
        $safeKey = $this->slugify((string) ($template['template_key'] ?? 'formular'));
        $versionNo = max(1, (int) ($version['version_no'] ?? 1));

        return [
            'content' => $pdfContent,
            'mime_type' => 'application/pdf',
            'file_name' => sprintf('%s-ausgefuellt-v%d.pdf', $safeKey, $versionNo),
        ];
    }

    private function renderPdf(string $html): string
    {
        $previousErrorReporting = error_reporting();
        error_reporting($previousErrorReporting & ~E_DEPRECATED & ~E_USER_DEPRECATED);

        $options = new Options();
        $options->set('isRemoteEnabled', false);
        $options->set('isHtml5ParserEnabled', true);
        $options->set('defaultFont', 'DejaVu Sans');

        try {
            $dompdf = new Dompdf($options);
            $dompdf->loadHtml($html, 'UTF-8');
            $dompdf->setPaper('A4', 'portrait');
            $dompdf->render();

            return $dompdf->output();
        } finally {
            error_reporting($previousErrorReporting);
        }
    }

    /**
     * @param array<string, mixed> $template
     * @param array<string, mixed> $version
     */
    private function renderHtml(array $template, array $version, array $values = [], string $clientName = ''): string
    {
        $title = trim((string) ($template['name'] ?? 'Formularvorlage'));

        $schema = $version['schema_json'] ?? [];
        if (!is_array($schema)) {
            $schema = [];
        }

        $letterhead = $this->extractLetterhead($schema);
        $schemaHtml = $this->renderSchema($this->schemaWithoutLetterhead($schema), $values);
        $watermark = $this->renderWatermark($letterhead);
        $alignment = in_array($letterhead['alignment'], ['left', 'center', 'right'], true) ? $letterhead['alignment'] : 'left';
        $contextLine = $this->resolveContextLine($letterhead['context_line'], $clientName);
        $letterheadContent = ''
            . (!empty($letterhead['show_practice_name']) && $letterhead['practice_name'] !== '' ? '<div style="font-size:18px;font-weight:700;">' . $this->esc($letterhead['practice_name']) . '</div>' : '')
            . (!empty($letterhead['show_form_title']) && $letterhead['form_title'] !== '' ? '<h1 style="margin:2px 0 4px;font-size:22px;">' . $this->esc($letterhead['form_title']) . '</h1>' : '')
            . (!empty($letterhead['show_subtitle']) && $letterhead['subtitle'] !== '' ? '<div style="color:#4b5563;">' . $this->esc($letterhead['subtitle']) . '</div>' : '')
            . (!empty($letterhead['show_context_line']) && $contextLine !== '' ? '<div style="margin-top:2px;color:#6b7280;">' . $this->esc($contextLine) . '</div>' : '');
        $header = !empty($letterhead['has_letterhead']) && $letterheadContent !== ''
            ? '<header style="position:relative;margin-bottom:18px;border-bottom:1px solid #d1d5db;padding-bottom:10px;text-align:' . $alignment . ';">' . $letterheadContent . '</header>'
            : '';

        return '<!DOCTYPE html>'
            . '<html lang="de"><head><meta charset="UTF-8"><title>' . $this->esc($title) . '</title></head>'
            . '<body style="font-family: DejaVu Sans, sans-serif; color:#1f2937; font-size:12px; line-height:1.45;">'
            . $watermark
            . '<main style="position:relative;z-index:1;">' . $header . $schemaHtml . '</main>'
            . '</body></html>';
    }

    /** @param array<int, mixed> $schema */
    private function extractLetterhead(array $schema): array
    {
        $default = [
            'has_letterhead' => false,
            'practice_name' => '',
            'form_title' => '',
            'subtitle' => '',
            'context_line' => 'Klient: {{name}} | Erstellt am: {{created_date}}',
            'alignment' => 'left',
            'show_practice_name' => true,
            'show_form_title' => true,
            'show_subtitle' => true,
            'show_context_line' => true,
            'watermark_enabled' => false,
            'watermark_url' => '',
            'watermark_opacity' => 0.12,
            'watermark_width' => 60,
        ];

        foreach ($schema as $item) {
            if (!is_array($item)) {
                continue;
            }

            if (strtolower(trim((string) ($item['type'] ?? ''))) !== 'letterhead') {
                continue;
            }

            return [
                'has_letterhead' => true,
                'practice_name' => trim((string) ($item['practice_name'] ?? $default['practice_name'])),
                'form_title' => trim((string) ($item['form_title'] ?? $item['label'] ?? '')),
                'subtitle' => trim((string) ($item['subtitle'] ?? '')),
                'context_line' => trim((string) ($item['context_line'] ?? $default['context_line'])),
                'alignment' => (string) ($item['alignment'] ?? $default['alignment']),
                'show_practice_name' => (bool) ($item['show_practice_name'] ?? true),
                'show_form_title' => (bool) ($item['show_form_title'] ?? true),
                'show_subtitle' => (bool) ($item['show_subtitle'] ?? true),
                'show_context_line' => (bool) ($item['show_context_line'] ?? true),
                'watermark_enabled' => (bool) ($item['watermark_enabled'] ?? false),
                'watermark_url' => (string) ($item['watermark_url'] ?? ''),
                'watermark_opacity' => (float) ($item['watermark_opacity'] ?? $default['watermark_opacity']),
                'watermark_width' => (float) ($item['watermark_width'] ?? $default['watermark_width']),
            ];
        }

        return $default;
    }

    /** @param array<int, mixed> $schema */
    private function schemaWithoutLetterhead(array $schema): array
    {
        return array_values(array_filter($schema, static function ($item): bool {
            if (!is_array($item)) {
                return true;
            }

            return strtolower(trim((string) ($item['type'] ?? ''))) !== 'letterhead';
        }));
    }

    /** @param array<int, mixed> $schema */
    private function renderSchema(array $schema, array $values = []): string
    {
        if ($schema === []) {
            return '<p>Keine Felder definiert.</p>';
        }

        $html = '';
        foreach ($schema as $item) {
            if (!is_array($item)) {
                continue;
            }

            $html .= $this->renderSchemaItem($item, 0, $values);
        }

        return $html !== '' ? $html : '<p>Keine darstellbaren Felder gefunden.</p>';
    }

    /** @param array<string, mixed> $item */
    private function renderSchemaItem(array $item, int $depth, array $values = []): string
    {
        $type = strtolower(trim((string) ($item['type'] ?? 'text')));
        $label = trim((string) ($item['label'] ?? 'Unbenannt'));
        $indent = max(0, $depth) * 18;

        if ($type === 'section') {
            $sectionLabel = trim((string) ($item['label'] ?? ''));
            $children = $item['items'] ?? [];
            if (!is_array($children)) {
                $children = [];
            }

            $childrenHtml = '';
            foreach ($children as $child) {
                if (!is_array($child)) {
                    continue;
                }
                $childrenHtml .= $this->renderSchemaItem($child, $depth + 1, $values);
            }

            return '<section style="margin:10px 0; margin-left:' . $indent . 'px;">'
                . ($sectionLabel !== '' ? '<h3 style="margin:0 0 6px; font-size:13px;">' . $this->esc($sectionLabel) . '</h3>' : '')
                . ($childrenHtml !== '' ? $childrenHtml : '<div style="color:#6b7280;">Keine Felder in dieser Sektion.</div>')
                . '</section>';
        }

        return $this->renderField($item, $depth, $values);
    }

    /** @param array<string, mixed> $field */
    private function renderField(array $field, int $depth, array $values = []): string
    {
        $label = trim((string) ($field['label'] ?? 'Feld'));
        $type = strtolower(trim((string) ($field['type'] ?? 'text')));
        $required = (bool) ($field['required'] ?? false);
        $helpText = trim((string) ($field['help_text'] ?? ''));
        $placeholder = trim((string) ($field['placeholder'] ?? ''));
        $fieldKey = trim((string) ($field['field_key'] ?? ''));
        $value = $fieldKey !== '' ? ($values[$fieldKey] ?? null) : null;
        $indent = max(0, $depth) * 18;
        $requiredMark = $required ? ' <span style="color:#b91c1c;">*</span>' : '';

        if ($type === 'static_text') {
            $fontSize = max(8, min(120, (int) ($field['font_size'] ?? 14)));
            $alignment = in_array($field['alignment'] ?? 'left', ['left', 'center', 'right'], true) ? $field['alignment'] : 'left';
            $style = 'font-size:' . $fontSize . 'px;'
                . 'text-align:' . $alignment . ';'
                . (!empty($field['bold']) ? 'font-weight:700;' : '')
                . (!empty($field['italic']) ? 'font-style:italic;' : '')
                . (!empty($field['underline']) ? 'text-decoration:underline;' : '');
            return '<div style="margin:8px 0 12px ' . $indent . 'px;' . $style . '">' . nl2br($this->esc((string) ($field['content'] ?? $label))) . '</div>';
        }

        if ($type === 'article_list' || $type === 'menu_list') {
            return $this->renderCatalogBlock($field, $indent);
        }

        $fieldLine = '<div style="margin:6px 0 4px; margin-left:' . $indent . 'px;">'
            . '<strong>' . $this->esc($label) . $requiredMark . '</strong>'
            . '</div>';

        if (in_array($type, ['checkbox', 'checkbox_single', 'checkbox_multiple', 'radio', 'select'], true)) {
            $options = $field['options'] ?? [];
            if (!is_array($options)) {
                $options = [];
            }
            $selected = is_array($value) ? array_map('strval', $value) : ($value === null ? [] : [(string) $value]);

            $optionsHtml = '';
            foreach ($options as $option) {
                $labelText = trim((string) $option);
                if ($labelText === '') {
                    continue;
                }
                $mark = in_array($labelText, $selected, true) ? '☒' : '☐';
                $optionsHtml .= '<li style="margin:2px 0;">' . $mark . ' ' . $this->esc($labelText) . '</li>';
            }

            if ($optionsHtml !== '') {
                $fieldLine .= '<ul style="margin:0 0 6px ' . ($indent + 16) . 'px; padding:0; list-style:none;">' . $optionsHtml . '</ul>';
            }
        } else {
            if ($type === 'date' && (is_int($value) || is_float($value))) {
                $value = (new DateTimeImmutable('@' . (int) $value))->setTimezone(new DateTimeZone('Europe/Berlin'))->format('d.m.Y');
            }
            $hasValue = $value !== null && $value !== '';
            $hint = $hasValue ? (is_array($value) ? implode(', ', array_map('strval', $value)) : (string) $value) : ($placeholder !== '' ? $placeholder : '................................................');
            $fieldLine .= '<div style="margin:0 0 8px ' . ($indent + 16) . 'px; padding:4px 0; border-bottom:1px solid #d1d5db; color:#6b7280;">'
                . $this->esc($hint)
                . '</div>';
        }

        if ($helpText !== '') {
            $fieldLine .= '<div style="margin:0 0 10px ' . ($indent + 16) . 'px; color:#6b7280; font-size:11px;">'
                . $this->esc($helpText)
                . '</div>';
        }

        return $fieldLine;
    }

    /** @param array<string, mixed> $letterhead */
    private function renderWatermark(array $letterhead): string
    {
        if (empty($letterhead['watermark_enabled'])) return '';
        $url = (string) ($letterhead['watermark_url'] ?? '');
        if (!preg_match('#^/storage/media/[A-Za-z0-9._/-]+$#', $url) || str_contains($url, '..')) return '';

        $storageRoot = realpath(base_path('storage/media'));
        $filePath = realpath(base_path(ltrim($url, '/')));
        if ($storageRoot === false || $filePath === false || !str_starts_with($filePath, $storageRoot . DIRECTORY_SEPARATOR) || !is_file($filePath)) return '';

        $imageInfo = @getimagesize($filePath);
        $mimeType = is_array($imageInfo) ? (string) ($imageInfo['mime'] ?? '') : '';
        if (!in_array($mimeType, ['image/png', 'image/jpeg'], true)) return '';
        $image = base64_encode((string) file_get_contents($filePath));
        $opacity = max(0.02, min(0.35, (float) ($letterhead['watermark_opacity'] ?? 0.12)));
        $width = max(20, min(100, (float) ($letterhead['watermark_width'] ?? 60)));

        return '<img src="data:' . $mimeType . ';base64,' . $image . '" style="position:fixed;top:22%;left:' . ((100 - $width) / 2) . '%;width:' . $width . '%;opacity:' . $opacity . ';z-index:0;" alt="">';
    }

    /** @param array<string, mixed> $field */
    private function renderCatalogBlock(array $field, int $indent): string
    {
        $items = is_array($field['selected_items'] ?? null) ? $field['selected_items'] : [];
        $heading = $this->esc((string) ($field['label'] ?? (($field['type'] ?? '') === 'article_list' ? 'Artikel' : 'Menü')));

        if (($field['type'] ?? '') === 'menu_list') {
            $menusHtml = '';
            foreach ($items as $menu) {
                if (!is_array($menu)) continue;
                $articles = $this->sortMenuArticles(
                    is_array($menu['articles'] ?? null) ? $menu['articles'] : [],
                    (string) ($field['menu_sort_order'] ?? 'menu')
                );
                $rows = '';
                foreach ($articles as $index => $article) {
                    $name = $this->esc((string) ($article['name'] ?? ''));
                    $description = trim((string) ($article['description'] ?? ''));
                    $price = isset($article['base_price']) ? number_format((float) $article['base_price'], 2, ',', '.') . ' EUR' : '';
                    $rows .= '<tr>'
                        . '<td rowspan="2" style="width:7%;padding:10px 8px 12px 0;vertical-align:top;font-size:22px;font-weight:700;">' . ($index + 1) . '.</td>'
                        . '<td style="width:68%;padding:9px 10px 2px;vertical-align:top;font-size:24px;line-height:1.25;"><strong>' . $name . '</strong></td>'
                        . '<td rowspan="2" style="width:25%;padding:9px 0 12px 10px;text-align:right;vertical-align:top;white-space:nowrap;font-size:22px;font-weight:700;">' . $this->esc($price) . '</td>'
                        . '</tr><tr><td style="padding:2px 10px 13px;vertical-align:top;color:#6b7280;font-size:17px;line-height:1.4;">' . $this->esc($description) . '</td></tr>';
                }
                $menuName = $this->esc((string) ($menu['name'] ?? 'Menü'));
                $menuDescription = trim((string) ($menu['description'] ?? ''));
                $menusHtml .= '<section style="margin:8px 0 12px;">'
                    . (($field['show_menu_title'] ?? true) ? '<h4 style="margin:0 0 4px;font-size:12px;">' . $menuName . '</h4>' : '')
                    . ($menuDescription !== '' ? '<p style="margin:0 0 5px;color:#6b7280;font-size:10px;">' . $this->esc($menuDescription) . '</p>' : '')
                    . '<table style="width:100%;border-collapse:collapse;table-layout:fixed;">' . $rows . '</table></section>';
            }
            return '<section style="margin:10px 0 14px ' . $indent . 'px;"><h3 style="margin:0 0 6px;font-size:13px;">' . $heading . '</h3>'
                . ($menusHtml !== '' ? $menusHtml : '<p>Keine Menüs ausgewählt.</p>') . '</section>';
        }

        $rows = '';
        foreach ($items as $item) {
            if (!is_array($item)) continue;
            $name = $this->esc((string) ($item['name'] ?? ''));
            if (($field['type'] ?? '') === 'article_list') {
                $plu = isset($item['plu']) ? 'PLU ' . $this->esc((string) $item['plu']) : '';
                $price = isset($item['base_price']) ? number_format((float) $item['base_price'], 2, ',', '.') . ' EUR' : '';
                $detail = implode(' | ', array_filter([$plu, $price]));
            }
            $rows .= '<li style="margin:3px 0;"><strong>' . $name . '</strong>' . ($detail !== '' ? ' <span style="color:#6b7280;">' . $this->esc($detail) . '</span>' : '') . '</li>';
        }
        return '<section style="margin:10px 0 14px ' . $indent . 'px;"><h3 style="font-size:13px;">' . $heading . '</h3><ul style="margin:0;padding-left:18px;">' . $rows . '</ul></section>';
    }

    /** @param array<int, array<string, mixed>> $articles @return array<int, array<string, mixed>> */
    private function sortMenuArticles(array $articles, string $order): array
    {
        usort($articles, static function (array $left, array $right) use ($order): int {
            $byName = strnatcasecmp((string) ($left['name'] ?? ''), (string) ($right['name'] ?? ''));
            if ($order === 'alphabetical') return $byName;
            if ($order === 'plu') return ((int) ($left['plu'] ?? 0) <=> (int) ($right['plu'] ?? 0)) ?: $byName;
            if ($order === 'price') return ((float) ($left['base_price'] ?? 0) <=> (float) ($right['base_price'] ?? 0)) ?: $byName;
            return ((int) ($left['sort_order'] ?? 0) <=> (int) ($right['sort_order'] ?? 0)) ?: $byName;
        });
        return $articles;
    }

    private function resolveContextLine(string $template, string $clientName = ''): string
    {
        $date = (new DateTimeImmutable('now', new DateTimeZone('Europe/Berlin')))->format('d.m.Y');
        return str_replace(['{{name}}', '{{created_date}}'], [$clientName !== '' ? $clientName : '[Name]', $date], $template);
    }

    private function esc(string $value): string
    {
        return htmlspecialchars($value, ENT_QUOTES, 'UTF-8');
    }

    private function slugify(string $value): string
    {
        $value = strtolower(trim($value));
        $value = preg_replace('/[^a-z0-9]+/', '-', $value) ?? 'template';
        $value = trim($value, '-');

        return $value !== '' ? $value : 'template';
    }
}
