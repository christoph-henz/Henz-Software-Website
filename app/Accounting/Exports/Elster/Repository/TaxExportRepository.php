<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingRepository;
use PDO;

final class TaxExportRepository extends AccountingRepository
{
    public function profile(int $chartId, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_tax_profiles WHERE chart_of_accounts_id = :chart_id LIMIT 1'
        );
        $statement->execute([':chart_id' => $chartId]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function saveProfile(int $chartId, array $data, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_tax_profiles (
                chart_of_accounts_id, taxpayer_name, legal_form, profit_determination,
                tax_number, vat_id, tax_office, street, postal_code, city, municipality,
                ustva_cycle, trade_tax_allowance, trade_tax_addition_rate,
                municipality_trade_tax_rate, configuration, created_at, updated_at
             ) VALUES (
                :chart_id, :name, :legal_form, :profit, :tax_number, :vat_id, :tax_office,
                :street, :postal_code, :city, :municipality, :cycle, :allowance,
                :addition_rate, :municipality_rate, :configuration, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )
             ON DUPLICATE KEY UPDATE
                taxpayer_name = VALUES(taxpayer_name), legal_form = VALUES(legal_form),
                profit_determination = VALUES(profit_determination), tax_number = VALUES(tax_number),
                vat_id = VALUES(vat_id), tax_office = VALUES(tax_office), street = VALUES(street),
                postal_code = VALUES(postal_code), city = VALUES(city), municipality = VALUES(municipality),
                ustva_cycle = VALUES(ustva_cycle), trade_tax_allowance = VALUES(trade_tax_allowance),
                trade_tax_addition_rate = VALUES(trade_tax_addition_rate),
                municipality_trade_tax_rate = VALUES(municipality_trade_tax_rate),
                configuration = VALUES(configuration), updated_at = CURRENT_TIMESTAMP'
        );
        $statement->execute([
            ':chart_id' => $chartId,
            ':name' => (string) $data['taxpayer_name'],
            ':legal_form' => (string) $data['legal_form'],
            ':profit' => (string) ($data['profit_determination'] ?? 'EUR'),
            ':tax_number' => $data['tax_number'] ?? null,
            ':vat_id' => $data['vat_id'] ?? null,
            ':tax_office' => $data['tax_office'] ?? null,
            ':street' => $data['street'] ?? null,
            ':postal_code' => $data['postal_code'] ?? null,
            ':city' => $data['city'] ?? null,
            ':municipality' => $data['municipality'] ?? null,
            ':cycle' => (string) ($data['ustva_cycle'] ?? 'NONE'),
            ':allowance' => $data['trade_tax_allowance'] ?? null,
            ':addition_rate' => $data['trade_tax_addition_rate'] ?? null,
            ':municipality_rate' => $data['municipality_trade_tax_rate'] ?? null,
            ':configuration' => json_encode($data['configuration'] ?? [], JSON_UNESCAPED_UNICODE),
        ]);
        $profile = $this->profile($chartId, $access);
        return (int) ($profile['id'] ?? 0);
    }

    public function formVersions(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT * FROM accounting_tax_form_versions ORDER BY tax_year DESC, tax_type'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function activeVersion(string $type, int $year, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_tax_form_versions
             WHERE tax_type = :type AND tax_year = :year AND is_active = TRUE
             ORDER BY id DESC LIMIT 1'
        );
        $statement->execute([':type' => $type, ':year' => $year]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function all(AccountingAccessContext $access): array
    {
        $this->requireView($access);
        return $this->pdo()->query(
            'SELECT e.*, c.code AS chart_code, c.name AS chart_name
             FROM accounting_tax_exports e
             INNER JOIN accounting_chart_of_accounts c ON c.id = e.chart_of_accounts_id
             ORDER BY e.created_at DESC, e.id DESC'
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    public function find(int $id, AccountingAccessContext $access): ?array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_tax_exports WHERE id = :id LIMIT 1'
        );
        $statement->execute([':id' => $id]);
        $row = $statement->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    }

    public function createExport(array $data, array $validations, AccountingAccessContext $access): int
    {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_tax_exports (
                chart_of_accounts_id, tax_type, tax_year, period_from, period_to, export_format,
                schema_version, form_version, data_basis, is_official_format, status, file_path,
                checksum_sha256, source_snapshot, warnings_count, errors_count, created_by,
                created_at, updated_at
             ) VALUES (
                :chart_id, :type, :year, :from, :to, :format, :schema, :form_version,
                :basis, :official, :status, :path, :checksum, :snapshot, :warnings,
                :errors, :user_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             )'
        );
        $statement->execute([
            ':chart_id' => $data['chart_of_accounts_id'],
            ':type' => $data['tax_type'],
            ':year' => $data['tax_year'],
            ':from' => $data['period_from'],
            ':to' => $data['period_to'],
            ':format' => $data['export_format'],
            ':schema' => $data['schema_version'] ?? null,
            ':form_version' => $data['form_version'] ?? null,
            ':basis' => $data['data_basis'] ?? 'posted_payment_flows',
            ':official' => $data['is_official_format'] ?? 0,
            ':status' => $data['status'],
            ':path' => $data['file_path'] ?? null,
            ':checksum' => $data['checksum_sha256'] ?? null,
            ':snapshot' => json_encode($data['source_snapshot'] ?? [], JSON_UNESCAPED_UNICODE),
            ':warnings' => $data['warnings_count'] ?? 0,
            ':errors' => $data['errors_count'] ?? 0,
            ':user_id' => $access->userId,
        ]);
        $exportId = (int) $this->pdo()->lastInsertId();
        if ($validations !== []) {
            $this->insertValidations($exportId, $validations, $access);
        }
        return $exportId;
    }

    public function validations(int $exportId, AccountingAccessContext $access): array
    {
        $this->requireView($access);
        $statement = $this->pdo()->prepare(
            'SELECT * FROM accounting_tax_export_validations
             WHERE export_id = :export_id ORDER BY
                CASE severity WHEN "ERROR" THEN 0 WHEN "WARNING" THEN 1 ELSE 2 END, id'
        );
        $statement->execute([':export_id' => $exportId]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }

    private function insertValidations(
        int $exportId,
        array $validations,
        AccountingAccessContext $access
    ): void {
        $this->requireManage($access);
        $statement = $this->pdo()->prepare(
            'INSERT INTO accounting_tax_export_validations (
                export_id, validation_type, severity, error_code, message,
                field_reference, source_reference, created_at
             ) VALUES (
                :export_id, :type, :severity, :code, :message,
                :field, :source, CURRENT_TIMESTAMP
             )'
        );
        foreach ($validations as $validation) {
            $statement->execute([
                ':export_id' => $exportId,
                ':type' => $validation['validation_type'] ?? 'COMPLETENESS',
                ':severity' => $validation['severity'] ?? 'INFO',
                ':code' => $validation['error_code'] ?? 'UNSPECIFIED',
                ':message' => mb_substr((string) ($validation['message'] ?? ''), 0, 1000),
                ':field' => $validation['field_reference'] ?? null,
                ':source' => $validation['source_reference'] ?? null,
            ]);
        }
    }
}
