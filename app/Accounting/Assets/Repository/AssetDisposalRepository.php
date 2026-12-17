<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;

final class AssetDisposalRepository extends AccountingRepository
{
    public function create(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_disposals (
                asset_id, disposal_type, disposal_date, disposal_proceeds, book_value,
                final_depreciation_amount, gain_loss_amount, tax_amount, booking_id, notes,
                created_by, created_at
             ) VALUES (
                :asset_id, :type, :date, :proceeds, :book_value, :final_depreciation,
                :gain_loss, :tax, :booking_id, :notes, :user_id, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':asset_id' => $data['asset_id'],
            ':type' => $data['disposal_type'],
            ':date' => $data['disposal_date'],
            ':proceeds' => $data['disposal_proceeds'],
            ':book_value' => $data['book_value'],
            ':final_depreciation' => $data['final_depreciation_amount'],
            ':gain_loss' => $data['gain_loss_amount'],
            ':tax' => $data['tax_amount'] ?? '0.00',
            ':booking_id' => $data['booking_id'] ?? null,
            ':notes' => $data['notes'] ?? null,
            ':user_id' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }
}
