<?php

declare(strict_types=1);

namespace App\Accounting\Service;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\BookingRepository;
use App\Accounting\Repository\InvoiceLinkRepository;
use App\Accounting\Repository\PaymentRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class PaymentService
{
    public function __construct(
        private readonly Database $db,
        private readonly PaymentRepository $payments,
        private readonly InvoiceLinkRepository $invoices,
        private readonly BookingRepository $bookings,
        private readonly AccountingCatalogRepository $catalog,
        private readonly AccountingAuditRepository $audit,
        private readonly AssetRepository $assets,
    ) {
    }

    public function record(array $input, AccountingAccessContext $access): array
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        $sourceReference = trim((string) ($input['source_reference'] ?? ''));
        if ($sourceReference === '') {
            throw new HttpException('A stable source_reference is required', 422);
        }
        $existing = $this->payments->findByReference($sourceReference, $access);
        if ($existing !== null) {
            return $existing;
        }

        $currency = strtoupper((string) ($input['currency_code'] ?? 'EUR'));
        $paymentAmount = Money::fromDecimal($input['amount'] ?? '', $currency);
        $paymentDate = (string) ($input['payment_date'] ?? '');
        $parsedDate = \DateTimeImmutable::createFromFormat('Y-m-d', $paymentDate);
        $direction = strtoupper((string) ($input['direction'] ?? 'INCOMING'));
        if ($paymentAmount->minorUnits <= 0 || $parsedDate === false || $parsedDate->format('Y-m-d') !== $paymentDate
            || !in_array($direction, ['INCOMING', 'OUTGOING'], true)) {
            throw new HttpException('Invalid payment data', 422);
        }
        $rawAllocations = $input['allocations'] ?? [];
        if (!is_array($rawAllocations) || $rawAllocations === []) {
            throw new HttpException('At least one invoice allocation is required', 422);
        }

        return $this->db->transaction(function () use (
            $input, $access, $sourceReference, $currency, $paymentAmount, $paymentDate, $direction, $rawAllocations
        ): array {
            $alreadyRecorded = $this->payments->findByReference($sourceReference, $access);
            if ($alreadyRecorded !== null) {
                return $alreadyRecorded;
            }
            $allocations = [];
            $allocatedMinor = 0;
            $allocatedInvoiceIds = [];
            foreach ($rawAllocations as $raw) {
                $invoiceId = (int) ($raw['invoice_link_id'] ?? 0);
                if (in_array($invoiceId, $allocatedInvoiceIds, true)) {
                    throw new HttpException('An invoice may only occur once in a payment', 422);
                }
                $allocatedInvoiceIds[] = $invoiceId;
                $invoice = $this->invoices->find($invoiceId, $access, true);
                if ($invoice === null) {
                    throw new HttpException('Invoice link not found', 404);
                }
                if (strtoupper((string) $invoice['currency_code']) !== $currency) {
                    throw new HttpException('Payment and invoice currencies differ', 422);
                }
                if (in_array((string) $invoice['status'], ['CANCELLED', 'VOID', 'RETRACTED'], true)) {
                    throw new HttpException('Cannot pay a cancelled invoice', 409);
                }
                $expectedDirection = (string) $invoice['invoice_direction'] === 'OUTGOING' ? 'INCOMING' : 'OUTGOING';
                if ($expectedDirection !== $direction) {
                    throw new HttpException('Payment direction does not match the invoice direction', 422);
                }
                $amount = Money::fromDecimal($raw['amount'] ?? '', $currency);
                $open = Money::fromDecimal($invoice['open_amount'], $currency);
                if ($amount->minorUnits <= 0 || $amount->minorUnits > $open->minorUnits) {
                    throw new HttpException('Allocation exceeds the open invoice amount', 422);
                }
                $allocatedMinor += $amount->minorUnits;
                $allocations[] = [$invoice, $amount];
            }
            if ($allocatedMinor !== $paymentAmount->minorUnits) {
                throw new HttpException('Allocations must equal the payment amount', 422);
            }

            $paymentId = $this->payments->insert([
                'source_reference' => $sourceReference,
                'external_reference' => $input['external_reference'] ?? null,
                'payment_date' => $paymentDate,
                'amount' => $paymentAmount->decimal(),
                'currency_code' => $currency,
                'direction' => $direction,
                'payment_method' => $input['payment_method'] ?? 'manual',
                'status' => 'SETTLED',
                'metadata' => $input['metadata'] ?? [],
            ], array_map(static fn (array $allocation): array => [
                'invoice_link_id' => (int) $allocation[0]['id'],
                'amount' => $allocation[1]->decimal(),
            ], $allocations), $access);

            foreach ($allocations as [$invoice, $amount]) {
                $invoiceId = (int) $invoice['id'];
                $asset = $this->assets->findByInvoiceLink($invoiceId, $access);
                if ($asset !== null) {
                    $remaining = Money::fromDecimal($invoice['open_amount'], $currency)->subtract($amount);
                    $paymentStatus = $remaining->minorUnits === 0 ? 'PAID' : 'PARTIALLY_PAID';
                    $this->invoices->markPaymentState($invoiceId, $remaining->decimal(), $paymentStatus, $access);
                    $this->audit->log('payment', $paymentId, 'asset_invoice_payment_not_expensed', null, [
                        'invoice_link_id' => $invoiceId,
                        'asset_id' => (int) $asset['id'],
                        'amount' => $amount->decimal(),
                    ], $access);
                    continue;
                }
                $accountId = (int) ($invoice['account_id'] ?? 0);
                $categoryId = (int) ($invoice['eur_category_id'] ?? 0);
                if ($accountId <= 0 || $categoryId <= 0) {
                    throw new HttpException('Invoice requires an account and EÜR category before payment posting', 409);
                }
                $grossMinor = Money::fromDecimal($invoice['gross_amount'], $currency)->minorUnits;
                $taxMinor = Money::fromDecimal($invoice['tax_amount'], $currency)->minorUnits;
                $allocatedTaxMinor = $grossMinor === 0 ? 0 : (int) bcdiv(
                    bcadd(
                        bcmul((string) $taxMinor, (string) $amount->minorUnits, 0),
                        bcdiv((string) $grossMinor, '2', 0),
                        0
                    ),
                    (string) $grossMinor,
                    0
                );
                $allocatedNet = new Money($currency, $amount->minorUnits - $allocatedTaxMinor);
                $allocatedTax = new Money($currency, $allocatedTaxMinor);
                $type = (string) $invoice['invoice_direction'] === 'OUTGOING' ? 'INCOME' : 'EXPENSE';
                $entries = [[
                    'account_id' => $accountId,
                    'side' => $type === 'INCOME' ? 'CREDIT' : 'DEBIT',
                    'amount' => $allocatedNet->decimal(),
                    'eur_category_id' => $categoryId,
                    'description' => 'Nettoanteil der Zahlung nach EÜR',
                ]];
                if ($allocatedTaxMinor > 0) {
                    $taxAccountId = (int) ($invoice['tax_account_id'] ?? 0);
                    $taxCategoryId = (int) ($invoice['tax_eur_category_id'] ?? 0);
                    if ($taxAccountId <= 0 || $taxCategoryId <= 0) {
                        throw new HttpException('VAT invoices require a tax account and EÜR tax category', 409);
                    }
                    $entries[] = [
                        'account_id' => $taxAccountId,
                        'side' => $type === 'INCOME' ? 'CREDIT' : 'DEBIT',
                        'amount' => $allocatedTax->decimal(),
                        'eur_category_id' => $taxCategoryId,
                        'description' => 'Umsatzsteueranteil der Zahlung nach EÜR',
                    ];
                }
                $period = $this->catalog->periodForDate($paymentDate, $access);
                if ($period === null || (string) $period['status'] !== 'OPEN') {
                    throw new HttpException('No open accounting period for payment date', 409);
                }
                $chart = $this->catalog->findChart(
                    (int) $period['chart_of_accounts_id'],
                    AccountingAccessContext::internal('payment-vat-validation')
                );
                if ($chart === null) {
                    throw new HttpException('Accounting chart not found', 409);
                }
                if ((int) ($chart['is_vat_liable'] ?? 1) === 0 && $allocatedTaxMinor !== 0) {
                    throw new HttpException(
                        'VAT invoices cannot be posted for a small-business-regulation chart (§ 19 UStG)',
                        422
                    );
                }
                $bookingId = $this->bookings->insert([
                    'booking_number' => $this->bookings->reserveNumber((int) $period['year']),
                    'booking_date' => $paymentDate,
                    'voucher_date' => (string) $invoice['invoice_date'],
                    'performance_date' => $invoice['performance_date'] ?? null,
                    'payment_date' => $paymentDate,
                    'description' => sprintf(
                        'Zahlung %s zu Rechnung %s',
                        $sourceReference,
                        (string) $invoice['invoice_number']
                    ),
                    'booking_type' => $type,
                    'status' => 'POSTED',
                    'net_amount' => $allocatedNet->decimal(),
                    'tax_amount' => $allocatedTax->decimal(),
                    'gross_amount' => $amount->decimal(),
                    'currency_code' => $currency,
                    'tax_key_id' => null,
                    'account_id' => $accountId,
                    'eur_category_id' => $categoryId,
                    'period_id' => (int) $period['id'],
                    'voucher_id' => null,
                    'invoice_link_id' => $invoiceId,
                    'source_type' => 'payment',
                    'source_reference' => $sourceReference . ':' . $invoiceId,
                    'source_id' => $paymentId,
                ], $entries, $access);

                $remaining = Money::fromDecimal($invoice['open_amount'], $currency)->subtract($amount);
                $paymentStatus = $remaining->minorUnits === 0 ? 'PAID' : 'PARTIALLY_PAID';
                $this->invoices->markPaymentState($invoiceId, $remaining->decimal(), $paymentStatus, $access);
                $this->audit->log('booking', $bookingId, 'payment_posted', null, [
                    'payment_id' => $paymentId,
                    'invoice_link_id' => $invoiceId,
                    'amount' => $amount->decimal(),
                ], $access);
            }
            $stored = $this->payments->findByReference($sourceReference, $access);
            $this->audit->log('payment', $paymentId, 'recorded', null, $stored, $access);
            return $stored ?? [];
        });
    }

    public function reverse(
        int $paymentId,
        string $date,
        string $reason,
        AccountingAccessContext $access
    ): array {
        $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
        if ($parsed === false || $parsed->format('Y-m-d') !== $date || trim($reason) === '') {
            throw new HttpException('A reversal date and reason are required', 422);
        }

        return $this->db->transaction(function () use ($paymentId, $date, $reason, $access): array {
            $payment = $this->payments->find($paymentId, $access, true);
            if ($payment === null) {
                throw new HttpException('Payment not found', 404);
            }
            if ((string) $payment['status'] !== 'SETTLED') {
                throw new HttpException('Only settled payments can be reversed', 409);
            }
            $period = $this->catalog->periodForDate($date, $access);
            if ($period === null || (string) $period['status'] !== 'OPEN') {
                throw new HttpException('No open accounting period for reversal date', 409);
            }
            $reversals = [];
            foreach ((array) $payment['allocations'] as $allocation) {
                $invoiceId = (int) $allocation['invoice_link_id'];
                $source = (string) $payment['source_reference'] . ':' . $invoiceId;
                $sourceBooking = $this->bookings->findBySource('payment', $source, $access);
                if ($sourceBooking === null) {
                    if ($this->assets->findByInvoiceLink($invoiceId, $access) === null) {
                        throw new HttpException('Payment booking not found', 409);
                    }
                    $sourceBooking = ['id' => 0];
                }
                $original = (int) $sourceBooking['id'] > 0
                    ? $this->bookings->find((int) $sourceBooking['id'], $access, true)
                    : null;
                if ($original === null || (string) $original['status'] !== 'POSTED') {
                    $original = null;
                }
                $entries = $original === null ? [] : array_map(static fn (array $entry): array => [
                    'account_id' => (int) $entry['account_id'],
                    'side' => $entry['side'] === 'DEBIT' ? 'CREDIT' : 'DEBIT',
                    'amount' => (string) $entry['amount'],
                    'tax_key_id' => $entry['tax_key_id'] ?? null,
                    'eur_category_id' => $entry['eur_category_id'] ?? null,
                    'description' => 'Zahlungsstorno: ' . (string) ($entry['description'] ?? ''),
                ], $original['entries']);
                $reversalId = $original === null ? 0 : $this->bookings->insert([
                    'booking_number' => $this->bookings->reserveNumber((int) $period['year']),
                    'booking_date' => $date,
                    'voucher_date' => (string) $original['voucher_date'],
                    'payment_date' => $date,
                    'description' => 'Storno Zahlung ' . $payment['source_reference'] . ': ' . $reason,
                    'booking_type' => (string) $original['booking_type'],
                    'status' => 'POSTED',
                    'net_amount' => (string) $original['net_amount'],
                    'tax_amount' => (string) $original['tax_amount'],
                    'gross_amount' => (string) $original['gross_amount'],
                    'currency_code' => (string) $original['currency_code'],
                    'tax_key_id' => $original['tax_key_id'] ?? null,
                    'account_id' => $original['account_id'] ?? null,
                    'eur_category_id' => $original['eur_category_id'] ?? null,
                    'period_id' => (int) $period['id'],
                    'invoice_link_id' => $invoiceId,
                    'source_type' => 'payment_reversal',
                    'source_reference' => $source,
                    'source_id' => $paymentId,
                    'reverses_booking_id' => (int) $original['id'],
                ], $entries, $access);

                $invoice = $this->invoices->find($invoiceId, $access, true);
                if ($invoice === null) {
                    throw new HttpException('Allocated invoice not found', 409);
                }
                $restored = Money::fromDecimal($invoice['open_amount'], (string) $invoice['currency_code'])
                    ->add(Money::fromDecimal($allocation['amount'], (string) $payment['currency_code']));
                if ($restored->minorUnits > Money::fromDecimal($invoice['gross_amount'], $restored->currency)->minorUnits) {
                    throw new HttpException('Payment reversal would exceed the invoice amount', 409);
                }
                $invoiceStatus = $restored->minorUnits === 0
                    ? 'PAID'
                    : ($restored->minorUnits < Money::fromDecimal($invoice['gross_amount'], $restored->currency)->minorUnits
                        ? 'PARTIALLY_PAID'
                        : 'OPEN');
                $this->invoices->markPaymentState(
                    $invoiceId,
                    $restored->decimal(),
                    $invoiceStatus,
                    $access
                );
                if ($reversalId > 0) {
                    $this->audit->log('booking', $reversalId, 'payment_reversal_created', $original, null, $access);
                    $reversals[] = $reversalId;
                }
            }
            $this->payments->updateStatus($paymentId, 'REVERSED', $access);
            $reversed = $this->payments->find($paymentId, $access);
            $this->audit->log('payment', $paymentId, 'reversed', $payment, $reversed, $access);
            return [
                'payment' => $reversed,
                'reversal_booking_ids' => $reversals,
            ];
        });
    }
}
