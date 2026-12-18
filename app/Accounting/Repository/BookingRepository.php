<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use PDO;

final class BookingRepository extends AccountingRepository
{
    public function all(AccountingAccessContext $access, ?string $from = null, ?string $to = null): array
    {
        $this->requireView($access);
        $sql = 'SELECT b.*, p.year AS period_year, v.reference AS voucher_reference
                FROM accounting_bookings b
                INNER JOIN accounting_periods p ON p.id = b.period_id
                LEFT JOIN accounting_vouchers v ON v.id = b.voucher_id';
        $where = [];
        $bindings = [];
        if ($from !== null) {
            $where[] = 'b.booking_date >= :from';
            $bindings[':from'] = $from;
        }
        if ($to !== null) {
            $where[] = 'b.booking_date <= :to';
            $bindings[':to'] = $to;
        }
        if ($where !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY b.booking_date DESC, b.id DESC';
        $statement = $this->pdo()->prepare($sql);
        $statement->execute($bindings);
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        $entries = $this->pdo()->prepare(
            'SELECT * FROM accounting_booking_entries WHERE booking_id = :booking_id ORDER BY position, id'
        );
        foreach ($rows as &$row) {
            $entries->execute([':booking_id' => $row['id']]);
            $row['entries'] = $entries->fetchAll(PDO::FETCH_ASSOC);
        }
        unset($row);
        return $rows;
    }

    public function find(int $id, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_bookings WHERE id = :id'
            . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if (!is_array($row)) {
            return null;
        }
        $entries = $this->pdo()->prepare(
            'SELECT * FROM accounting_booking_entries WHERE booking_id = :booking_id ORDER BY position, id'
        );
        $entries->execute([':booking_id' => $id]);
        $row['entries'] = $entries->fetchAll(PDO::FETCH_ASSOC);
        return $row;
    }

    public function findBySource(
        string $sourceType,
        string $sourceReference,
        AccountingAccessContext $access
    ): ?array {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT id, booking_number, status FROM accounting_bookings
             WHERE source_type = :source_type AND source_reference = :source_reference LIMIT 1'
        );
        $statement->execute([
            ':source_type' => $sourceType,
            ':source_reference' => $sourceReference,
        ]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function hasSettledPaymentBookingForInvoice(
        int $invoiceLinkId,
        AccountingAccessContext $access
    ): bool {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT 1
             FROM accounting_bookings b
             INNER JOIN accounting_payments p ON p.id = b.source_id
             WHERE b.invoice_link_id = :invoice_id
               AND b.source_type = "payment"
               AND b.status = "POSTED"
               AND p.status = "SETTLED"
             LIMIT 1'
        );
        $statement->execute([':invoice_id' => $invoiceLinkId]);
        return $statement->fetchColumn() !== false;
    }

    /** @return list<array<string, mixed>> */
    public function postedPaymentBookingsForInvoice(
        int $invoiceLinkId,
        AccountingAccessContext $access
    ): array {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT b.*
             FROM accounting_bookings b
             INNER JOIN accounting_payments p ON p.id = b.source_id
             WHERE b.invoice_link_id = :invoice_id
               AND b.source_type = "payment"
               AND b.status = "POSTED"
               AND p.status = "SETTLED"
             ORDER BY b.payment_date, b.id'
        );
        $statement->execute([':invoice_id' => $invoiceLinkId]);
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        $entries = $this->pdo()->prepare(
            'SELECT * FROM accounting_booking_entries WHERE booking_id = :booking_id ORDER BY position, id'
        );
        foreach ($rows as &$row) {
            $entries->execute([':booking_id' => $row['id']]);
            $row['entries'] = $entries->fetchAll(PDO::FETCH_ASSOC);
        }
        unset($row);
        return $rows;
    }

    public function insert(array $data, array $entries, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_bookings (
                booking_number, booking_date, voucher_date, performance_date, payment_date,
                description, booking_type, status, net_amount, tax_amount, gross_amount,
                currency_code, tax_key_id, account_id, eur_category_id, period_id, voucher_id,
                invoice_link_id, source_type, source_id, source_reference, reverses_booking_id,
                cancellation_reason, created_by, posted_by, posted_at, created_at, updated_at
             ) VALUES (
                :booking_number, :booking_date, :voucher_date, :performance_date, :payment_date,
                :description, :booking_type, :status, :net_amount, :tax_amount, :gross_amount,
                :currency_code, :tax_key_id, :account_id, :eur_category_id, :period_id, :voucher_id,
                :invoice_link_id, :source_type, :source_id, :source_reference, :reverses_booking_id,
                :cancellation_reason, :created_by, :posted_by, :posted_at, :created_at, :updated_at
             )'
        );
        $now = $this->now();
        $statement->execute([
            ':booking_number' => $data['booking_number'],
            ':booking_date' => $data['booking_date'],
            ':voucher_date' => $data['voucher_date'],
            ':performance_date' => $data['performance_date'] ?? null,
            ':payment_date' => $data['payment_date'] ?? null,
            ':description' => $data['description'],
            ':booking_type' => $data['booking_type'],
            ':status' => $data['status'] ?? 'DRAFT',
            ':net_amount' => $data['net_amount'],
            ':tax_amount' => $data['tax_amount'],
            ':gross_amount' => $data['gross_amount'],
            ':currency_code' => $data['currency_code'],
            ':tax_key_id' => $data['tax_key_id'] ?? null,
            ':account_id' => $data['account_id'] ?? null,
            ':eur_category_id' => $data['eur_category_id'] ?? null,
            ':period_id' => $data['period_id'],
            ':voucher_id' => $data['voucher_id'] ?? null,
            ':invoice_link_id' => $data['invoice_link_id'] ?? null,
            ':source_type' => $data['source_type'] ?? 'manual',
            ':source_id' => $data['source_id'] ?? null,
            ':source_reference' => $data['source_reference'] ?? null,
            ':reverses_booking_id' => $data['reverses_booking_id'] ?? null,
            ':cancellation_reason' => $data['cancellation_reason'] ?? null,
            ':created_by' => $access->userId,
            ':posted_by' => ($data['status'] ?? 'DRAFT') === 'POSTED' ? $access->userId : null,
            ':posted_at' => ($data['status'] ?? 'DRAFT') === 'POSTED' ? $now : null,
            ':created_at' => $now,
            ':updated_at' => $now,
        ]);
        $bookingId = (int) $this->pdo()->lastInsertId();
        $entryStatement = $this->pdo()->prepare(
            'INSERT INTO accounting_booking_entries
                (booking_id, position, account_id, side, amount, currency_code, tax_key_id, eur_category_id, description, created_at, updated_at)
             VALUES (:booking_id, :position, :account_id, :side, :amount, :currency, :tax_key_id, :category_id, :description, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        foreach (array_values($entries) as $position => $entry) {
            $entryStatement->execute([
                ':booking_id' => $bookingId,
                ':position' => $position + 1,
                ':account_id' => $entry['account_id'],
                ':side' => $entry['side'],
                ':amount' => $entry['amount'],
                ':currency' => $data['currency_code'],
                ':tax_key_id' => $entry['tax_key_id'] ?? null,
                ':category_id' => $entry['eur_category_id'] ?? null,
                ':description' => $entry['description'] ?? null,
            ]);
        }
        return $bookingId;
    }

    public function updateStatus(int $id, string $status, AccountingAccessContext $access, ?string $reason = null): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_bookings
             SET status = :status, cancellation_reason = :reason, posted_by = :posted_by,
                 posted_at = CASE WHEN :posted_status = "POSTED" THEN CURRENT_TIMESTAMP ELSE posted_at END,
                 updated_at = :updated_at
             WHERE id = :id'
        );
        $statement->execute([
            ':status' => $status,
            ':reason' => $reason,
            ':posted_by' => $status === 'POSTED' ? $access->userId : null,
            ':posted_status' => $status,
            ':id' => $id,
            ':updated_at' => $this->now(),
        ]);
    }

    public function updateDraft(
        int $id,
        array $data,
        array $entries,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_bookings SET
                booking_date = :booking_date, voucher_date = :voucher_date,
                performance_date = :performance_date, payment_date = :payment_date,
                description = :description, booking_type = :booking_type,
                net_amount = :net_amount, tax_amount = :tax_amount, gross_amount = :gross_amount,
                currency_code = :currency_code, tax_key_id = :tax_key_id, account_id = :account_id,
                eur_category_id = :eur_category_id, period_id = :period_id,
                voucher_id = :voucher_id, updated_at = :updated_at
             WHERE id = :id AND status = "DRAFT"'
        );
        $statement->execute([
            ':id' => $id,
            ':booking_date' => $data['booking_date'],
            ':voucher_date' => $data['voucher_date'],
            ':performance_date' => $data['performance_date'] ?? null,
            ':payment_date' => $data['payment_date'] ?? null,
            ':description' => $data['description'],
            ':booking_type' => $data['booking_type'],
            ':net_amount' => $data['net_amount'],
            ':tax_amount' => $data['tax_amount'],
            ':gross_amount' => $data['gross_amount'],
            ':currency_code' => $data['currency_code'],
            ':tax_key_id' => $data['tax_key_id'] ?? null,
            ':account_id' => $data['account_id'] ?? null,
            ':eur_category_id' => $data['eur_category_id'] ?? null,
            ':period_id' => $data['period_id'],
            ':voucher_id' => $data['voucher_id'] ?? null,
            ':updated_at' => $this->now(),
        ]);
        if ($statement->rowCount() === 0) {
            throw new \App\Core\Exceptions\HttpException('Draft booking was not updated', 409);
        }
        $delete = $this->pdo()->prepare('DELETE FROM accounting_booking_entries WHERE booking_id = :id');
        $delete->execute([':id' => $id]);
        $insert = $this->pdo()->prepare(
            'INSERT INTO accounting_booking_entries
                (booking_id, position, account_id, side, amount, currency_code, tax_key_id, eur_category_id, description, created_at, updated_at)
             VALUES (:booking_id, :position, :account_id, :side, :amount, :currency, :tax_key_id, :category_id, :description, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        foreach (array_values($entries) as $position => $entry) {
            $insert->execute([
                ':booking_id' => $id,
                ':position' => $position + 1,
                ':account_id' => $entry['account_id'],
                ':side' => $entry['side'],
                ':amount' => $entry['amount'],
                ':currency' => $data['currency_code'],
                ':tax_key_id' => $entry['tax_key_id'] ?? null,
                ':category_id' => $entry['eur_category_id'] ?? null,
                ':description' => $entry['description'] ?? null,
            ]);
        }
    }

    public function reserveNumber(int $year): string
    {
        $statement = $this->pdo()->prepare(
            'SELECT next_number FROM accounting_booking_sequences WHERE year = :year'
            . ($this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':year' => $year]);
        $next = $statement->fetchColumn();
        if ($next === false) {
            $next = 1;
            $insert = $this->pdo()->prepare(
                'INSERT INTO accounting_booking_sequences (year, next_number, updated_at) VALUES (:year, 2, :now)'
            );
            $insert->execute([':year' => $year, ':now' => $this->now()]);
        } else {
            $update = $this->pdo()->prepare(
                'UPDATE accounting_booking_sequences SET next_number = next_number + 1, updated_at = :now WHERE year = :year'
            );
            $update->execute([':year' => $year, ':now' => $this->now()]);
        }
        return sprintf('%04d-%06d', $year, (int) $next);
    }

    public function eurReport(string $from, string $to, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT c.section, c.code, c.name,
                    SUM(CASE WHEN e.side = "DEBIT" THEN e.amount ELSE 0 END) AS debit_amount,
                    SUM(CASE WHEN e.side = "CREDIT" THEN e.amount ELSE 0 END) AS credit_amount,
                    SUM(CASE WHEN e.side = c.report_side THEN e.amount ELSE -e.amount END) AS eur_amount
             FROM accounting_bookings b
             INNER JOIN accounting_booking_entries e ON e.booking_id = b.id
             INNER JOIN accounting_eur_categories c ON c.id = e.eur_category_id
             WHERE b.status = "POSTED"
               AND b.booking_date BETWEEN :from AND :to
               AND b.payment_date IS NOT NULL
             GROUP BY c.section, c.code, c.name, c.id
             ORDER BY c.section, c.code'
        );
        $statement->execute([':from' => $from, ':to' => $to]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
