<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Services;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Exports\Elster\Repository\TaxExportRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;
use PDO;

final class TaxDataProvider
{
    public function __construct(
        private readonly Database $db,
        private readonly AccountingCatalogRepository $catalog,
        private readonly TaxExportRepository $exports,
    ) {
    }

    /** @return array<string, mixed> */
    public function collect(
        int $chartId,
        int $taxYear,
        string $from,
        string $to,
        string $taxType,
        AccountingAccessContext $access
    ): array {
        if (!$access->canView()) {
            throw new HttpException('Forbidden', 403);
        }
        $chart = $this->catalog->findChart($chartId, $access);
        if ($chart === null) {
            throw new HttpException('Accounting chart not found', 404);
        }
        $profile = $this->exports->profile($chartId, $access);
        $bookings = $this->postedPaymentBookings($chartId, $from, $to);
        $invoiceLinks = $this->invoiceLinks($chartId, $from, $to);
        return [
            'chart' => $chart,
            'profile' => $profile,
            'tax_type' => $taxType,
            'tax_year' => $taxYear,
            'period_from' => $from,
            'period_to' => $to,
            'bookings' => $bookings,
            'invoice_links' => $invoiceLinks,
            'generated_at' => date(DATE_ATOM),
            'data_basis' => 'posted_payment_flows',
            'source_summary' => [
                'booking_ids' => array_map(static fn (array $row): int => (int) $row['id'], $bookings),
                'booking_count' => count($bookings),
                'invoice_link_ids' => array_map(static fn (array $row): int => (int) $row['id'], $invoiceLinks),
            ],
        ];
    }

    private function postedPaymentBookings(int $chartId, string $from, string $to): array
    {
        $statement = $this->db->connection()->prepare(
            'SELECT b.*, p.chart_of_accounts_id
             FROM accounting_bookings b
             INNER JOIN accounting_periods p ON p.id = b.period_id
             WHERE p.chart_of_accounts_id = :chart_id
               AND b.status = "POSTED"
               AND b.payment_date IS NOT NULL
               AND b.payment_date BETWEEN :from AND :to
             ORDER BY b.payment_date, b.id'
        );
        $statement->execute([':chart_id' => $chartId, ':from' => $from, ':to' => $to]);
        $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        $entries = $this->db->connection()->prepare(
            'SELECT e.*, a.account_number, a.name AS account_name, a.account_type,
                    a.account_character, c.code AS eur_code, c.section AS eur_section,
                    c.report_side AS eur_report_side, t.code AS tax_key_code,
                    t.tax_category
             FROM accounting_booking_entries e
             INNER JOIN accounting_accounts a ON a.id = e.account_id
             LEFT JOIN accounting_eur_categories c ON c.id = e.eur_category_id
             LEFT JOIN accounting_tax_keys t ON t.id = e.tax_key_id
             WHERE e.booking_id = :booking_id
             ORDER BY e.position, e.id'
        );
        foreach ($rows as &$row) {
            $entries->execute([':booking_id' => $row['id']]);
            $row['entries'] = $entries->fetchAll(PDO::FETCH_ASSOC);
        }
        unset($row);
        return $rows;
    }

    private function invoiceLinks(int $chartId, string $from, string $to): array
    {
        $statement = $this->db->connection()->prepare(
            'SELECT l.*
             FROM accounting_invoice_links l
             WHERE l.invoice_date BETWEEN :from AND :to
               AND (l.account_id IS NULL OR EXISTS (
                   SELECT 1 FROM accounting_accounts a
                   WHERE a.id = l.account_id AND a.chart_of_accounts_id = :chart_id
               ))
             ORDER BY l.invoice_date, l.id'
        );
        $statement->execute([':chart_id' => $chartId, ':from' => $from, ':to' => $to]);
        return $statement->fetchAll(PDO::FETCH_ASSOC);
    }
}
