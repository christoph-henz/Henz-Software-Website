<?php

declare(strict_types=1);

namespace App\Accounting\Service;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\BookingRepository;
use App\Accounting\Repository\InvoiceLinkRepository;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;

final class AccountingService
{
    public function __construct(
        private readonly Database $db,
        private readonly BookingRepository $bookings,
        private readonly AccountingCatalogRepository $catalog,
        private readonly AccountingAuditRepository $audit,
        private readonly InvoiceLinkRepository $invoices,
    ) {
    }

    public function create(array $input, AccountingAccessContext $access): array
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        $this->validateInput($input);

        return $this->db->transaction(function () use ($input, $access): array {
            $date = (string) $input['booking_date'];
            $period = $this->catalog->periodForDate($date, $access);
            if ($period === null || (string) $period['status'] !== 'OPEN') {
                throw new HttpException('No open accounting period for booking date', 409);
            }
            $currency = strtoupper((string) ($input['currency_code'] ?? 'EUR'));
            $net = Money::fromDecimal($input['net_amount'], $currency);
            $tax = Money::fromDecimal($input['tax_amount'] ?? '0.00', $currency);
            $gross = Money::fromDecimal($input['gross_amount'], $currency);
            $this->validateVatRegime($period, $tax);
            $this->validateInvoiceLink(
                $input,
                $net,
                $tax,
                $gross,
                $access
            );
            if ($net->add($tax)->minorUnits !== $gross->minorUnits) {
                throw new HttpException('Gross amount must equal net plus tax', 422);
            }

            $entries = $this->normalizeEntries($input, $currency);
            $bookingId = $this->bookings->insert([
                'booking_number' => $this->bookings->reserveNumber((int) $period['year']),
                'booking_date' => $date,
                'voucher_date' => $input['voucher_date'],
                'performance_date' => $input['performance_date'] ?? null,
                'payment_date' => $input['payment_date'] ?? null,
                'description' => trim((string) $input['description']),
                'booking_type' => strtoupper((string) $input['booking_type']),
                'status' => strtoupper((string) ($input['status'] ?? 'DRAFT')),
                'net_amount' => $net->decimal(),
                'tax_amount' => $tax->decimal(),
                'gross_amount' => $gross->decimal(),
                'currency_code' => $currency,
                'tax_key_id' => isset($input['tax_key_id']) ? (int) $input['tax_key_id'] : null,
                'account_id' => isset($input['account_id']) ? (int) $input['account_id'] : null,
                'eur_category_id' => isset($input['eur_category_id']) ? (int) $input['eur_category_id'] : null,
                'period_id' => (int) $period['id'],
                'voucher_id' => isset($input['voucher_id']) ? (int) $input['voucher_id'] : null,
                'invoice_link_id' => isset($input['invoice_link_id']) ? (int) $input['invoice_link_id'] : null,
                'source_type' => $input['source_type'] ?? 'manual',
                'source_id' => $input['source_id'] ?? null,
                'source_reference' => $input['source_reference'] ?? null,
            ], $entries, $access);
            $booking = $this->bookings->find($bookingId, $access);
            $this->audit->log('booking', $bookingId, 'created', null, $booking, $access);
            return $booking ?? [];
        });
    }

    public function post(int $bookingId, AccountingAccessContext $access): array
    {
        return $this->db->transaction(function () use ($bookingId, $access): array {
            $before = $this->bookings->find($bookingId, $access, true);
            if ($before === null) {
                throw new HttpException('Booking not found', 404);
            }
            if ((string) $before['status'] !== 'DRAFT') {
                throw new HttpException('Only draft bookings can be posted', 409);
            }
            if (in_array((string) $before['booking_type'], ['INCOME', 'EXPENSE'], true)
                && ($before['payment_date'] === null || (string) $before['payment_date'] === '')) {
                throw new HttpException('Income and expense bookings require a payment date before posting', 409);
            }
            $this->bookings->updateStatus($bookingId, 'POSTED', $access);
            $after = $this->bookings->find($bookingId, $access);
            $this->audit->log('booking', $bookingId, 'posted', $before, $after, $access);
            return $after ?? [];
        });
    }

    public function updateDraft(int $bookingId, array $input, AccountingAccessContext $access): array
    {
        $this->validateInput($input);
        return $this->db->transaction(function () use ($bookingId, $input, $access): array {
            $before = $this->bookings->find($bookingId, $access, true);
            if ($before === null) {
                throw new HttpException('Booking not found', 404);
            }
            if ((string) $before['status'] !== 'DRAFT') {
                throw new HttpException('Only draft bookings can be edited', 409);
            }
            $period = $this->catalog->periodForDate((string) $input['booking_date'], $access);
            if ($period === null || (string) $period['status'] !== 'OPEN') {
                throw new HttpException('No open accounting period for booking date', 409);
            }
            $currency = strtoupper((string) ($input['currency_code'] ?? 'EUR'));
            $net = Money::fromDecimal($input['net_amount'], $currency);
            $tax = Money::fromDecimal($input['tax_amount'] ?? '0.00', $currency);
            $gross = Money::fromDecimal($input['gross_amount'], $currency);
            $this->validateVatRegime($period, $tax);
            $this->validateInvoiceLink(
                $input,
                $net,
                $tax,
                $gross,
                $access
            );
            if ($net->add($tax)->minorUnits !== $gross->minorUnits) {
                throw new HttpException('Gross amount must equal net plus tax', 422);
            }
            $this->bookings->updateDraft($bookingId, [
                'booking_date' => $input['booking_date'],
                'voucher_date' => $input['voucher_date'],
                'performance_date' => $input['performance_date'] ?? null,
                'payment_date' => $input['payment_date'] ?? null,
                'description' => trim((string) $input['description']),
                'booking_type' => strtoupper((string) $input['booking_type']),
                'net_amount' => $net->decimal(),
                'tax_amount' => $tax->decimal(),
                'gross_amount' => $gross->decimal(),
                'currency_code' => $currency,
                'tax_key_id' => isset($input['tax_key_id']) ? (int) $input['tax_key_id'] : null,
                'account_id' => isset($input['account_id']) ? (int) $input['account_id'] : null,
                'eur_category_id' => isset($input['eur_category_id']) ? (int) $input['eur_category_id'] : null,
                'period_id' => (int) $period['id'],
                'voucher_id' => isset($input['voucher_id']) ? (int) $input['voucher_id'] : null,
            ], $this->normalizeEntries($input, $currency), $access);
            $after = $this->bookings->find($bookingId, $access);
            $this->audit->log('booking', $bookingId, 'draft_updated', $before, $after, $access);
            return $after ?? [];
        });
    }

    public function closePeriod(int $periodId, string $status, AccountingAccessContext $access): void
    {
        if ($status !== 'CLOSED') {
            throw new HttpException('Periods may only be explicitly closed', 422);
        }
        $this->db->transaction(function () use ($periodId, $status, $access): void {
            $before = $this->catalog->findPeriod($periodId, $access, true);
            if ($before === null) {
                throw new HttpException('Accounting period not found', 404);
            }
            if ((string) $before['status'] !== 'OPEN') {
                throw new HttpException('Only open periods can be closed', 409);
            }
            $this->catalog->updatePeriodStatus($periodId, $status, $access);
            $this->audit->log('accounting_period', $periodId, 'closed', $before, [
                'status' => $status,
            ], $access);
        });
    }

    public function reverse(int $bookingId, string $date, string $reason, AccountingAccessContext $access): array
    {
        if (!$this->isDate($date) || trim($reason) === '') {
            throw new HttpException('A reversal date and reason are required', 422);
        }
        return $this->db->transaction(function () use ($bookingId, $date, $reason, $access): array {
            $original = $this->bookings->find($bookingId, $access, true);
            if ($original === null) {
                throw new HttpException('Booking not found', 404);
            }
            if ((string) $original['status'] !== 'POSTED') {
                throw new HttpException('Only posted bookings can be reversed', 409);
            }
            if ((string) $original['source_type'] === 'payment') {
                throw new HttpException('Payment-generated bookings must be reversed through the payment endpoint', 409);
            }
            if ($this->bookings->findBySource('reversal', 'booking:' . $bookingId, $access) !== null) {
                throw new HttpException('Booking has already been reversed', 409);
            }
            $period = $this->catalog->periodForDate($date, $access);
            if ($period === null || (string) $period['status'] !== 'OPEN') {
                throw new HttpException('No open accounting period for reversal date', 409);
            }
            $entries = array_map(static fn (array $entry): array => [
                'account_id' => (int) $entry['account_id'],
                'side' => $entry['side'] === 'DEBIT' ? 'CREDIT' : 'DEBIT',
                'amount' => (string) $entry['amount'],
                'tax_key_id' => isset($entry['tax_key_id']) ? (int) $entry['tax_key_id'] : null,
                'eur_category_id' => isset($entry['eur_category_id']) ? (int) $entry['eur_category_id'] : null,
                'description' => 'Storno: ' . (string) ($entry['description'] ?? ''),
            ], $original['entries']);
            $newId = $this->bookings->insert([
                'booking_number' => $this->bookings->reserveNumber((int) $period['year']),
                'booking_date' => $date,
                'voucher_date' => (string) $original['voucher_date'],
                'performance_date' => $original['performance_date'] ?? null,
                'payment_date' => $date,
                'description' => 'Storno zu ' . $original['booking_number'] . ': ' . $reason,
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
                'voucher_id' => $original['voucher_id'] ?? null,
                'invoice_link_id' => $original['invoice_link_id'] ?? null,
                'source_type' => 'reversal',
                'source_reference' => 'booking:' . $bookingId,
                'reverses_booking_id' => $bookingId,
            ], $entries, $access);
            $after = $this->bookings->find($newId, $access);
            $this->audit->log('booking', $newId, 'reversal_created', $original, $after, $access);
            return $after ?? [];
        });
    }

    public function reverseForAssetCapitalization(
        int $bookingId,
        string $date,
        string $reason,
        AccountingAccessContext $access
    ): array {
        if (!$this->isDate($date) || trim($reason) === '') {
            throw new HttpException('A reversal date and reason are required', 422);
        }
        return $this->db->transaction(function () use ($bookingId, $date, $reason, $access): array {
            $original = $this->bookings->find($bookingId, $access, true);
            if ($original === null || (string) $original['status'] !== 'POSTED') {
                throw new HttpException('Only posted payment bookings can be capitalized', 409);
            }
            $source = 'asset-capitalization:' . $bookingId;
            if ($this->bookings->findBySource('asset_capitalization', $source, $access) !== null) {
                return $this->bookings->findBySource('asset_capitalization', $source, $access) ?? [];
            }
            $period = $this->catalog->periodForDate($date, $access);
            if ($period === null || (string) $period['status'] !== 'OPEN') {
                throw new HttpException('No open accounting period for asset capitalization', 409);
            }
            $entries = array_map(static fn (array $entry): array => [
                'account_id' => (int) $entry['account_id'],
                'side' => $entry['side'] === 'DEBIT' ? 'CREDIT' : 'DEBIT',
                'amount' => (string) $entry['amount'],
                'tax_key_id' => $entry['tax_key_id'] ?? null,
                'eur_category_id' => $entry['eur_category_id'] ?? null,
                'description' => 'Aktivierung statt sofortiger Betriebsausgabe',
            ], $original['entries']);
            $id = $this->bookings->insert([
                'booking_number' => $this->bookings->reserveNumber((int) $period['year']),
                'booking_date' => $date,
                'voucher_date' => (string) $original['voucher_date'],
                'payment_date' => $date,
                'description' => 'Korrekturbuchung Aktivierung: ' . $reason,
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
                'voucher_id' => $original['voucher_id'] ?? null,
                'invoice_link_id' => $original['invoice_link_id'] ?? null,
                'source_type' => 'asset_capitalization',
                'source_reference' => $source,
                'source_id' => $bookingId,
                'reverses_booking_id' => $bookingId,
            ], $entries, $access);
            $this->bookings->updateStatus(
                $bookingId,
                'CANCELLED',
                $access,
                'Als Anlagevermögen aktiviert'
            );
            return $this->bookings->find($id, $access) ?? [];
        });
    }

    public function importAccounts(int $chartId, array $rows, AccountingAccessContext $access): int
    {
        if ($rows === []) {
            throw new HttpException('At least one account is required', 422);
        }
        return $this->db->transaction(function () use ($chartId, $rows, $access): int {
            $count = 0;
            foreach ($rows as $index => $row) {
                if (!is_array($row) || trim((string) ($row['account_number'] ?? '')) === ''
                    || trim((string) ($row['name'] ?? '')) === '') {
                    throw new HttpException('Invalid account import row ' . ($index + 1), 422);
                }
                $row['chart_of_accounts_id'] = $chartId;
                $this->catalog->upsertAccount($row, $access);
                $count++;
            }
            $this->audit->log('chart_of_accounts', $chartId, 'accounts_imported', null, ['count' => $count], $access);
            return $count;
        });
    }

    private function validateInput(array $input): void
    {
        foreach (['booking_date', 'voucher_date', 'description', 'booking_type', 'net_amount', 'gross_amount'] as $field) {
            if (!isset($input[$field]) || $input[$field] === '') {
                throw new HttpException('Missing required field: ' . $field, 422);
            }
        }
        if (!$this->isDate((string) $input['booking_date']) || !$this->isDate((string) $input['voucher_date'])) {
            throw new HttpException('Invalid booking or voucher date', 422);
        }
        foreach (['performance_date', 'payment_date'] as $field) {
            if (isset($input[$field]) && $input[$field] !== null && !$this->isDate((string) $input[$field])) {
                throw new HttpException('Invalid ' . $field, 422);
            }
        }
        if (!in_array(strtoupper((string) $input['booking_type']), ['INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT'], true)) {
            throw new HttpException('Invalid booking type', 422);
        }
        if (!in_array(strtoupper((string) ($input['status'] ?? 'DRAFT')), ['DRAFT', 'POSTED'], true)) {
            throw new HttpException('Invalid booking status', 422);
        }
        if (strtoupper((string) ($input['status'] ?? 'DRAFT')) === 'POSTED'
            && in_array(strtoupper((string) $input['booking_type']), ['INCOME', 'EXPENSE'], true)
            && ($input['payment_date'] ?? null) === null) {
            throw new HttpException('Posted income and expense bookings require a payment date', 422);
        }
    }

    private function normalizeEntries(array $input, string $currency): array
    {
        $rawEntries = $input['entries'] ?? [];
        if (!is_array($rawEntries) || $rawEntries === []) {
            $accountId = (int) ($input['account_id'] ?? 0);
            $categoryId = (int) ($input['eur_category_id'] ?? 0);
            if ($accountId <= 0 || $categoryId <= 0) {
                throw new HttpException('An account, EÜR category and booking entry are required', 422);
            }
            $rawEntries = [[
                'account_id' => $accountId,
                'side' => strtoupper((string) $input['booking_type']) === 'INCOME' ? 'CREDIT' : 'DEBIT',
                'amount' => $input['gross_amount'],
                'tax_key_id' => $input['tax_key_id'] ?? null,
                'eur_category_id' => $categoryId,
            ]];
        }
        $entries = [];
        foreach ($rawEntries as $entry) {
            if (!is_array($entry)) {
                throw new HttpException('Invalid booking entry', 422);
            }
            $amount = Money::fromDecimal($entry['amount'] ?? '', $currency);
            $side = strtoupper((string) ($entry['side'] ?? ''));
            if ($amount->minorUnits <= 0 || (int) ($entry['account_id'] ?? 0) <= 0
                || !in_array($side, ['DEBIT', 'CREDIT'], true)) {
                throw new HttpException('Invalid booking entry', 422);
            }
            $entries[] = [
                'account_id' => (int) $entry['account_id'],
                'side' => $side,
                'amount' => $amount->decimal(),
                'tax_key_id' => isset($entry['tax_key_id']) ? (int) $entry['tax_key_id'] : null,
                'eur_category_id' => isset($entry['eur_category_id']) ? (int) $entry['eur_category_id'] : null,
                'description' => isset($entry['description']) ? (string) $entry['description'] : null,
            ];
        }
        $debit = 0;
        $credit = 0;
        foreach ($entries as $entry) {
            $amount = Money::fromDecimal($entry['amount'], $currency)->minorUnits;
            $entry['side'] === 'DEBIT' ? $debit += $amount : $credit += $amount;
        }
        $gross = Money::fromDecimal($input['gross_amount'], $currency)->minorUnits;
        if (in_array(strtoupper((string) $input['booking_type']), ['INCOME', 'EXPENSE'], true)) {
            if ($debit + $credit !== $gross) {
                throw new HttpException('EÜR booking entries must equal the gross amount', 422);
            }
        } elseif ($debit !== $credit) {
            throw new HttpException('Debit and credit totals must balance', 422);
        }
        return $entries;
    }

    private function isDate(string $date): bool
    {
        $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
        return $parsed !== false && $parsed->format('Y-m-d') === $date;
    }

    private function validateVatRegime(array $period, Money $taxAmount): void
    {
        $chart = $this->catalog->findChart((int) $period['chart_of_accounts_id'], AccountingAccessContext::internal('vat-validation'));
        if ($chart === null) {
            throw new HttpException('Accounting chart not found', 409);
        }
        if (((int) ($chart['is_vat_liable'] ?? 1)) === 0 && $taxAmount->minorUnits !== 0) {
            throw new HttpException(
                'VAT amounts are not permitted for a small-business-regulation chart (§ 19 UStG)',
                422
            );
        }
    }

    private function validateInvoiceLink(
        array $input,
        Money $net,
        Money $tax,
        Money $gross,
        AccountingAccessContext $access
    ): void {
        $invoiceLinkId = (int) ($input['invoice_link_id'] ?? 0);
        if ($invoiceLinkId <= 0) {
            return;
        }
        $invoice = $this->invoices->find($invoiceLinkId, $access);
        if ($invoice === null) {
            throw new HttpException('Invalid invoice link', 422);
        }
        if ($this->bookings->hasSettledPaymentBookingForInvoice($invoiceLinkId, $access)) {
            throw new HttpException(
                'This invoice already has a settled payment booking; create a payment reversal instead of a duplicate booking',
                409
            );
        }
        $currency = $net->currency;
        if (strtoupper((string) $invoice['currency_code']) !== $currency) {
            throw new HttpException('Invoice and booking currencies must match', 422);
        }
        if (Money::fromDecimal($invoice['net_amount'], $currency)->minorUnits !== $net->minorUnits
            || Money::fromDecimal($invoice['tax_amount'], $currency)->minorUnits !== $tax->minorUnits
            || Money::fromDecimal($invoice['gross_amount'], $currency)->minorUnits !== $gross->minorUnits) {
            throw new HttpException('Booking amounts do not match the selected invoice voucher', 422);
        }
        if ((string) $input['voucher_date'] !== (string) $invoice['invoice_date']) {
            throw new HttpException('Voucher date does not match the selected invoice', 422);
        }
    }
}
