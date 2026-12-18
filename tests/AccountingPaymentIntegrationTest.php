<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\BookingRepository;
use App\Accounting\Repository\InvoiceLinkRepository;
use App\Accounting\Repository\PaymentRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Service\PaymentService;
use App\Core\Database\ConnectionManager;
use App\Core\Database\Database;

function integrationAssert(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec(<<<'SQL'
CREATE TABLE accounting_chart_of_accounts (id INTEGER PRIMARY KEY, code TEXT, name TEXT, version TEXT, vat_regime TEXT, is_vat_liable INTEGER, is_active INTEGER);
CREATE TABLE accounting_periods (id INTEGER PRIMARY KEY, year INTEGER NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, status TEXT NOT NULL, chart_of_accounts_id INTEGER NOT NULL, created_at TEXT, updated_at TEXT);
CREATE TABLE accounting_invoice_links (
    id INTEGER PRIMARY KEY, invoice_direction TEXT NOT NULL, currency_code TEXT NOT NULL,
    open_amount TEXT NOT NULL, gross_amount TEXT NOT NULL, tax_amount TEXT NOT NULL,
    account_id INTEGER, eur_category_id INTEGER, tax_account_id INTEGER, tax_eur_category_id INTEGER,
    invoice_date TEXT NOT NULL,
    performance_date TEXT, invoice_number TEXT, status TEXT NOT NULL, payment_status TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE accounting_booking_sequences (year INTEGER PRIMARY KEY, next_number INTEGER NOT NULL, updated_at TEXT);
CREATE TABLE accounting_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, booking_number TEXT, booking_date TEXT, voucher_date TEXT,
    performance_date TEXT, payment_date TEXT, description TEXT, booking_type TEXT, status TEXT,
    net_amount TEXT, tax_amount TEXT, gross_amount TEXT, currency_code TEXT, tax_key_id INTEGER,
    account_id INTEGER, eur_category_id INTEGER, period_id INTEGER, voucher_id INTEGER,
    invoice_link_id INTEGER, source_type TEXT, source_id INTEGER, source_reference TEXT,
    reverses_booking_id INTEGER, cancellation_reason TEXT, created_by INTEGER, posted_by INTEGER,
    posted_at TEXT, created_at TEXT, updated_at TEXT, UNIQUE(source_type, source_reference)
);
CREATE TABLE accounting_booking_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER, position INTEGER, account_id INTEGER,
    side TEXT, amount TEXT, currency_code TEXT, tax_key_id INTEGER, eur_category_id INTEGER,
    description TEXT, created_at TEXT, updated_at TEXT
);
CREATE TABLE accounting_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, source_reference TEXT UNIQUE, external_reference TEXT,
    payment_date TEXT, amount TEXT, currency_code TEXT, direction TEXT, payment_method TEXT,
    status TEXT, metadata TEXT, created_by INTEGER, created_at TEXT, updated_at TEXT
);
CREATE TABLE accounting_payment_allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id INTEGER, invoice_link_id INTEGER,
    amount TEXT, currency_code TEXT, created_at TEXT
);
CREATE TABLE accounting_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, entity_type TEXT, entity_id INTEGER, action TEXT,
    before_data TEXT, after_data TEXT, actor_type TEXT, actor_user_id INTEGER, created_at TEXT
);
CREATE TABLE accounting_assets (
    id INTEGER PRIMARY KEY, invoice_link_id INTEGER, status TEXT
);
SQL);

$pdo->exec("INSERT INTO accounting_chart_of_accounts VALUES (4, 'SKR04', 'SKR04', '', 'STANDARD', 1, 1)");
$pdo->exec("INSERT INTO accounting_periods VALUES (1, 2026, '2026-08-01', '2026-12-31', 'OPEN', 4, NULL, NULL)");
$pdo->exec("INSERT INTO accounting_invoice_links
    VALUES (9, 'OUTGOING', 'EUR', '100.00', '100.00', '19.00', 4, 3, 5, 6, '2026-11-30', NULL, 'R-9',
    'OPEN', 'OPEN', '2026-11-30 00:00:00')");

$manager = new ConnectionManager();
$connections = new ReflectionProperty(ConnectionManager::class, 'connections');
$connections->setValue($manager, ['henz_software_main' => $pdo]);
$database = new Database($manager);

$audit = new AccountingAuditRepository($database);
$catalog = new AccountingCatalogRepository($database);
$bookings = new BookingRepository($database);
$invoices = new InvoiceLinkRepository($database);
$payments = new PaymentRepository($database);
$service = new PaymentService(
    $database,
    $payments,
    $invoices,
    $bookings,
    $catalog,
    $audit,
    new AssetRepository($database)
);
$access = AccountingAccessContext::user(1, ['finance.manage']);
integrationAssert(
    $catalog->hasOverlappingPeriod(4, '2026-12-01', '2026-12-31', $access),
    'Custom fiscal periods must detect overlapping date ranges.'
);
integrationAssert(
    (int) ($catalog->periodForDate('2026-12-17', $access)['id'] ?? 0) === 1,
    'Period lookup must work with native prepared statements.'
);
integrationAssert(
    !$catalog->hasOverlappingPeriod(4, '2026-01-01', '2026-07-31', $access),
    'Custom fiscal periods must allow a distinct pre-period range.'
);
integrationAssert(
    $catalog->createPeriod([
        'year' => 2026,
        'start_date' => '2026-01-01',
        'end_date' => '2026-07-31',
        'status' => 'OPEN',
        'chart_of_accounts_id' => 4,
    ], $access) > 0,
    'Custom fiscal periods must be insertable with native prepared statements.'
);

$first = $service->record([
    'source_reference' => 'bank:txn-1',
    'payment_date' => '2026-12-17',
    'amount' => '50.00',
    'currency_code' => 'EUR',
    'direction' => 'INCOMING',
    'allocations' => [['invoice_link_id' => 9, 'amount' => '50.00']],
], $access);

integrationAssert((int) $first['id'] > 0, 'Payment must be persisted.');
integrationAssert((int) $pdo->query('SELECT COUNT(*) FROM accounting_bookings')->fetchColumn() === 1, 'A partial payment must create one booking.');
integrationAssert(Money::fromDecimal($pdo->query('SELECT open_amount FROM accounting_invoice_links WHERE id = 9')->fetchColumn())->minorUnits === 5000, 'Partial payment must reduce the open amount.');
integrationAssert(Money::fromDecimal($pdo->query('SELECT tax_amount FROM accounting_bookings LIMIT 1')->fetchColumn())->minorUnits === 950, 'Tax allocation must be rounded exactly.');
integrationAssert((int) $pdo->query('SELECT COUNT(*) FROM accounting_booking_entries')->fetchColumn() === 2, 'Net and VAT portions must be separate EÜR entries.');

$same = $service->record([
    'source_reference' => 'bank:txn-1',
    'payment_date' => '2026-12-17',
    'amount' => '50.00',
    'currency_code' => 'EUR',
    'direction' => 'INCOMING',
    'allocations' => [['invoice_link_id' => 9, 'amount' => '50.00']],
], $access);
integrationAssert((int) $same['id'] === (int) $first['id'], 'Repeated source references must be idempotent.');
integrationAssert((int) $pdo->query('SELECT COUNT(*) FROM accounting_payments')->fetchColumn() === 1, 'Duplicate payment must not create another row.');

$service->record([
    'source_reference' => 'bank:txn-2',
    'payment_date' => '2026-12-18',
    'amount' => '50.00',
    'currency_code' => 'EUR',
    'direction' => 'INCOMING',
    'allocations' => [['invoice_link_id' => 9, 'amount' => '50.00']],
], $access);
integrationAssert((string) $pdo->query('SELECT payment_status FROM accounting_invoice_links WHERE id = 9')->fetchColumn() === 'PAID', 'Full payment must update invoice payment status.');
integrationAssert((int) $pdo->query('SELECT COUNT(*) FROM accounting_bookings')->fetchColumn() === 2, 'Each distinct payment must be posted once.');

$secondPaymentId = (int) $pdo->query(
    "SELECT id FROM accounting_payments WHERE source_reference = 'bank:txn-2'"
)->fetchColumn();
$reversal = $service->reverse($secondPaymentId, '2026-12-19', 'Duplicate bank transaction', $access);
integrationAssert((string) $reversal['payment']['status'] === 'REVERSED', 'Payment reversal must update the payment status.');
integrationAssert((string) $pdo->query('SELECT payment_status FROM accounting_invoice_links WHERE id = 9')->fetchColumn() === 'PARTIALLY_PAID', 'Payment reversal must restore the open invoice amount.');
integrationAssert(Money::fromDecimal($pdo->query('SELECT open_amount FROM accounting_invoice_links WHERE id = 9')->fetchColumn())->minorUnits === 5000, 'Payment reversal must restore the allocated amount.');
integrationAssert((int) $pdo->query('SELECT COUNT(*) FROM accounting_bookings')->fetchColumn() === 3, 'Payment reversal must create one traceable counter-booking.');

$pdo->exec("INSERT INTO accounting_invoice_links
    VALUES (10, 'INCOMING', 'EUR', '200.00', '200.00', '0.00', 4, 3, 5, 6, '2026-12-01', NULL, 'ER-10',
    'OPEN', 'OPEN', '2026-12-01 00:00:00')");
$pdo->exec("INSERT INTO accounting_assets (id, invoice_link_id, status) VALUES (1, 10, 'ACTIVE')");
$assetPayment = $service->record([
    'source_reference' => 'bank:asset-payment',
    'payment_date' => '2026-12-20',
    'amount' => '200.00',
    'currency_code' => 'EUR',
    'direction' => 'OUTGOING',
    'allocations' => [['invoice_link_id' => 10, 'amount' => '200.00']],
], $access);
integrationAssert((int) $assetPayment['id'] > 0, 'Asset invoice payment must still be recorded.');
integrationAssert(
    (int) $pdo->query("SELECT COUNT(*) FROM accounting_bookings WHERE source_reference = 'bank:asset-payment:10'")->fetchColumn() === 0,
    'Capitalized asset payments must not create a duplicate operating expense.'
);

$pdo->exec("UPDATE accounting_chart_of_accounts SET vat_regime = 'SMALL_BUSINESS', is_vat_liable = 0 WHERE id = 4");
try {
    $service->record([
        'source_reference' => 'bank:small-business-test',
        'payment_date' => '2026-12-20',
        'amount' => '50.00',
        'currency_code' => 'EUR',
        'direction' => 'INCOMING',
        'allocations' => [['invoice_link_id' => 9, 'amount' => '50.00']],
    ], $access);
    throw new RuntimeException('Small-business VAT validation did not reject a VAT amount.');
} catch (\App\Core\Exceptions\HttpException $exception) {
    integrationAssert($exception->statusCode() === 422, 'Small-business VAT rejection must be a validation error.');
}

echo "Accounting payment integration checks passed.\n";
