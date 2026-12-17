<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use PDO;

final class InvoiceLinkRepository extends AccountingRepository
{
    public function findBySource(string $type, string $reference, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_invoice_links WHERE source_type = :type AND source_reference = :reference LIMIT 1'
        );
        $statement->execute([':type' => $type, ':reference' => $reference]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function find(int $id, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_invoice_links WHERE id = :id'
            . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function all(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_invoice_links ORDER BY invoice_date DESC, id DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function classify(
        int $id,
        ?int $accountId,
        ?int $eurCategoryId,
        ?int $taxAccountId,
        ?int $taxEurCategoryId,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_invoice_links
             SET account_id = :account_id, eur_category_id = :category_id,
                 tax_account_id = :tax_account_id, tax_eur_category_id = :tax_category_id,
                 updated_at = :updated_at
             WHERE id = :id'
        );
        $statement->execute([
            ':id' => $id,
            ':account_id' => $accountId,
            ':category_id' => $eurCategoryId,
            ':tax_account_id' => $taxAccountId,
            ':tax_category_id' => $taxEurCategoryId,
            ':updated_at' => $this->now(),
        ]);
    }

    public function upsert(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_invoice_links (
                source_type, source_reference, source_id, invoice_direction, invoice_number,
                invoice_date, due_date, counterparty_name, net_amount, tax_amount, gross_amount,
                currency_code, status, payment_status, open_amount, account_id, eur_category_id,
                tax_account_id, tax_eur_category_id, invoice_snapshot, sync_status, sync_error,
                created_at, updated_at
             ) VALUES (
                :source_type, :reference, :source_id, :direction, :number, :invoice_date, :due_date,
                :counterparty, :net, :tax, :gross, :currency, :status, :payment_status, :open,
                :account_id, :category_id, :tax_account_id, :tax_category_id,
                :snapshot, :sync_status, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )
             ON DUPLICATE KEY UPDATE
                source_id = VALUES(source_id), invoice_number = VALUES(invoice_number),
                invoice_date = VALUES(invoice_date), due_date = VALUES(due_date),
                counterparty_name = VALUES(counterparty_name), net_amount = VALUES(net_amount),
                tax_amount = VALUES(tax_amount), gross_amount = VALUES(gross_amount),
                currency_code = VALUES(currency_code), status = VALUES(status),
                account_id = VALUES(account_id), eur_category_id = VALUES(eur_category_id),
                tax_account_id = VALUES(tax_account_id),
                tax_eur_category_id = VALUES(tax_eur_category_id),
                open_amount = IF(payment_status = "OPEN", VALUES(open_amount), open_amount),
                invoice_snapshot = VALUES(invoice_snapshot), sync_status = VALUES(sync_status),
                sync_error = NULL, updated_at = VALUES(updated_at)'
        );
        $statement->execute([
            ':source_type' => $data['source_type'],
            ':reference' => $data['source_reference'],
            ':source_id' => self::nullablePositiveId($data['source_id'] ?? null),
            ':direction' => $data['invoice_direction'],
            ':number' => $data['invoice_number'],
            ':invoice_date' => $data['invoice_date'],
            ':due_date' => $data['due_date'],
            ':counterparty' => $data['counterparty_name'] ?? null,
            ':net' => $data['net_amount'],
            ':tax' => $data['tax_amount'],
            ':gross' => $data['gross_amount'],
            ':currency' => $data['currency_code'],
            ':status' => $data['status'],
            ':payment_status' => $data['payment_status'] ?? 'OPEN',
            ':open' => $data['open_amount'],
            ':account_id' => self::nullablePositiveId($data['account_id'] ?? null),
            ':category_id' => self::nullablePositiveId($data['eur_category_id'] ?? null),
            ':tax_account_id' => self::nullablePositiveId($data['tax_account_id'] ?? null),
            ':tax_category_id' => self::nullablePositiveId($data['tax_eur_category_id'] ?? null),
            ':snapshot' => json_encode($data['invoice_snapshot'] ?? [], JSON_UNESCAPED_UNICODE),
            ':sync_status' => $data['sync_status'] ?? 'SYNCED',
        ]);
        $found = $this->findBySource($data['source_type'], $data['source_reference'], $access);
        return (int) ($found['id'] ?? 0);
    }

    private static function nullablePositiveId(mixed $value): ?int
    {
        $id = filter_var($value, FILTER_VALIDATE_INT);
        return $id !== false && $id > 0 ? $id : null;
    }

    public function markPaymentState(
        int $id,
        string $openAmount,
        string $status,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_invoice_links
             SET open_amount = :open, payment_status = :status, updated_at = :updated_at
             WHERE id = :id'
        );
        $statement->execute([
            ':open' => $openAmount,
            ':status' => $status,
            ':id' => $id,
            ':updated_at' => $this->now(),
        ]);
    }

    public function retryable(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_invoice_links WHERE sync_status = "FAILED" ORDER BY updated_at'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function markFailed(string $type, string $reference, string $error, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_invoice_links
             SET sync_status = "FAILED", sync_error = :error, updated_at = :updated_at
             WHERE source_type = :type AND source_reference = :reference'
        );
        $statement->execute([
            ':error' => mb_substr($error, 0, 1000),
            ':type' => $type,
            ':reference' => $reference,
            ':updated_at' => $this->now(),
        ]);
    }
}
