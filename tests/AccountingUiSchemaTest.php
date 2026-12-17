<?php

declare(strict_types=1);

function uiAssert(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$root = dirname(__DIR__);
$routes = (string) file_get_contents($root . '/routes/admin.php');
$apiRoutes = (string) file_get_contents($root . '/routes/api.php');
$expectedRoutes = [
    '/finance/accounting',
    '/finance/accounting/bookings',
    '/finance/accounting/bookings/create',
    '/finance/accounting/bookings/{id}',
    '/finance/accounting/income',
    '/finance/accounting/expenses',
    '/finance/accounting/invoices',
    '/finance/accounting/assets',
    '/finance/accounting/accounts',
    '/finance/accounting/periods',
    '/finance/accounting/vouchers',
    '/finance/accounting/euer',
    '/finance/accounting/tax-exports',
    '/finance/accounting/settings',
];
foreach ($expectedRoutes as $route) {
    uiAssert(str_contains($routes, "'" . $route . "'"), 'Missing accounting route: ' . $route);
}

$config = require $root . '/public/ui/_config/operations/admin-accounting.php';
uiAssert(count($config['sections']) === 12, 'Accounting navigation must expose assets, tax exports and all required sections.');
foreach (['bookings', 'payments', 'invoices', 'accounts', 'periods', 'vouchers', 'eur_report'] as $endpoint) {
    uiAssert(isset($config['api'][$endpoint]), 'Missing API configuration: ' . $endpoint);
}
uiAssert(isset($config['api']['tax_export_validate']), 'Tax export validation endpoint must be configured.');
uiAssert(isset($config['api']['tax_export_create']), 'Tax export creation endpoint must be configured.');
uiAssert(str_contains((string) file_get_contents($root . '/api/V1/Admin/TaxExportAdminController.php'), 'migrationRequired'), 'Tax export endpoints must report missing migrations explicitly.');
uiAssert(
    str_contains((string) file_get_contents($root . '/api/V1/Admin/TaxExportAdminController.php'), 'validateExport(Request $request): Response'),
    'Tax export controller must not override BaseApiController validation method.'
);
uiAssert(
    str_contains((string) file_get_contents($root . '/api/V1/Admin/TaxExportAdminController.php'), "'EUER', 'USTVA'"),
    'EÜR machine route must use the ASCII EUER code.'
);

$template = (string) file_get_contents($root . '/public/ui/_templates/operations/admin-accounting-page.php');
$js = (string) file_get_contents($root . '/public/ui/_assets/js/admin-accounting.js');
$css = (string) file_get_contents($root . '/public/ui/_assets/css/admin-accounting.css');
uiAssert(str_contains($template, 'admin-accounting.js'), 'Accounting JavaScript is not included.');
uiAssert(str_contains($template, 'admin-accounting.css'), 'Accounting CSS is not included.');
foreach (['dashboard()', 'bookingTable', 'invoicesView', 'accountsView', 'periodsView', 'vouchersView', 'eurView', 'settingsView'] as $renderer) {
    uiAssert(str_contains($js, $renderer), 'Missing accounting renderer: ' . $renderer);
}
uiAssert(str_contains($css, '@media (max-width: 767px)'), 'Accounting UI must include responsive rules.');
uiAssert(str_contains($js, 'adminShowNotification'), 'Accounting UI must use the existing notification system.');
uiAssert(str_contains($js, 'adminOpenModal'), 'Accounting UI must use the existing modal system.');
uiAssert(str_contains($js, 'selectedPeriod()'), 'Accounting filters must use configured fiscal period dates.');
uiAssert(str_contains($js, 'Rumpfperioden sind zulässig'), 'Period UI must advertise custom fiscal-year ranges.');
uiAssert(str_contains($js, 'SMALL_BUSINESS'), 'Accounting UI must support the small-business VAT regime.');
uiAssert(str_contains($js, 'Kleinunternehmerregelung nach § 19 UStG'), 'Small-business VAT handling must be explained in the UI.');
uiAssert(str_contains($js, 'Später zuordnen'), 'Incoming invoices must allow unclassified accounts and EÜR categories.');
uiAssert(str_contains($js, 'function assetsView'), 'Accounting UI must render the fixed asset register.');
uiAssert(str_contains($js, 'depreciationRunDialog'), 'Asset UI must provide a controlled depreciation run.');
uiAssert(str_contains($js, 'assetSourceBooking'), 'Assets must be importable from existing bookings.');
uiAssert(str_contains($js, 'editAssetCategory'), 'Seeded asset categories must be editable for account and EÜR mappings.');
uiAssert(str_contains($js, 'taxExportsView'), 'Accounting UI must render the tax export area.');
uiAssert(str_contains($js, 'taxPeriodSelections'), 'Tax exports must select accounting periods instead of manual dates.');
uiAssert(!str_contains($js, 'id=\"taxFrom\"'), 'Tax export UI must not require manual date fields.');
uiAssert(
    str_contains($js, '<span class="acc-badge">Nur Lesen</span>') && str_contains($js, '(canManage'),
    'Tax export actions must be hidden for read-only users.'
);
uiAssert(str_contains($js, 'applyVoucherDefaults'), 'Selecting a voucher must prefill booking fields from linked invoice data.');
uiAssert(str_contains($js, "paymentDate.value = ''"), 'Invoice selection must not treat invoice creation as a payment.');
uiAssert(str_contains($js, 'setBookingSubmitEnabled(false)'), 'Existing invoice payments must prevent duplicate manual bookings.');
uiAssert(str_contains($js, 'invoice_sync_all'), 'Existing invoices must be importable as vouchers in bulk.');
uiAssert(str_contains($apiRoutes, 'invoices/outgoing/sync-all'), 'Bulk invoice import endpoint must be routed.');
uiAssert(isset($config['api']['invoice_sync_all']), 'Bulk invoice import endpoint must be configured.');
uiAssert(str_contains($js, 'previewVoucher'), 'Vouchers must support a PDF modal preview.');
uiAssert(str_contains($css, 'acc-pdf-preview'), 'Voucher modal must provide PDF preview styling.');
$securityMiddleware = (string) file_get_contents($root . '/app/Middleware/SecurityHeadersMiddleware.php');
uiAssert(str_contains($securityMiddleware, 'accounting/vouchers/'), 'Voucher PDF endpoint must permit same-origin modal framing.');
uiAssert(str_contains($js, 'accountFitsType'), 'Booking UI must filter accounts by income or expense character.');
uiAssert(str_contains($js, 'missing.join'), 'Booking validation must identify individual missing fields.');
uiAssert(str_contains($js, 'Keine EÜR-Kategorien vorhanden'), 'Booking form must explain an empty EÜR category catalog.');

echo "Accounting UI schema checks passed.\n";
