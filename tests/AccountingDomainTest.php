<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Booking;
use App\Accounting\Domain\BookingEntry;
use App\Accounting\Domain\BookingStatus;
use App\Accounting\Domain\BookingType;
use App\Accounting\Domain\DebitCredit;
use App\Accounting\Domain\Money;

function assertTrue(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function assertSame(mixed $expected, mixed $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . sprintf(' Expected %s, got %s.', var_export($expected, true), var_export($actual, true)));
    }
}

$money = Money::fromDecimal('100.10', 'EUR');
assertSame(10010, $money->minorUnits, 'Money must be represented without floating point.');
assertSame('100.10', $money->decimal(), 'Money must retain two decimal places.');
assertSame('80.07', $money->subtract(Money::fromDecimal('20.03'))->decimal(), 'Money subtraction must be exact.');

try {
    Money::fromDecimal('1.999');
    throw new RuntimeException('Money accepted more than two decimal digits.');
} catch (InvalidArgumentException) {
}

$eur = Money::fromDecimal('119.00');
$booking = new Booking(
    null,
    '2026-000001',
    '2026-12-17',
    '2026-12-10',
    null,
    '2026-12-17',
    'Test payment',
    BookingType::Income,
    BookingStatus::Posted,
    Money::fromDecimal('100.00'),
    Money::fromDecimal('19.00'),
    $eur,
    1,
    null,
    1,
    [new BookingEntry(1, DebitCredit::Credit, $eur, 1, 1)],
);
assertSame(11900, $booking->grossAmount->minorUnits, 'Booking gross amount must be preserved.');

try {
    new Booking(
        null,
        '2026-000002',
        '2026-12-17',
        '2026-12-10',
        null,
        '2026-12-17',
        'Broken',
        BookingType::Income,
        BookingStatus::Draft,
        Money::fromDecimal('100.00'),
        Money::fromDecimal('19.00'),
        Money::fromDecimal('118.00'),
        1,
        null,
        null,
        [],
    );
    throw new RuntimeException('Booking accepted inconsistent totals.');
} catch (InvalidArgumentException) {
}

$view = AccountingAccessContext::user(7, ['finance.view']);
$manage = AccountingAccessContext::user(7, ['finance.manage']);
$internal = AccountingAccessContext::internal('invoice-sync');
assertTrue($view->canView() && !$view->canManage(), 'View access must not grant management.');
assertTrue($manage->canView() && $manage->canManage(), 'Manage access must imply accounting read access.');
assertTrue($internal->canView() && $internal->canManage(), 'Internal contexts must be explicitly controlled.');

echo "Accounting domain checks passed.\n";
