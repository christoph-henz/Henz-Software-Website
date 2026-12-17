<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;

final class AssetAcquisitionRepository extends AccountingRepository
{
    public function create(array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_asset_acquisitions (
                asset_id, acquisition_date, description, amount_net, deductible_input_tax,
                non_deductible_input_tax, incidental_costs, discount, capitalizable_amount,
                invoice_link_id, voucher_id, booking_id, source_reference, created_by, created_at
             ) VALUES (
                :asset_id, :date, :description, :net, :deductible_tax, :non_deductible_tax,
                :incidental, :discount, :capitalizable, :invoice_id, :voucher_id, :booking_id,
                :source, :user_id, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':asset_id' => $data['asset_id'],
            ':date' => $data['acquisition_date'],
            ':description' => $data['description'],
            ':net' => $data['amount_net'],
            ':deductible_tax' => $data['deductible_input_tax'] ?? '0.00',
            ':non_deductible_tax' => $data['non_deductible_input_tax'] ?? '0.00',
            ':incidental' => $data['incidental_costs'] ?? '0.00',
            ':discount' => $data['discount'] ?? '0.00',
            ':capitalizable' => $data['capitalizable_amount'],
            ':invoice_id' => $data['invoice_link_id'] ?? null,
            ':voucher_id' => $data['voucher_id'] ?? null,
            ':booking_id' => $data['booking_id'] ?? null,
            ':source' => $data['source_reference'] ?? null,
            ':user_id' => $access->userId,
        ]);
        return (int) $this->pdo()->lastInsertId();
    }
}
