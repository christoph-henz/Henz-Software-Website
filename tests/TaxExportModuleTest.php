<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Accounting\Exports\Elster\Domain\ValidationResult;
use App\Accounting\Exports\Elster\Exporters\EuerTaxExporter;
use App\Accounting\Exports\Elster\Exporters\UstvaTaxExporter;
use App\Accounting\Exports\Elster\Mappings\TaxPositionMapper;
use App\Accounting\Exports\Elster\Services\TaxDataMapper;

function taxAssert(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$mapper = new TaxDataMapper();
$positions = new TaxPositionMapper();
$euer = new EuerTaxExporter($mapper, $positions);
$ustva = new UstvaTaxExporter($mapper, $positions);

$context = [
    'chart' => [
        'id' => 1,
        'code' => 'SKR04',
        'is_vat_liable' => 1,
    ],
    'profile' => [
        'taxpayer_name' => 'Test Person',
        'legal_form' => 'Einzelunternehmen',
        'profit_determination' => 'EUR',
        'tax_number' => '123/456/789',
        'tax_office' => 'Test-Finanzamt',
        'ustva_cycle' => 'QUARTERLY',
    ],
    'tax_year' => 2026,
    'period_from' => '2026-01-01',
    'period_to' => '2026-12-31',
    'generated_at' => '2026-12-17T00:00:00+01:00',
    'bookings' => [
        [
            'id' => 1,
            'booking_number' => '2026-000001',
            'booking_type' => 'INCOME',
            'net_amount' => '1000.00',
            'tax_amount' => '190.00',
            'gross_amount' => '1190.00',
            'entries' => [[
                'id' => 10,
                'side' => 'CREDIT',
                'eur_section' => 'BUSINESS_INCOME',
                'eur_report_side' => 'CREDIT',
                'amount' => '1190.00',
            ]],
        ],
        [
            'id' => 2,
            'booking_number' => '2026-000002',
            'booking_type' => 'EXPENSE',
            'net_amount' => '100.00',
            'tax_amount' => '7.00',
            'gross_amount' => '107.00',
            'entries' => [[
                'id' => 11,
                'side' => 'DEBIT',
                'eur_section' => 'OPERATING_EXPENSE',
                'eur_report_side' => 'DEBIT',
                'amount' => '107.00',
            ]],
        ],
    ],
];

$eur = $mapper->eur($context);
taxAssert($eur['business_income_minor'] === 119000, 'EÜR must include posted incoming cash flows.');
taxAssert($eur['business_expenses_minor'] === 10700, 'EÜR must include posted outgoing cash flows.');
taxAssert($eur['profit_minor'] === 108300, 'EÜR profit must be income minus expenses.');

$nonDeductibleContext = $context;
$nonDeductibleContext['bookings'][1]['entries'][0]['eur_section'] = 'NON_DEDUCTIBLE_EXPENSE';
$nonDeductible = $mapper->eur($nonDeductibleContext);
taxAssert(
    $nonDeductible['profit_minor'] === 119000,
    'Non-deductible expenses must not reduce the tax profit.'
);

$vat = $mapper->vat($context);
taxAssert($vat['rates']['19']['output_tax_minor'] === 19000, '19 percent output tax must be classified.');
taxAssert($vat['rates']['7']['input_tax_minor'] === 700, '7 percent input tax must be classified.');

$reversalContext = $context;
$reversal = $reversalContext['bookings'][0];
$reversal['id'] = 3;
$reversal['booking_number'] = '2026-000003';
$reversal['source_type'] = 'payment_reversal';
$reversal['reverses_booking_id'] = 1;
$reversalContext['bookings'][] = $reversal;
$reversedVat = $mapper->vat($reversalContext);
taxAssert(
    $reversedVat['rates']['19']['output_tax_minor'] === 0,
    'Payment reversals must reduce previously recorded VAT.'
);

$euerValidation = $euer->validate($context);
taxAssert(!$euerValidation->hasErrors(), 'Complete EÜR data should be exportable.');
$xmlResult = $euer->export($context, 'XML');
taxAssert($xmlResult->filePath !== null, 'XML workpaper must be generated.');
$xmlPath = base_path($xmlResult->filePath);
$xml = file_get_contents($xmlPath);
$document = new DOMDocument();
taxAssert($document->loadXML((string) $xml), 'Generated XML must be well formed.');
taxAssert($document->documentElement->getAttribute('elsterCompatible') === 'false', 'Internal XML must not be presented as ELSTER-compatible.');
unlink($xmlPath);

$pdfResult = $euer->export($context, 'PDF');
taxAssert($pdfResult->filePath !== null, 'PDF workpaper must be generated.');
$pdfPath = base_path($pdfResult->filePath);
taxAssert(str_starts_with((string) file_get_contents($pdfPath), '%PDF'), 'PDF export must produce a PDF.');
unlink($pdfPath);

$smallBusiness = $context;
$smallBusiness['chart']['is_vat_liable'] = 0;
$validation = $ustva->validate($smallBusiness);
taxAssert($validation->hasErrors(), 'UStVA must be blocked for small businesses.');
$hasSmallBusinessError = false;
foreach ($validation->items as $item) {
    if (($item['error_code'] ?? '') === 'SMALL_BUSINESS_USTVA') {
        $hasSmallBusinessError = true;
        break;
    }
}
taxAssert($hasSmallBusinessError, 'UStVA block must explain § 19 UStG.');

foreach ([
    'anlage-euer-2026.pdf',
    'ust-voranmeldung-2026.pdf',
    'ust-erklaerung-2026.pdf',
] as $form) {
    taxAssert(is_file(dirname(__DIR__) . '/app/Accounting/Exports/Elster/Forms/2026/' . $form), 'Official 2026 form is missing: ' . $form);
}

echo "Tax export module checks passed.\n";
