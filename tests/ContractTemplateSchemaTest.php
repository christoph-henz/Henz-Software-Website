<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Controllers\Api\V1\Admin\ClientAdminController;
use App\Core\Exceptions\ValidationHttpException;
use App\Services\FormRecordValidationService;
use App\Services\FormTemplatePdfService;

$validator = new FormRecordValidationService();
$pdfService = new FormTemplatePdfService();

$schema = [
    ['type' => 'letterhead', 'form_title' => 'Leistungsvertrag'],
    [
        'type' => 'section',
        'label' => 'Vertragsdaten',
        'items' => [
            [
                'type' => 'group',
                'label' => 'Vertragspartner',
                'items' => [
                    ['field_key' => 'company', 'type' => 'text', 'label' => 'Unternehmen', 'required' => true],
                ],
            ],
            ['field_key' => 'intro', 'type' => 'static_text', 'label' => 'Einleitung', 'content' => 'Vertrag für {{company}}'],
            ['field_key' => 'page_break_1', 'type' => 'page_break', 'label' => 'Seitenumbruch'],
            [
                'field_key' => 'services',
                'type' => 'repeater',
                'label' => 'Leistungen',
                'required' => true,
                'min_items' => 1,
                'max_items' => 10,
                'item_label' => 'Leistung',
                'items' => [
                    ['field_key' => 'description', 'type' => 'text', 'label' => 'Beschreibung', 'required' => true],
                    ['field_key' => 'monthly_fee', 'type' => 'number', 'label' => 'Monatlich', 'required' => true, 'decimals' => 2],
                ],
            ],
        ],
    ],
];

$values = $validator->validateAndNormalizePayload([
    'company' => '  Beispiel GmbH  ',
    'services' => [
        ['description' => ' Hosting ', 'monthly_fee' => '85,00'],
        ['description' => 'Wartung', 'monthly_fee' => 25],
    ],
], $schema, 'Europe/Berlin', true);

if (($values['company'] ?? null) !== 'Beispiel GmbH') {
    throw new RuntimeException('Nested group value was not normalized.');
}
if (count($values['services'] ?? []) !== 2 || ($values['services'][0]['monthly_fee'] ?? null) !== 85.0) {
    throw new RuntimeException('Repeater values were not normalized.');
}

$text = $pdfService->renderFilledTemplateVersionText(['schema_json' => $schema], $values);
foreach (['Vertragsdaten', 'Vertragspartner', 'Vertrag für Beispiel GmbH', 'Leistung 1', 'Hosting'] as $expected) {
    if (!str_contains($text, $expected)) {
        throw new RuntimeException('Contract text is missing: ' . $expected);
    }
}

$pdf = $pdfService->renderFilledTemplateVersionPdf(
    ['template_key' => 'contract-template', 'name' => 'Leistungsvertrag'],
    ['schema_json' => $schema, 'version_no' => 1],
    $values,
    'Beispiel GmbH'
);
if (!str_starts_with((string) ($pdf['content'] ?? ''), '%PDF')) {
    throw new RuntimeException('Filled contract template did not produce a PDF.');
}
$renderHtml = new ReflectionMethod($pdfService, 'renderHtml');
$pageBreakHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $schema],
    $values
);
if (!str_contains($pageBreakHtml, 'page-break-before:always')) {
    throw new RuntimeException('Page-break element was not rendered.');
}

$contractSchema = $schema;
$contractSchema[0] = array_merge($contractSchema[0], [
    'contract_header_enabled' => true,
    'contract_provider_name' => 'Musterauftrag GmbH',
    'contract_provider_owner' => 'Max Beispiel',
    'contract_provider_address' => "Hauptstraße 1\n12345 Musterstadt",
    'contract_provider_role' => 'Auftragnehmer',
    'contract_client_name_field' => 'company',
    'contract_client_owner_field' => '',
    'contract_client_address_field' => '',
    'contract_client_role' => 'Auftraggeber',
]);
$html = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $contractSchema],
    $values,
    'Fallback GmbH',
    'Fallbackweg 2',
    42
);
foreach (['Vertragsnummer: 42', 'Musterauftrag GmbH', 'Beispiel GmbH', 'Fallbackweg 2', 'Auftraggeber', 'Auftragnehmer'] as $expected) {
    if (!str_contains($html, $expected)) {
        throw new RuntimeException('Contract header is missing: ' . $expected);
    }
}
$customerHeaderHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $contractSchema],
    [
        'Companyname' => 'Musterkunde GmbH',
        'name' => 'Erika Muster',
        'address' => 'Musterstraße 12a, 12345 Musterstadt',
    ],
    'Fallback Name',
    'Fallbackweg 2',
    43
);
foreach ([
    'Musterkunde GmbH',
    'Inhaber Erika Muster',
] as $expected) {
    if (!str_contains($customerHeaderHtml, $expected)) {
        throw new RuntimeException('Customer contract header fields were not rendered: ' . $expected);
    }
}
if (preg_match('/Musterstraße 12a\s*<br \/>\s*12345 Musterstadt/u', $customerHeaderHtml) !== 1) {
    throw new RuntimeException('Customer address was not parsed into street and postal-city lines.');
}
$clientFallbackHeaderHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $contractSchema],
    [],
    'Erika Muster',
    'Musterstraße 12a, 12345 Musterstadt',
    44,
    'Musterkunde GmbH'
);
foreach (['Musterkunde GmbH', 'Inhaber Erika Muster'] as $expected) {
    if (!str_contains($clientFallbackHeaderHtml, $expected)) {
        throw new RuntimeException('Client company and owner fallback are missing from the contract header.');
    }
}
$providerPosition = strpos($html, 'Musterauftrag GmbH');
$separatorPosition = strpos($html, '>und</div>');
$recipientPosition = strpos($html, 'Beispiel GmbH');
if ($providerPosition === false || $separatorPosition === false || $recipientPosition === false
    || !($providerPosition < $separatorPosition && $separatorPosition < $recipientPosition)
    || !str_contains(substr($html, $separatorPosition, $recipientPosition - $separatorPosition), 'margin-left:48%')
    || !str_contains($html, 'Beispiel GmbH')
    || !str_contains($html, 'nachfolgend „Auftraggeber“')
    || !str_contains($html, 'Musterauftrag GmbH')
    || !str_contains($html, 'nachfolgend „Auftragnehmer“')) {
    throw new RuntimeException('Client must be Auftraggeber and provider must be Auftragnehmer.');
}

$documentEndSchema = $contractSchema;
$documentEndSchema[0] = array_merge($documentEndSchema[0], [
    'signature_enabled' => true,
    'signature_left_label' => 'Kunde',
    'signature_right_label' => 'Anbieter',
    'signature_show_place_date' => true,
    'page_numbers_enabled' => true,
]);
$documentEndHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $documentEndSchema],
    $values
);
foreach (['Ort, Datum', '>Kunde<', '>Anbieter<', 'class="document-page-footer"', 'counter(page)', 'counter(pages)'] as $expected) {
    if (!str_contains($documentEndHtml, $expected)) {
        throw new RuntimeException('Document ending option is missing: ' . $expected);
    }
}

try {
    $validator->validateAndNormalizePayload([
        'company' => 'Beispiel GmbH',
        'services' => [],
    ], $schema, 'Europe/Berlin', true);
    throw new RuntimeException('Empty required repeater must fail validation.');
} catch (ValidationHttpException $exception) {
    if (!isset($exception->errors()['services'])) {
        throw new RuntimeException('Repeater validation error is missing.');
    }
}

$paymentDataSchema = [[
    'type' => 'section',
    'label' => 'Vergütung',
    'items' => [[
        'type' => 'payment_data',
        'field_key' => 'payment_data',
        'label' => 'Zahlungsdaten',
    ]],
]];
$paymentDataHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $paymentDataSchema]
);
if (!str_contains($paymentDataHtml, 'Zahlungsdaten:') || !str_contains($paymentDataHtml, 'text-align:center')) {
    throw new RuntimeException('Payment data block must be rendered from document settings.');
}
$paymentText = $pdfService->renderFilledTemplateVersionText(['schema_json' => $paymentDataSchema], []);
if (!str_contains($paymentText, 'Zahlungsdaten:')) {
    throw new RuntimeException('Payment data block must be included in contract text.');
}

$layoutSchema = [
    [
        'type' => 'section',
        'label' => 'Laufzeit',
        'items' => [
            ['field_key' => 'prefix', 'type' => 'static_text', 'content' => 'Der Vertrag beginnt am ', 'flow' => 'inline', 'inline_width' => 20],
            ['field_key' => 'layout_start', 'type' => 'date', 'label' => 'Beginn', 'flow' => 'inline', 'inline_width' => 25, 'alignment' => 'center', 'hide_label' => true, 'underline' => true],
            ['field_key' => 'suffix', 'type' => 'static_text', 'content' => ' und läuft weiter.', 'flow' => 'inline', 'inline_width' => 35],
            [
                'field_key' => 'layout_services',
                'type' => 'repeater',
                'label' => 'Leistungen',
                'list_style' => 'bullets',
                'hide_item_labels' => true,
                'underline' => true,
                'items' => [['field_key' => 'description', 'type' => 'text', 'label' => 'Bezeichnung']],
            ],
        ],
    ],
];
$layoutValues = ['layout_start' => strtotime('2026-08-01 Europe/Berlin'), 'layout_services' => [['description' => 'Hosting'], ['description' => 'Wartung']]];
$layoutHtml = (string) $renderHtml->invoke($pdfService, ['name' => 'Vertrag'], ['schema_json' => $layoutSchema], $layoutValues);
$legacyFlowSchema = [[
    'type' => 'section',
    'label' => '§ 2 Vertragslaufzeit',
    'items' => [
        ['field_key' => 'pg_2_1', 'type' => 'static_text', 'content' => 'Der Vertrag wird für die Dauer von ', 'flow' => 'block'],
        ['field_key' => 'pg_2_duration', 'type' => 'text', 'label' => ' ', 'flow' => 'inline', 'inline_width' => 12, 'hide_label' => true],
        ['field_key' => 'pg_2_2', 'type' => 'static_text', 'content' => 'geschlossen. Die Vertragslaufzeit beginnt am ', 'flow' => 'block'],
        ['field_key' => 'pg_2_start', 'type' => 'date', 'label' => ' ', 'flow' => 'inline', 'inline_width' => 20, 'hide_label' => true],
    ],
]];
$legacyFlowHtml = (string) $renderHtml->invoke($pdfService, ['name' => 'Vertrag'], ['schema_json' => $legacyFlowSchema], [
    'pg_2_duration' => '1 Jahr',
    'pg_2_start' => strtotime('2026-08-01 Europe/Berlin'),
]);
if (substr_count($legacyFlowHtml, 'line-height:1.5') !== 1
    || !preg_match('/Der Vertrag wird für die Dauer von .*1 Jahr.*geschlossen\. Die Vertragslaufzeit beginnt am .*01\.08\.2026/s', $legacyFlowHtml)
    || !str_contains($legacyFlowHtml, 'white-space:normal')
    || substr_count($legacyFlowHtml, 'display:inline;width:auto') < 2
    || substr_count($legacyFlowHtml, 'display:inline;margin:0') < 2
    || str_contains($legacyFlowHtml, 'min-width:84px')
    || str_contains($legacyFlowHtml, 'margin-left:36px')
    || str_contains($legacyFlowHtml, 'color:#6b7280')
    || str_contains($legacyFlowHtml, 'padding:0 3px 1px')
    || str_contains($legacyFlowHtml, '<span style="display:inline-block;width:12%"><div')
    || preg_match('/<strong>\s*\*<\/strong>/', $legacyFlowHtml)) {
    throw new RuntimeException('Legacy block text adjacent to inline fields must render in one true inline flow.');
}
foreach (['display:inline', 'text-align:center', '<ul style=', '<li style=', '>Hosting<'] as $expected) {
    if (!str_contains($layoutHtml, $expected)) {
        throw new RuntimeException('Inline or bullet layout is missing: ' . $expected);
    }
}
if (str_contains($layoutHtml, 'Eintrag 1') || str_contains($layoutHtml, '<strong>Bezeichnung</strong>') || str_contains($layoutHtml, 'margin-left:36px')) {
    throw new RuntimeException('Bullet layout must hide item and field labels.');
}
$numberStyleSchema = [[
    'type' => 'section',
    'label' => 'Zahl',
    'items' => [[
        'type' => 'number',
        'field_key' => 'amount',
        'label' => 'Betrag',
        'bold' => true,
        'underline' => true,
    ]],
]];
$numberStyleHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $numberStyleSchema],
    ['amount' => 42]
);
if (!str_contains($numberStyleHtml, '42')
    || !preg_match('/<div style="[^"]*font-weight:700;[^"]*text-decoration:underline;[^"]*">42<\/div>/', $numberStyleHtml)) {
    throw new RuntimeException('Number field must support bold and underline output.');
}
$durationMatch = [];
preg_match('/<span style="([^"]*)">1 Jahr<\/span>/', $legacyFlowHtml, $durationMatch);
if ($durationMatch === [] || str_contains($durationMatch[1], 'border-bottom') || str_contains($durationMatch[1], 'text-decoration')) {
    throw new RuntimeException('Filled text values must not be underlined unless explicitly enabled.');
}
if (!str_contains($layoutHtml, 'font-weight:700;text-decoration:underline')) {
    throw new RuntimeException('Date and list values must be bold with optional underline.');
}
if (!str_contains($legacyFlowHtml, 'font-weight:700')) {
    throw new RuntimeException('Text field values must be bold by default.');
}

$browserDateSchema = [
    [
        'type' => 'section',
        'field_key' => 'dates',
        'items' => [
            ['field_key' => 'pg_2_start', 'type' => 'date', 'label' => 'Beginn', 'required' => true],
            ['field_key' => 'page_break_35', 'type' => 'page_break', 'label' => 'Seitenumbruch'],
            ['field_key' => 'pg_2_end', 'type' => 'date', 'label' => 'Ende', 'required' => true],
        ],
    ],
];
$browserDateValues = $validator->validateAndNormalizePayload([
    'pg_2_start' => '2026-08-01',
    'page_break_35' => '',
    'pg_2_end' => '2027-08-31',
], $browserDateSchema, 'Europe/Berlin', true);
if (!isset($browserDateValues['pg_2_start'], $browserDateValues['pg_2_end']) || isset($browserDateValues['page_break_35'])) {
    throw new RuntimeException('Browser ISO dates or page-break filtering failed.');
}

$optionalFieldSchema = [[
    'type' => 'section',
    'field_key' => 'optional_dates',
    'items' => [[
        'field_key' => 'optional_start',
        'type' => 'date',
        'label' => 'Optionaler Beginn',
        'required' => true,
        'optional' => true,
        'enabled_by_default' => false,
    ]],
]];
$disabledOptional = $validator->validateAndNormalizePayload([], $optionalFieldSchema, 'Europe/Berlin', true);
if ($disabledOptional !== []) {
    throw new RuntimeException('Disabled optional field must not be persisted.');
}
try {
    $validator->validateAndNormalizePayload(['optional_start__enabled' => true], $optionalFieldSchema, 'Europe/Berlin', true);
    throw new RuntimeException('Enabled optional required field must fail without a value.');
} catch (ValidationHttpException $exception) {
    if (!isset($exception->errors()['optional_start'])) {
        throw new RuntimeException('Optional field validation error is missing.');
    }
}
$optionalPdf = $pdfService->renderFilledTemplateVersionText(['schema_json' => $optionalFieldSchema], []);
if (str_contains($optionalPdf, 'Optionaler Beginn')) {
    throw new RuntimeException('Disabled optional field must not be rendered.');
}

$optionalStaticSchema = [[
    'type' => 'section',
    'items' => [[
        'field_key' => 'content_intro',
        'type' => 'static_text',
        'label' => 'Inhaltsverwaltung',
        'content' => 'Inhaltsverwaltung',
        'optional' => true,
        'enabled_by_default' => false,
    ]],
]];
$optionalStaticValues = $validator->validateAndNormalizePayload(['content_intro__enabled' => true], $optionalStaticSchema, 'Europe/Berlin', false);
if (($optionalStaticValues['content_intro__enabled'] ?? false) !== true
    || !str_contains($pdfService->renderFilledTemplateVersionText(['schema_json' => $optionalStaticSchema], $optionalStaticValues), 'Inhaltsverwaltung')) {
    throw new RuntimeException('Optional static text activation was not persisted or rendered.');
}

$optionalRepeaterSchema = [[
    'type' => 'section',
    'items' => [[
        'field_key' => 'technical_services',
        'type' => 'repeater',
        'label' => 'Technischer Betrieb',
        'optional' => true,
        'enabled_by_default' => false,
        'list_style' => 'bullets',
        'hide_item_labels' => true,
        'items' => [['field_key' => 'description', 'type' => 'text']],
    ]],
]];
$optionalRepeaterValues = $validator->validateAndNormalizePayload([
    'technical_services__enabled' => true,
    'technical_services' => [['description' => 'Hosting der Website']],
], $optionalRepeaterSchema, 'Europe/Berlin', true);
$optionalRepeaterPdf = $pdfService->renderFilledTemplateVersionText(['schema_json' => $optionalRepeaterSchema], $optionalRepeaterValues);
if (($optionalRepeaterValues['technical_services__enabled'] ?? false) !== true
    || !str_contains($optionalRepeaterPdf, 'Hosting der Website')) {
    throw new RuntimeException('Enabled optional repeater was not preserved or rendered.');
}

$optionalConditionSchema = [[
    'type' => 'section',
    'field_key' => 'optional_condition',
    'items' => [
        ['field_key' => 'hosting_extra', 'type' => 'checkbox_single', 'label' => 'Hosting-Erweiterung', 'optional' => true, 'enabled_by_default' => false, 'options' => ['Ja']],
        ['field_key' => 'hosting_details', 'type' => 'text', 'label' => 'Details', 'visibility_field_key' => 'hosting_extra', 'visibility_operator' => 'optional_enabled'],
        ['field_key' => 'hosting_hidden_note', 'type' => 'text', 'label' => 'Hinweis', 'visibility_field_key' => 'hosting_extra', 'visibility_operator' => 'optional_disabled'],
    ],
]];
$optionalConditionOff = $validator->validateAndNormalizePayload(['hosting_hidden_note' => 'Nicht aktiv'], $optionalConditionSchema, 'Europe/Berlin', false);
if (!str_contains($pdfService->renderFilledTemplateVersionText(['schema_json' => $optionalConditionSchema], $optionalConditionOff), 'Nicht aktiv')) {
    throw new RuntimeException('optional_disabled condition did not render.');
}
$optionalConditionOn = $validator->validateAndNormalizePayload(['hosting_extra__enabled' => true, 'hosting_extra' => 'Ja', 'hosting_details' => 'Aktiv'], $optionalConditionSchema, 'Europe/Berlin', false);
$optionalConditionOnText = $pdfService->renderFilledTemplateVersionText(['schema_json' => $optionalConditionSchema], $optionalConditionOn);
if (!str_contains($optionalConditionOnText, 'Aktiv') || str_contains($optionalConditionOnText, 'Nicht aktiv')) {
    throw new RuntimeException('optional_enabled condition did not switch dependent fields.');
}

$conditionalSchema = [
    [
        'type' => 'section',
        'field_key' => 'contract_options',
        'label' => 'Optionen',
        'items' => [
            ['field_key' => 'service_type', 'type' => 'radio', 'label' => 'Leistungsart', 'required' => true, 'options' => ['Hosting', 'Sonstige Leistungen']],
            [
                'field_key' => 'other_services',
                'type' => 'textarea',
                'label' => 'Sonstige Leistungen',
                'required' => true,
                'visibility_field_key' => 'service_type',
                'visibility_operator' => 'equals',
                'visibility_value' => 'Sonstige Leistungen',
            ],
        ],
    ],
    [
        'type' => 'section',
        'field_key' => 'hosting_enabled',
        'label' => 'Hosting',
        'optional' => true,
        'enabled_by_default' => false,
        'items' => [
            ['field_key' => 'hosting_terms', 'type' => 'textarea', 'label' => 'Hosting-Bedingungen', 'required' => true],
        ],
    ],
];

$hiddenValues = $validator->validateAndNormalizePayload([
    'service_type' => 'Hosting',
    'hosting_terms' => 'Soll verborgen bleiben',
], $conditionalSchema, 'Europe/Berlin', true);
if (isset($hiddenValues['other_services']) || isset($hiddenValues['hosting_terms'])) {
    throw new RuntimeException('Hidden conditional values must not be persisted.');
}

$enabledValues = $validator->validateAndNormalizePayload([
    'service_type' => 'Sonstige Leistungen',
    'other_services' => 'Individuelle Betreuung',
    'hosting_enabled' => true,
    'hosting_terms' => 'Tägliche Sicherung',
], $conditionalSchema, 'Europe/Berlin', true);
if (($enabledValues['hosting_enabled'] ?? null) !== true || ($enabledValues['hosting_terms'] ?? null) !== 'Tägliche Sicherung') {
    throw new RuntimeException('Enabled optional section values were not preserved.');
}
$conditionalText = $pdfService->renderFilledTemplateVersionText(['schema_json' => $conditionalSchema], $hiddenValues);
if (str_contains($conditionalText, 'Hosting-Bedingungen') || str_contains($conditionalText, 'Sonstige Leistungen:')) {
    throw new RuntimeException('Hidden optional or conditional content was rendered.');
}

$legacyRoleSchema = $contractSchema;
$legacyRoleSchema[0]['contract_provider_role'] = 'Auftraggeber';
$legacyRoleSchema[0]['contract_client_role'] = 'Auftragnehmer';
$legacyRoleHtml = (string) $renderHtml->invoke(
    $pdfService,
    ['name' => 'Vertrag'],
    ['schema_json' => $legacyRoleSchema],
    $values,
    'Fallback GmbH',
    'Fallbackweg 2',
    42
);
if (!str_contains($legacyRoleHtml, 'Musterauftrag GmbH')
    || !str_contains($legacyRoleHtml, 'nachfolgend „Auftragnehmer“')
    || !str_contains($legacyRoleHtml, 'Beispiel GmbH')
    || !str_contains($legacyRoleHtml, 'nachfolgend „Auftraggeber“')) {
    throw new RuntimeException('Legacy reversed role defaults were not corrected.');
}

$extractInvoiceTemplate = new ReflectionMethod(ClientAdminController::class, 'extractContractInvoiceTemplate');
$invoiceTemplate = $extractInvoiceTemplate->invoke(
    new ClientAdminController(),
    ['builder_data' => ['services' => $values['services']]],
    false
);
if (($invoiceTemplate['services'] ?? []) !== ['Hosting', 'Wartung']) {
    throw new RuntimeException('Repeater services are not compatible with invoice extraction.');
}

echo "Contract template schema checks passed.\n";
