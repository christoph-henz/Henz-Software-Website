<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database\Database;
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
    public function renderFilledTemplateVersionPdf(
        array $template,
        array $version,
        array $values,
        string $clientName = '',
        string $clientAddress = '',
        int $contractNumber = 0,
        string $clientCompanyName = ''
    ): array
    {
        $html = $this->renderHtml(
            $template,
            $version,
            $values,
            $clientName,
            $clientAddress,
            $contractNumber,
            $clientCompanyName
        );
        $pdfContent = $this->renderPdf($html);
        $safeKey = $this->slugify((string) ($template['template_key'] ?? 'formular'));
        $versionNo = max(1, (int) ($version['version_no'] ?? 1));

        return [
            'content' => $pdfContent,
            'mime_type' => 'application/pdf',
            'file_name' => sprintf('%s-ausgefuellt-v%d.pdf', $safeKey, $versionNo),
        ];
    }

    /** @param array<string, mixed> $version @param array<string, mixed> $values */
    public function renderFilledTemplateVersionText(array $version, array $values): string
    {
        $schema = $version['schema_json'] ?? [];
        if (!is_array($schema)) {
            return '';
        }

        $lines = [];
        foreach ($this->schemaWithoutLetterhead($schema) as $item) {
            if (is_array($item)) {
                $this->appendSchemaText($lines, $item, $values);
            }
        }

        return trim(implode("\n", $lines));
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
    private function renderHtml(
        array $template,
        array $version,
        array $values = [],
        string $clientName = '',
        string $clientAddress = '',
        int $contractNumber = 0,
        string $clientCompanyName = ''
    ): string
    {
        $title = trim((string) ($template['name'] ?? 'Formularvorlage'));

        $schema = $version['schema_json'] ?? [];
        if (!is_array($schema)) {
            $schema = [];
        }

        $letterhead = $this->extractLetterhead($schema);
        $schemaHtml = $this->renderSchema($this->schemaWithoutLetterhead($schema), $values);
        $documentEnding = $this->renderSignatureSection($letterhead);
        $watermark = $this->renderWatermark($letterhead);
        $pageFooterEnabled = !empty($letterhead['page_numbers_enabled']);
        $pageFooterCss = $pageFooterEnabled
            ? '.document-page-footer { position:fixed; left:0; right:0; bottom:-16mm; text-align:right; color:#6b7280; font-size:9px; }'
                . '.page-current:after { content:counter(page); }'
                . '.page-total:after { content:counter(pages); }'
            : '';
        $pageFooter = $pageFooterEnabled
            ? '<div class="document-page-footer"><span class="page-current"></span> / <span class="page-total"></span></div>'
            : '';
        $alignment = in_array($letterhead['alignment'], ['left', 'center', 'right'], true) ? $letterhead['alignment'] : 'left';
        $contextLine = $this->resolveContextLine($letterhead['context_line'], $clientName);
        $letterheadContent = ''
            . (!empty($letterhead['show_practice_name']) && $letterhead['practice_name'] !== '' ? '<div style="font-size:18px;font-weight:700;">' . $this->esc($letterhead['practice_name']) . '</div>' : '')
            . (!empty($letterhead['show_form_title']) && $letterhead['form_title'] !== '' ? '<h1 style="margin:2px 0 4px;font-size:22px;">' . $this->esc($letterhead['form_title']) . '</h1>' : '')
            . (!empty($letterhead['show_subtitle']) && $letterhead['subtitle'] !== '' ? '<div style="color:#4b5563;">' . $this->esc($letterhead['subtitle']) . '</div>' : '')
            . (!empty($letterhead['show_context_line']) && $contextLine !== '' ? '<div style="margin-top:2px;color:#6b7280;">' . $this->esc($contextLine) . '</div>' : '');
        if (!empty($letterhead['contract_header_enabled'])) {
            $header = $this->renderContractHeader(
                $letterhead,
                $values,
                $clientName,
                $clientAddress,
                $contractNumber,
                $clientCompanyName
            );
        } else {
            $header = !empty($letterhead['has_letterhead']) && $letterheadContent !== ''
                ? '<header style="position:relative;margin-bottom:18px;border-bottom:1px solid #d1d5db;padding-bottom:10px;text-align:' . $alignment . ';">' . $letterheadContent . '</header>'
                : '';
        }

        return '<!DOCTYPE html>'
            . '<html lang="de"><head><meta charset="UTF-8"><title>' . $this->esc($title) . '</title>'
            . '<style>'
            . '@page { size:A4 portrait; margin:20mm 16mm 24mm 16mm; }'
            . 'body { margin:0; }'
            . $pageFooterCss
            . '</style></head>'
            . '<body style="font-family: DejaVu Sans, sans-serif; color:#1f2937; font-size:12px; line-height:1.45;">'
            . $watermark
            . $pageFooter
            . '<main style="position:relative;z-index:1;">' . $header . $schemaHtml . $documentEnding . '</main>'
            . '</body></html>';
    }

    /** @param array<string, mixed> $letterhead @param array<string, mixed> $values */
    private function renderContractHeader(
        array $letterhead,
        array $values,
        string $clientName,
        string $clientAddress,
        int $contractNumber,
        string $clientCompanyName = ''
    ): string
    {
        $providerName = trim((string) ($letterhead['contract_provider_name'] ?? 'Henz Software Solutions'));
        $providerOwner = trim((string) ($letterhead['contract_provider_owner'] ?? 'Inhaber Christoph Henz'));
        $providerAddress = trim((string) ($letterhead['contract_provider_address'] ?? ''));
        $providerRole = trim((string) ($letterhead['contract_provider_role'] ?? 'Auftragnehmer'));
        $clientRole = trim((string) ($letterhead['contract_client_role'] ?? 'Auftraggeber'));
        if ($providerRole === 'Auftraggeber' && $clientRole === 'Auftragnehmer') {
            [$providerRole, $clientRole] = [$clientRole, $providerRole];
        }
        $recipientCompany = $this->resolveContractHeaderValueByKeys(
            $values,
            [(string) ($letterhead['contract_client_name_field'] ?? ''), 'Companyname', 'company_name', 'company']
        );
        if ($recipientCompany === '') {
            $recipientCompany = trim($clientCompanyName);
        }
        $recipientOwner = $this->resolveContractHeaderValueByKeys(
            $values,
            [(string) ($letterhead['contract_client_owner_field'] ?? ''), 'name', 'owner', 'inhaber']
        );
        if ($recipientOwner === '') {
            $recipientOwner = trim($clientName);
        }
        $recipientAddress = $this->resolveContractHeaderValueByKeys(
            $values,
            [(string) ($letterhead['contract_client_address_field'] ?? ''), 'address', 'adresse']
        );
        if ($recipientAddress === '') {
            $recipientAddress = trim($clientAddress);
        }
        $recipientAddress = $this->formatContractHeaderAddress($recipientAddress);
        $title = trim((string) ($letterhead['form_title'] ?? 'Vertrag'));

        $party = static function (string $name, string $owner, string $address, string $role, string $roleAlignment): string {
            $lines = '<div style="font-weight:700;">' . htmlspecialchars($name !== '' ? $name : $role, ENT_QUOTES, 'UTF-8') . '</div>';
            if ($owner !== '') {
                $lines .= '<div>' . htmlspecialchars($owner, ENT_QUOTES, 'UTF-8') . ', Sitz in</div>';
            } else {
                $lines .= '<div>Sitz in</div>';
            }
            $lines .= '<div>' . nl2br(htmlspecialchars($address !== '' ? $address : '-', ENT_QUOTES, 'UTF-8')) . '</div>';
            $lines .= '<div style="margin-top:8px;text-align:' . ($roleAlignment === 'right' ? 'right' : 'left') . ';font-weight:700;">– nachfolgend „' . htmlspecialchars($role, ENT_QUOTES, 'UTF-8') . '“ –</div>';
            return $lines;
        };

        $recipientParty = '<div>';
        if ($recipientCompany !== '') {
            $recipientParty .= '<div style="font-weight:700;">' . $this->esc($recipientCompany) . '</div>';
        }
        if ($recipientOwner !== '') {
            $recipientParty .= '<div>Inhaber ' . $this->esc($recipientOwner) . '</div>';
        }
        $recipientParty .= '<div>' . nl2br($this->esc($recipientAddress !== '' ? $recipientAddress : '-')) . '</div>';
        $recipientParty .= '<div style="margin-top:8px;text-align:right;font-weight:700;">– nachfolgend „'
            . $this->esc($clientRole)
            . '“ –</div></div>';

        return '<header style="position:relative;margin-bottom:28px;">'
            . ($title !== '' ? '<div style="text-align:center;font-size:28px;font-weight:700;margin:8px 0 12px;">' . $this->esc($title) . '</div>' : '')
            . ($contractNumber > 0 ? '<div style="text-align:center;margin:-4px 0 14px;color:#374151;">Vertragsnummer: ' . $contractNumber . '</div>' : '')
            . '<div style="text-align:center;margin-bottom:14px;">zwischen</div>'
            . '<div style="margin-bottom:18px;text-align:left;">' . $party($providerName, $providerOwner, $providerAddress, $providerRole, 'left') . '</div>'
            . '<div style="text-align:center;margin:-4px 0 14px;">und</div>'
            . '<div style="margin-left:48%;margin-bottom:18px;text-align:right;">' . $recipientParty . '</div>'
            . '<div style="text-align:center;margin-top:8px;">wird folgender Vertrag geschlossen:</div>'
            . '</header>';
    }

    /** @param array<string, mixed> $letterhead */
    private function renderSignatureSection(array $letterhead): string
    {
        if (empty($letterhead['signature_enabled'])) {
            return '';
        }

        $leftLabel = trim((string) ($letterhead['signature_left_label'] ?? 'Auftraggeber')) ?: 'Auftraggeber';
        $rightLabel = trim((string) ($letterhead['signature_right_label'] ?? 'Auftragnehmer')) ?: 'Auftragnehmer';
        $showPlaceDate = !empty($letterhead['signature_show_place_date']);
        $placeDate = $showPlaceDate ? '<div style="margin-top:2mm;text-align:left;color:#6b7280;font-size:10px;">Ort, Datum</div>' : '';

        return '<section style="margin-top:18mm;page-break-inside:avoid;">'
            . '<table style="width:100%;border-collapse:collapse;table-layout:fixed;"><tr>'
            . '<td style="width:44%;padding:0;vertical-align:top;"><div style="height:20mm;border-bottom:1px solid #6b7280;"></div>' . $placeDate . '<div style="margin-top:2mm;font-weight:700;">' . $this->esc($leftLabel) . '</div></td>'
            . '<td style="width:12%;padding:0;"></td>'
            . '<td style="width:44%;padding:0;vertical-align:top;"><div style="height:20mm;border-bottom:1px solid #6b7280;"></div>' . $placeDate . '<div style="margin-top:2mm;font-weight:700;">' . $this->esc($rightLabel) . '</div></td>'
            . '</tr></table></section>';
    }

    /** @param array<string, mixed> $values @param array<int, string> $fieldKeys */
    private function resolveContractHeaderValueByKeys(array $values, array $fieldKeys): string
    {
        $normalizedValues = [];
        foreach ($values as $key => $value) {
            $normalizedValues[mb_strtolower(trim((string) $key))] = $value;
        }

        foreach ($fieldKeys as $fieldKey) {
            $key = mb_strtolower(trim($fieldKey));
            if ($key === '' || !array_key_exists($key, $normalizedValues)) {
                continue;
            }

            $value = $normalizedValues[$key];
            if (!is_array($value) && trim((string) $value) !== '') {
                return trim((string) $value);
            }
        }

        return '';
    }

    private function formatContractHeaderAddress(string $address): string
    {
        $address = trim(str_replace(["\r\n", "\r"], "\n", $address));
        if ($address === '') {
            return '';
        }

        if (preg_match(
            '/^\s*(?<street>.+?\s+\d+[a-zA-Z]?(?:\s*[-\/]\s*\d+[a-zA-Z]?)?)\s*,?\s*(?:\R\s*)?(?<zip>\d{4,5})\s+(?<city>.+?)\s*$/us',
            $address,
            $matches
        ) === 1) {
            return trim($matches['street']) . "\n" . trim($matches['zip']) . ' ' . trim($matches['city']);
        }

        return $address;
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
            'contract_header_enabled' => false,
            'contract_provider_name' => 'Henz Software Solutions',
            'contract_provider_owner' => 'Inhaber Christoph Henz',
            'contract_provider_address' => "Güterberg 30a\n63739 Aschaffenburg",
            'contract_provider_role' => 'Auftragnehmer',
            'contract_client_name_field' => 'contractor_name',
            'contract_client_owner_field' => 'contractor_owner',
            'contract_client_address_field' => 'contractor_address',
            'contract_client_role' => 'Auftraggeber',
            'signature_enabled' => false,
            'signature_left_label' => 'Auftraggeber',
            'signature_right_label' => 'Auftragnehmer',
            'signature_show_place_date' => true,
            'page_numbers_enabled' => false,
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
                'contract_header_enabled' => (bool) ($item['contract_header_enabled'] ?? false),
                'contract_provider_name' => trim((string) ($item['contract_provider_name'] ?? $default['contract_provider_name'])),
                'contract_provider_owner' => trim((string) ($item['contract_provider_owner'] ?? $default['contract_provider_owner'])),
                'contract_provider_address' => trim((string) ($item['contract_provider_address'] ?? $default['contract_provider_address'])),
                'contract_provider_role' => trim((string) ($item['contract_provider_role'] ?? $default['contract_provider_role'])),
                'contract_client_name_field' => trim((string) ($item['contract_client_name_field'] ?? $default['contract_client_name_field'])),
                'contract_client_owner_field' => trim((string) ($item['contract_client_owner_field'] ?? $default['contract_client_owner_field'])),
                'contract_client_address_field' => trim((string) ($item['contract_client_address_field'] ?? $default['contract_client_address_field'])),
                'contract_client_role' => trim((string) ($item['contract_client_role'] ?? $default['contract_client_role'])),
                'signature_enabled' => (bool) ($item['signature_enabled'] ?? false),
                'signature_left_label' => trim((string) ($item['signature_left_label'] ?? $default['signature_left_label'])),
                'signature_right_label' => trim((string) ($item['signature_right_label'] ?? $default['signature_right_label'])),
                'signature_show_place_date' => (bool) ($item['signature_show_place_date'] ?? true),
                'page_numbers_enabled' => (bool) ($item['page_numbers_enabled'] ?? false),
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
    private function renderSchemaItem(array $item, int $depth, array $values = [], bool $showLabels = true, bool $forceInline = false): string
    {
        if (!$this->schemaItemIsVisible($item, $values)) {
            return '';
        }

        $type = strtolower(trim((string) ($item['type'] ?? 'text')));
        $label = trim((string) ($item['label'] ?? 'Unbenannt'));
        $indent = max(0, $depth) * 18;

        if ($type === 'page_break') {
            return '<div style="page-break-before:always;height:0;margin:0;padding:0;"></div>';
        }

        if ($type === 'payment_data') {
            return $this->renderPaymentData();
        }

        if (in_array($type, ['section', 'group'], true)) {
            $sectionLabel = trim((string) ($item['label'] ?? ''));
            $children = is_array($item['items'] ?? null) ? $item['items'] : [];
            $childrenHtml = '';
            $inlineBuffer = '';
            $hasInlineFields = false;
            foreach ($children as $child) {
                if (is_array($child) && (string) ($child['flow'] ?? 'block') === 'inline') {
                    $hasInlineFields = true;
                    break;
                }
            }
            foreach ($children as $child) {
                if (!is_array($child) || !$this->schemaItemIsVisible($child, $values)) {
                    continue;
                }

                $childType = strtolower(trim((string) ($child['type'] ?? '')));
                $forceChildInline = $hasInlineFields && $childType === 'static_text';
                $isInline = (string) ($child['flow'] ?? 'block') === 'inline' || $forceChildInline;
                $childHtml = $this->renderSchemaItem($child, $depth + 1, $values, $showLabels, $forceChildInline);
                if ($isInline && !in_array($childType, ['page_break', 'section', 'group', 'repeater'], true)) {
                    $inlineBuffer .= $childHtml;
                    continue;
                }

                if ($inlineBuffer !== '') {
                    $childrenHtml .= '<div style="margin:0 0 8px;line-height:1.5;">' . $inlineBuffer . '</div>';
                    $inlineBuffer = '';
                }
                $childrenHtml .= $childHtml;
            }
            if ($inlineBuffer !== '') {
                $childrenHtml .= '<div style="margin:0 0 8px;line-height:1.5;">' . $inlineBuffer . '</div>';
            }

            return '<section style="margin:10px 0; margin-left:' . $indent . 'px;">'
                . ($sectionLabel !== '' ? '<h3 style="margin:0 0 6px; font-size:13px;">' . $this->esc($sectionLabel) . '</h3>' : '')
                . ($childrenHtml !== '' ? $childrenHtml : '<div style="color:#6b7280;">Keine Felder in dieser Sektion.</div>')
                . '</section>';
        }

        if ($type === 'repeater') {
            return $this->renderRepeater($item, $depth, $values);
        }

        return $this->renderField($item, $depth, $values, $showLabels, $forceInline);
    }

    private function renderPaymentData(): string
    {
        $settings = $this->loadPaymentSettings();
        $name = trim((string) ($settings['bank_data_name'] ?? ''));
        $iban = trim((string) ($settings['bank_data_iban'] ?? ''));
        $bic = trim((string) ($settings['bank_data_bic'] ?? ''));

        return '<section style="margin:12px 0;text-align:center;page-break-inside:avoid;line-height:1.6;">'
            . '<div style="font-weight:700;">Zahlungsdaten:</div>'
            . ($name !== '' ? '<div>' . $this->esc($name) . '</div>' : '')
            . ($iban !== '' ? '<div>IBAN: ' . $this->esc($iban) . '</div>' : '')
            . ($bic !== '' ? '<div>BIC: ' . $this->esc($bic) . '</div>' : '')
            . '</section>';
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

    /** @param array<string, mixed> $field */
    private function renderField(array $field, int $depth, array $values = [], bool $showLabels = true, bool $forceInline = false): string
    {
        $label = trim((string) ($field['label'] ?? 'Feld'));
        $type = strtolower(trim((string) ($field['type'] ?? 'text')));
        $required = (bool) ($field['required'] ?? false);
        $helpText = trim((string) ($field['help_text'] ?? ''));
        $placeholder = trim((string) ($field['placeholder'] ?? ''));
        $fieldKey = trim((string) ($field['field_key'] ?? ''));
        $value = $fieldKey !== '' ? ($values[$fieldKey] ?? null) : null;
        if (($value === null || $value === '') && in_array($type, ['text', 'textarea', 'number'], true)
            && array_key_exists('default_value', $field) && $field['default_value'] !== '') {
            $value = $field['default_value'];
        }
        $indent = max(0, $depth) * 18;
        $requiredMark = $required ? ' <span style="color:#b91c1c;">*</span>' : '';
        $flow = $forceInline || (string) ($field['flow'] ?? 'block') === 'inline' ? 'inline' : 'block';
        $inlineWidth = max(5, min(100, (int) ($field['inline_width'] ?? 25)));
        $alignmentValue = (string) ($field['alignment'] ?? 'left');
        $alignment = in_array($alignmentValue, ['left', 'center', 'right'], true) ? $alignmentValue : 'left';
        $showFieldLabel = $showLabels && empty($field['hide_label']) && $label !== '';
        $valueBold = in_array($type, ['text', 'textarea', 'number', 'date'], true)
            ? (bool) ($field['bold'] ?? true)
            : false;
        $valueUnderline = in_array($type, ['text', 'textarea', 'number', 'date'], true) && !empty($field['underline']);
        $valueStyle = ($valueBold ? 'font-weight:700;' : '') . ($valueUnderline ? 'text-decoration:underline;' : '');

        if ($type === 'static_text') {
            $fontSize = max(8, min(120, (int) ($field['font_size'] ?? 14)));
            $alignmentValue = (string) ($field['alignment'] ?? 'left');
            $alignment = in_array($alignmentValue, ['left', 'center', 'right'], true) ? $alignmentValue : 'left';
            $style = 'font-size:' . $fontSize . 'px;'
                . 'text-align:' . $alignment . ';'
                . (!empty($field['bold']) ? 'font-weight:700;' : '')
                . (!empty($field['italic']) ? 'font-style:italic;' : '')
                . (!empty($field['underline']) ? 'text-decoration:underline;' : '');
            $content = $this->interpolatePlaceholders((string) ($field['content'] ?? $label), $values);
            if ($flow === 'inline') {
                $displayStyle = $forceInline ? 'display:inline;width:auto;' : 'display:inline-block;width:' . $inlineWidth . '%;';
                return '<span style="' . $displayStyle . 'vertical-align:baseline;' . $style . '">' . nl2br($this->esc($content)) . '</span>';
            }
            return '<div style="margin:8px 0 12px;' . $style . '">' . nl2br($this->esc($content)) . '</div>';
        }

        if ($type === 'article_list' || $type === 'menu_list') {
            return $this->renderCatalogBlock($field, $indent);
        }

        $fieldLine = $showFieldLabel
            ? '<div style="margin:6px 0 4px;">'
                . '<strong>' . $this->esc($label) . $requiredMark . '</strong>'
                . '</div>'
            : '';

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
            if ($type === 'number' && is_numeric(str_replace(',', '.', (string) $value))) {
                $value = (string) str_replace('.', ',', str_replace(',', '.', (string) $value));
            }
            $hint = $hasValue ? (is_array($value) ? implode(', ', array_map('strval', $value)) : (string) $value) : ($placeholder !== '' ? $placeholder : '................................................');
            $placeholderLine = $hasValue ? '' : 'border-bottom:1px solid #6b7280;';
            if ($flow === 'inline') {
                $inlineLabel = $showFieldLabel ? '<strong style="margin-right:4px;">' . $this->esc($label) . $requiredMark . '</strong>' : '';
                return '<span style="display:inline;margin:0;text-align:' . $alignment . ';white-space:normal;font-size:inherit;line-height:inherit;">'
                    . $inlineLabel
                    . '<span style="display:inline;min-width:0;margin:0;padding:0;line-height:inherit;vertical-align:baseline;' . $placeholderLine . 'color:inherit;font-size:inherit;' . $valueStyle . '">' . $this->esc($hint) . '</span>'
                    . '</span>';
            }
            $fieldLine .= '<div style="margin:0 0 8px; padding:4px 0;' . $placeholderLine . 'color:inherit;' . $valueStyle . '">'
                . $this->esc($hint)
                . '</div>';
        }

        if ($helpText !== '') {
            $fieldLine .= '<div style="margin:0 0 10px ' . ($indent + 16) . 'px; color:#6b7280; font-size:11px;">'
                . $this->esc($helpText)
                . '</div>';
        }

        if ($flow === 'inline') {
            return '<span style="display:inline;margin:0;text-align:' . $alignment . ';font-size:inherit;line-height:inherit;">'
                . $fieldLine
                . '</span>';
        }

        return $fieldLine;
    }

    /** @param array<string, mixed> $field @param array<string, mixed> $values */
    private function renderRepeater(array $field, int $depth, array $values): string
    {
        $key = trim((string) ($field['field_key'] ?? ''));
        $rows = $key !== '' && is_array($values[$key] ?? null) ? $values[$key] : [];
        $children = is_array($field['items'] ?? null) ? $field['items'] : [];
        $label = trim((string) ($field['label'] ?? 'Liste'));
        $itemLabel = trim((string) ($field['item_label'] ?? 'Eintrag'));
        $bulletList = (string) ($field['list_style'] ?? 'cards') === 'bullets';
        $hideItemLabels = !empty($field['hide_item_labels']);
        $html = '<section style="margin:10px 0 14px; margin-left:' . (max(0, $depth) * 18) . 'px;">'
            . ($label !== '' ? '<h3 style="margin:0 0 6px; font-size:13px;">' . $this->esc($label) . '</h3>' : '')
            . ($bulletList ? '<ul style="margin:0;padding-left:22px;">' : '');

        foreach ($rows as $index => $row) {
            if (!is_array($row)) {
                continue;
            }
            $rowHtml = '';
            foreach ($children as $child) {
                if (!is_array($child)) {
                    continue;
                }
                $renderChild = $child;
                if (!array_key_exists('bold', $renderChild)) {
                    $renderChild['bold'] = (bool) ($field['bold'] ?? true);
                }
                if (!array_key_exists('underline', $renderChild)) {
                    $renderChild['underline'] = (bool) ($field['underline'] ?? false);
                }
                $rowHtml .= $this->renderSchemaItem($renderChild, $depth + 1, $row, !($bulletList && $hideItemLabels));
            }
            if ($bulletList) {
                $html .= '<li style="margin:3px 0;color:inherit;">'
                    . ((!$hideItemLabels && $itemLabel !== '') ? '<strong>' . $this->esc($itemLabel . ' ' . ($index + 1)) . ': </strong>' : '')
                    . $rowHtml
                    . '</li>';
            } else {
                $html .= '<div style="margin:6px 0 10px; padding:8px 10px; border:1px solid #d1d5db;">'
                    . (!$hideItemLabels && $itemLabel !== '' ? '<strong>' . $this->esc($itemLabel . ' ' . ($index + 1)) . '</strong>' : '')
                    . $rowHtml
                    . '</div>';
            }
        }

        return $html . ($bulletList ? '</ul>' : '') . ($rows === [] ? '<div style="color:#6b7280;">Keine Einträge.</div>' : '') . '</section>';
    }

    /** @param array<int, string> $lines @param array<string, mixed> $values */
    private function appendSchemaText(array &$lines, array $item, array $values): void
    {
        if (!$this->schemaItemIsVisible($item, $values)) {
            return;
        }

        $type = strtolower(trim((string) ($item['type'] ?? 'text')));
        $label = trim((string) ($item['label'] ?? ''));
        if (in_array($type, ['section', 'group'], true)) {
            if ($label !== '') {
                $lines[] = '';
                $lines[] = $label;
            }
            foreach (is_array($item['items'] ?? null) ? $item['items'] : [] as $child) {
                if (is_array($child)) {
                    $this->appendSchemaText($lines, $child, $values);
                }
            }
            return;
        }

        if ($type === 'repeater') {
            $key = trim((string) ($item['field_key'] ?? ''));
            if ($label !== '') {
                $lines[] = '';
                $lines[] = $label;
            }
            foreach (is_array($values[$key] ?? null) ? $values[$key] : [] as $index => $row) {
                if (!is_array($row)) {
                    continue;
                }
                if ((string) ($item['list_style'] ?? 'cards') === 'bullets') {
                    if (empty($item['hide_item_labels'])) {
                        $lines[] = trim((string) ($item['item_label'] ?? 'Eintrag')) . ' ' . ($index + 1);
                    }
                    $lines[] = '•';
                } else {
                    $lines[] = trim((string) ($item['item_label'] ?? 'Eintrag')) . ' ' . ($index + 1);
                }
                foreach (is_array($item['items'] ?? null) ? $item['items'] : [] as $child) {
                    if (is_array($child)) {
                        $this->appendSchemaText($lines, $child, $row);
                    }
                }
            }
            return;
        }

        if ($type === 'static_text') {
            $content = $this->interpolatePlaceholders((string) ($item['content'] ?? $label), $values);
            if ($content !== '') {
                $lines[] = $content;
            }
            return;
        }

        if ($type === 'payment_data') {
            $settings = $this->loadPaymentSettings();
            $lines[] = 'Zahlungsdaten:';
            foreach (['bank_data_name', 'bank_data_iban', 'bank_data_bic'] as $index => $key) {
                $value = trim((string) ($settings[$key] ?? ''));
                if ($value !== '') {
                    $lines[] = ($index === 1 ? 'IBAN: ' : ($index === 2 ? 'BIC: ' : '')) . $value;
                }
            }
            return;
        }

        if (in_array($type, ['letterhead', 'page_break', 'article_list', 'menu_list'], true)) {
            return;
        }

        $key = trim((string) ($item['field_key'] ?? ''));
        if ($key === '' || !array_key_exists($key, $values)) {
            return;
        }
        $value = $values[$key];
        if (is_array($value)) {
            $value = implode(', ', array_map('strval', $value));
        } elseif ($type === 'date' && is_numeric($value)) {
            $value = (new DateTimeImmutable('@' . (int) $value))
                ->setTimezone(new DateTimeZone('Europe/Berlin'))
                ->format('d.m.Y');
        }
        $lines[] = ($label !== '' ? $label . ': ' : '') . (string) $value;
    }

    /** @param array<string, mixed> $item @param array<string, mixed> $values */
    private function schemaItemIsVisible(array $item, array $values): bool
    {
        $type = strtolower(trim((string) ($item['type'] ?? '')));
        if (!in_array($type, ['section', 'group', 'letterhead', 'page_break'], true) && !empty($item['optional'])) {
            $fieldKey = trim((string) ($item['field_key'] ?? ''));
            $activationKey = $fieldKey !== '' ? $fieldKey . '__enabled' : '';
            $enabled = $activationKey !== '' && array_key_exists($activationKey, $values)
                ? (bool) filter_var($values[$activationKey], FILTER_VALIDATE_BOOLEAN)
                : (bool) ($item['enabled_by_default'] ?? false);
            if (!$enabled) {
                return false;
            }
        }
        if (in_array($type, ['section', 'group'], true) && !empty($item['optional'])) {
            $sectionKey = trim((string) ($item['field_key'] ?? ''));
            $enabled = array_key_exists($sectionKey, $values)
                ? (bool) filter_var($values[$sectionKey], FILTER_VALIDATE_BOOLEAN)
                : (bool) ($item['enabled_by_default'] ?? false);
            if (!$enabled) {
                return false;
            }
        }

        $controlKey = trim((string) ($item['visibility_field_key'] ?? ''));
        if ($controlKey === '') {
            return true;
        }

        $operator = strtolower(trim((string) ($item['visibility_operator'] ?? 'equals')));
        if (in_array($operator, ['optional_enabled', 'optional_disabled'], true) && !str_ends_with($controlKey, '__enabled')) {
            $controlKey .= '__enabled';
        }
        $value = $values[$controlKey] ?? null;
        $valuesToCheck = is_array($value) ? array_map('strval', $value) : [(string) $value];
        $expected = (string) ($item['visibility_value'] ?? '');
        $nonEmpty = array_filter($valuesToCheck, static fn (string $entry): bool => trim($entry) !== '') !== [];
        $checked = is_array($value)
            ? $nonEmpty
            : $value !== null && !in_array(strtolower(trim((string) $value)), ['', '0', 'false', 'no', 'off'], true);

        return match ($operator) {
            'checked', 'optional_enabled' => $checked,
            'unchecked', 'optional_disabled' => !$checked,
            'not_empty' => $nonEmpty,
            'empty' => !$nonEmpty,
            'contains' => array_filter($valuesToCheck, static fn (string $entry): bool => str_contains($entry, $expected)) !== [],
            'not_equals' => !in_array($expected, $valuesToCheck, true),
            default => in_array($expected, $valuesToCheck, true),
        };
    }

    /** @param array<string, mixed> $values */
    private function interpolatePlaceholders(string $content, array $values): string
    {
        return (string) preg_replace_callback('/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/', function (array $matches) use ($values): string {
            $value = $values[$matches[1]] ?? '';
            if (is_array($value)) {
                return implode(', ', array_map('strval', $value));
            }
            if (is_numeric($value) && (int) $value > 1000000000) {
                return (new DateTimeImmutable('@' . (int) $value))
                    ->setTimezone(new DateTimeZone('Europe/Berlin'))
                    ->format('d.m.Y');
            }
            return (string) $value;
        }, $content);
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
