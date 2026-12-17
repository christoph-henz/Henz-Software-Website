<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use PDO;

final class PaymentRepository extends AccountingRepository
{
    public function all(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $rows = $this->pdo()->query(
            'SELECT * FROM accounting_payments ORDER BY payment_date DESC, id DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
        $allocations = $this->pdo()->prepare(
            'SELECT * FROM accounting_payment_allocations WHERE payment_id = :id ORDER BY id'
        );
        foreach ($rows as &$row) {
            $allocations->execute([':id' => $row['id']]);
            $row['allocations'] = $allocations->fetchAll(PDO::FETCH_ASSOC);
        }
        unset($row);
        return $rows;
    }

    public function findByReference(string $reference, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_payments WHERE source_reference = :reference LIMIT 1'
        );
        $statement->execute([':reference' => $reference]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if (!is_array($row)) {
            return null;
        }
        $allocations = $this->pdo()->prepare(
            'SELECT * FROM accounting_payment_allocations WHERE payment_id = :id ORDER BY id'
        );
        $allocations->execute([':id' => $row['id']]);
        $row['allocations'] = $allocations->fetchAll(PDO::FETCH_ASSOC);
        return $row;
    }

    public function find(int $id, AccountingAccessContext $access, bool $lock = false): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_payments WHERE id = :id'
            . ($lock && $this->pdo()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : '')
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        if (!is_array($row)) {
            return null;
        }
        $allocations = $this->pdo()->prepare(
            'SELECT * FROM accounting_payment_allocations WHERE payment_id = :id ORDER BY id'
        );
        $allocations->execute([':id' => $id]);
        $row['allocations'] = $allocations->fetchAll(PDO::FETCH_ASSOC);
        return $row;
    }

    public function updateStatus(int $id, string $status, AccountingAccessContext $access): void
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'UPDATE accounting_payments SET status = :status, updated_at = :updated_at WHERE id = :id'
        );
        $statement->execute([
            ':id' => $id,
            ':status' => $status,
            ':updated_at' => $this->now(),
        ]);
    }

    public function insert(array $data, array $allocations, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_payments
                (source_reference, external_reference, payment_date, amount, currency_code,
                 direction, payment_method, status, metadata, created_by, created_at, updated_at)
             VALUES (:source_reference, :external, :date, :amount, :currency, :direction,
                     :method, :status, :metadata, :user, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)'
        );
        $now = $this->now();
        $statement->execute([
            ':source_reference' => $data['source_reference'],
            ':external' => $data['external_reference'] ?? null,
            ':date' => $data['payment_date'],
            ':amount' => $data['amount'],
            ':currency' => $data['currency_code'],
            ':direction' => $data['direction'],
            ':method' => $data['payment_method'] ?? 'manual',
            ':status' => $data['status'] ?? 'SETTLED',
            ':metadata' => json_encode($data['metadata'] ?? [], JSON_UNESCAPED_UNICODE),
            ':user' => $access->userId,
        ]);
        $paymentId = (int) $this->pdo()->lastInsertId();
        $allocation = $this->pdo()->prepare(
            'INSERT INTO accounting_payment_allocations
                (payment_id, invoice_link_id, amount, currency_code, created_at)
             VALUES (:payment_id, :invoice_id, :amount, :currency, :now)'
        );
        foreach ($allocations as $row) {
            $allocation->execute([
                ':payment_id' => $paymentId,
                ':invoice_id' => $row['invoice_link_id'],
                ':amount' => $row['amount'],
                ':currency' => $data['currency_code'],
                ':now' => $now,
            ]);
        }
        return $paymentId;
    }
}
