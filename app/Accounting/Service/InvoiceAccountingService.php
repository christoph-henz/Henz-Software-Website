<?php

declare(strict_types=1);

namespace App\Accounting\Service;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Domain\Money;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\InvoiceLinkRepository;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;
use App\Services\InvoicePdfService;
use PDO;

final class InvoiceAccountingService
{
    private const INACTIVE_STATUSES = ['cancelled', 'canceled', 'void', 'voided', 'retracted'];

    public function __construct(
        private readonly Database $db,
        private readonly InvoiceLinkRepository $links,
        private readonly AccountingAuditRepository $audit,
        private readonly AccountingCatalogRepository $catalog,
        private readonly InvoicePdfService $invoicePdf,
    ) {
    }

    public function syncOutgoingInvoice(int $invoiceId, ?AccountingAccessContext $access = null): array
    {
        $access ??= AccountingAccessContext::internal('invoice-sync');
        $pdfMeta = $this->ensureInvoicePdf($invoiceId);
        return $this->db->transaction(function () use ($invoiceId, $access, $pdfMeta): array {
            $statement = $this->pdo()->prepare(
                'SELECT i.*, c.name AS counterparty_name, c.company_name
                 FROM invoices i
                 LEFT JOIN clients c ON c.id = i.client_id
                 WHERE i.id = :id LIMIT 1'
            );
            $statement->execute([':id' => $invoiceId]);
            $invoice = $statement->fetch(PDO::FETCH_ASSOC);
            if (!is_array($invoice)) {
                throw new HttpException('Invoice not found', 404);
            }
            if (trim((string) ($invoice['pdf_path'] ?? '')) === '' && $pdfMeta !== []) {
                $invoice['pdf_path'] = $pdfMeta['relative_path'];
            }

            $sourceReference = 'invoice:' . $invoiceId;
            $existing = $this->links->findBySource('outgoing_invoice', $sourceReference, $access);
            $gross = (string) ($invoice['total_amount'] ?? '0.00');
            $net = (string) ($invoice['sub_total_amount'] ?? $gross);
            $discount = (string) ($invoice['discount_amount'] ?? '0.00');
            $tax = (string) ($invoice['vat_amount'] ?? '0.00');
            $currency = strtoupper((string) ($invoice['currency_code'] ?? 'EUR'));
            $this->validateVatRegime((string) $invoice['invoice_date'], $tax, $currency, $access);
            $expectedGross = Money::fromDecimal(
                Money::fromDecimal($net, $currency)->subtract(Money::fromDecimal($discount, $currency))->decimal(),
                $currency
            )->add(Money::fromDecimal($tax, $currency));
            if ($expectedGross->minorUnits !== Money::fromDecimal($gross, $currency)->minorUnits) {
                throw new HttpException('Invoice net, tax and gross amounts are inconsistent', 409);
            }
            if ($existing !== null) {
                $posted = $this->hasPostedBooking((int) $existing['id']);
                $changed = $gross !== (string) $existing['gross_amount']
                    || (string) $invoice['invoice_date'] !== (string) $existing['invoice_date'];
                if ($posted && $changed) {
                    $this->links->markFailed(
                        'outgoing_invoice',
                        $sourceReference,
                        'Invoice changed after a related payment was posted; create a correction invoice.',
                        $access
                    );
                    throw new HttpException('Posted invoice cannot be silently changed', 409);
                }
            }

            $items = $this->pdo()->prepare(
                'SELECT id, item_type, description, quantity, unit_price, line_total, sort_order
                 FROM invoice_items WHERE invoice_id = :id ORDER BY sort_order, id'
            );
            $items->execute([':id' => $invoiceId]);
            $status = strtolower((string) ($invoice['status'] ?? 'created'));
            $linkId = $this->links->upsert([
                'source_type' => 'outgoing_invoice',
                'source_reference' => $sourceReference,
                'source_id' => $invoiceId,
                'invoice_direction' => 'OUTGOING',
                'invoice_number' => (string) ($invoice['invoice_number'] ?? $invoiceId),
                'invoice_date' => (string) $invoice['invoice_date'],
                'due_date' => (string) ($invoice['due_date'] ?? $invoice['invoice_date']),
                'counterparty_name' => (string) ($invoice['company_name'] ?? $invoice['counterparty_name'] ?? ''),
                'net_amount' => Money::fromDecimal($net, (string) ($invoice['currency_code'] ?? 'EUR'))
                    ->subtract(Money::fromDecimal($discount, (string) ($invoice['currency_code'] ?? 'EUR')))
                    ->decimal(),
                'tax_amount' => $tax,
                'gross_amount' => $gross,
                'currency_code' => $currency,
                'status' => in_array($status, self::INACTIVE_STATUSES, true) ? 'CANCELLED' : 'OPEN',
                'payment_status' => $existing['payment_status'] ?? 'OPEN',
                'open_amount' => $existing['open_amount'] ?? $gross,
                'invoice_snapshot' => [
                    'invoice' => $invoice,
                    'items' => $items->fetchAll(PDO::FETCH_ASSOC),
                ],
                'sync_status' => 'SYNCED',
                'account_id' => $existing['account_id'] ?? null,
                'eur_category_id' => $existing['eur_category_id'] ?? null,
                'tax_account_id' => $existing['tax_account_id'] ?? null,
                'tax_eur_category_id' => $existing['tax_eur_category_id'] ?? null,
            ], $access);
            $link = $this->links->find($linkId, $access);
            $voucher = $this->syncInvoiceVoucher($invoice, $access);
            $this->audit->log('invoice_link', $linkId, $existing === null ? 'synced' : 'resynced', $existing, $link, $access);
            if ($voucher !== null) {
                $this->audit->log('voucher', (int) $voucher['id'], 'invoice_synced', null, $voucher, $access);
            }
            return $link ?? [];
        });
    }

    /**
     * @return array{processed:int,imported:int,unchanged:int,failed:int,results:list<array<string,mixed>>}
     */
    public function syncAllOutgoingInvoices(AccountingAccessContext $access): array
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        $statement = $this->pdo()->query(
            'SELECT id, invoice_number FROM invoices ORDER BY invoice_date, id'
        );
        $invoiceRows = $statement->fetchAll(PDO::FETCH_ASSOC);
        $results = [];
        $imported = 0;
        $unchanged = 0;
        $failed = 0;
        foreach ($invoiceRows as $invoice) {
            $invoiceId = (int) $invoice['id'];
            try {
                $existing = $this->links->findBySource(
                    'outgoing_invoice',
                    'invoice:' . $invoiceId,
                    $access
                );
                $this->syncOutgoingInvoice($invoiceId, $access);
                $results[] = [
                    'invoice_id' => $invoiceId,
                    'invoice_number' => (string) ($invoice['invoice_number'] ?? $invoiceId),
                    'status' => $existing === null ? 'imported' : 'updated',
                ];
                if ($existing === null) {
                    $imported++;
                } else {
                    $unchanged++;
                }
            } catch (\Throwable $exception) {
                $failed++;
                $results[] = [
                    'invoice_id' => $invoiceId,
                    'invoice_number' => (string) ($invoice['invoice_number'] ?? $invoiceId),
                    'status' => 'failed',
                    'message' => $exception->getMessage(),
                ];
            }
        }
        return [
            'processed' => count($invoiceRows),
            'imported' => $imported,
            'unchanged' => $unchanged,
            'failed' => $failed,
            'results' => $results,
        ];
    }

    public function registerIncoming(array $input, ?AccountingAccessContext $access = null): array
    {
        $access ??= AccountingAccessContext::internal('invoice-import');
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
        foreach (['source_reference', 'invoice_number', 'invoice_date', 'due_date', 'gross_amount'] as $field) {
            if (!isset($input[$field]) || trim((string) $input[$field]) === '') {
                throw new HttpException('Missing required field: ' . $field, 422);
            }
        }
        $sourceReference = trim((string) $input['source_reference']);
        $currency = strtoupper((string) ($input['currency_code'] ?? 'EUR'));
        $netAmount = Money::fromDecimal($input['net_amount'] ?? $input['gross_amount'], $currency);
        $taxAmount = Money::fromDecimal($input['tax_amount'] ?? '0.00', $currency);
        $grossAmount = Money::fromDecimal($input['gross_amount'], $currency);
        $this->validateVatRegime((string) $input['invoice_date'], $taxAmount->decimal(), $currency, $access);
        if ($netAmount->add($taxAmount)->minorUnits !== $grossAmount->minorUnits) {
            throw new HttpException('Invoice net, tax and gross amounts are inconsistent', 422);
        }
        $accountId = $this->optionalPositiveReference($input['account_id'] ?? null);
        $categoryId = $this->optionalPositiveReference($input['eur_category_id'] ?? null);
        $taxAccountId = $this->optionalPositiveReference($input['tax_account_id'] ?? null);
        $taxCategoryId = $this->optionalPositiveReference($input['tax_eur_category_id'] ?? null);
        $this->validateClassification(
            $accountId,
            $categoryId,
            $taxAccountId,
            $taxCategoryId,
            $access
        );
        $existing = $this->links->findBySource('incoming_invoice', $sourceReference, $access);
        if ($existing !== null && $this->hasPostedBooking((int) $existing['id'])) {
            $changed = (string) $input['gross_amount'] !== (string) $existing['gross_amount']
                || (string) $input['invoice_date'] !== (string) $existing['invoice_date'];
            if ($changed) {
                $this->links->markFailed(
                    'incoming_invoice',
                    $sourceReference,
                    'Invoice changed after a related payment was posted; create a correction invoice.',
                    $access
                );
                throw new HttpException('Posted invoice cannot be silently changed', 409);
            }
            return $existing;
        }
        $linkId = $this->links->upsert([
            'source_type' => 'incoming_invoice',
            'source_reference' => $sourceReference,
            'source_id' => $input['source_id'] ?? null,
            'invoice_direction' => 'INCOMING',
            'invoice_number' => (string) $input['invoice_number'],
            'invoice_date' => (string) $input['invoice_date'],
            'due_date' => (string) $input['due_date'],
            'counterparty_name' => $input['counterparty_name'] ?? null,
            'net_amount' => $netAmount->decimal(),
            'tax_amount' => $taxAmount->decimal(),
            'gross_amount' => $grossAmount->decimal(),
            'currency_code' => $currency,
            'status' => 'OPEN',
            'payment_status' => 'OPEN',
            'open_amount' => $grossAmount->decimal(),
            'account_id' => $accountId,
            'eur_category_id' => $categoryId,
            'tax_account_id' => $taxAccountId,
            'tax_eur_category_id' => $taxCategoryId,
            'invoice_snapshot' => $input,
            'sync_status' => 'SYNCED',
        ], $access);
        $link = $this->links->find($linkId, $access);
        $this->audit->log('invoice_link', $linkId, 'incoming_registered', null, $link, $access);
        return $link ?? [];
    }

    private function hasPostedBooking(int $linkId): bool
    {
        $statement = $this->pdo()->prepare(
            'SELECT 1 FROM accounting_bookings
             WHERE invoice_link_id = :id AND status = "POSTED" LIMIT 1'
        );
        $statement->execute([':id' => $linkId]);
        return $statement->fetchColumn() !== false;
    }

    private function syncInvoiceVoucher(array $invoice, AccountingAccessContext $access): ?array
    {
        $relativePath = trim((string) ($invoice['pdf_path'] ?? ''));
        if ($relativePath === '') {
            return null;
        }
        $absolutePath = realpath($this->invoicePdfAbsolutePath($relativePath));
        $storedPath = $absolutePath !== false
            ? 'storage/media/' . ltrim(str_replace('\\', '/', substr(
                $absolutePath,
                strlen(realpath(base_path('storage/media'))) + 1
            )), '/')
            : '';
        $storageRoot = realpath(base_path('storage/media'));
        if ($absolutePath === false || $storageRoot === false
            || !str_starts_with($absolutePath, $storageRoot . DIRECTORY_SEPARATOR)
            || !is_file($absolutePath)) {
            throw new HttpException('Invoice PDF file is not available', 409);
        }
        $invoiceId = (int) $invoice['id'];
        $payload = [
            'reference' => (string) ($invoice['invoice_number'] ?? $invoiceId),
            'voucher_date' => (string) $invoice['invoice_date'],
            'file_path' => $storedPath,
            'mime_type' => 'application/pdf',
            'file_size' => (int) filesize($absolutePath),
            'checksum_sha256' => hash_file('sha256', $absolutePath),
            'source_type' => 'outgoing_invoice',
            'source_id' => $invoiceId,
        ];
        $existing = $this->catalog->findVoucherBySource('outgoing_invoice', $invoiceId, $access);
        if ($existing !== null) {
            $this->catalog->updateVoucher((int) $existing['id'], $payload, $access);
            return $this->catalog->findVoucher((int) $existing['id'], $access);
        }
        $voucherId = $this->catalog->createVoucher($payload, $access);
        return $this->catalog->findVoucher($voucherId, $access);
    }

    private function pdo(): PDO
    {
        return $this->db->connection();
    }

    /** @return array{relative_path:string,mime_type:string,file_size:int,sha256:string,generated_at:string}|array{} */
    private function ensureInvoicePdf(int $invoiceId): array
    {
        $statement = $this->pdo()->prepare('SELECT * FROM invoices WHERE id = :id LIMIT 1');
        $statement->execute([':id' => $invoiceId]);
        $invoice = $statement->fetch(PDO::FETCH_ASSOC);
        if (!is_array($invoice)) {
            throw new HttpException('Invoice not found', 404);
        }
        $relativePath = trim((string) ($invoice['pdf_path'] ?? ''));
        if ($relativePath !== '' && $this->invoicePdfAbsolutePath($relativePath) !== '') {
            return [];
        }
        $meta = $this->invoicePdf->generateForInvoice($invoiceId);
        $updates = [];
        foreach ([
            'pdf_path' => $meta['relative_path'],
            'pdf_mime_type' => $meta['mime_type'],
            'pdf_file_size' => $meta['file_size'],
            'pdf_sha256' => $meta['sha256'],
            'pdf_generated_at' => $meta['generated_at'],
        ] as $column => $value) {
            if (array_key_exists($column, $invoice)) {
                $updates[$column] = $value;
            }
        }
        if ($updates !== []) {
            db('invoices')->where('id', $invoiceId)->update($updates);
        }
        return $meta;
    }

    private function invoicePdfAbsolutePath(string $relativePath): string
    {
        $normalized = ltrim(trim($relativePath), '/\\');
        foreach ([
            base_path('storage/media/' . $normalized),
            base_path('storage/media/invoices/' . $normalized),
        ] as $candidate) {
            if (is_file($candidate)) {
                return $candidate;
            }
        }
        return '';
    }

    private function validateVatRegime(
        string $date,
        string $taxAmount,
        string $currency,
        AccountingAccessContext $access
    ): void {
        $period = $this->catalog->periodForDate($date, $access);
        if ($period === null) {
            return;
        }
        $chart = $this->catalog->findChart((int) $period['chart_of_accounts_id'], $access);
        if ($chart !== null && (int) ($chart['is_vat_liable'] ?? 1) === 0
            && Money::fromDecimal($taxAmount, $currency)->minorUnits !== 0) {
            throw new HttpException(
                'VAT invoices cannot be linked to a small-business-regulation chart (§ 19 UStG)',
                422
            );
        }
    }

    private function optionalPositiveReference(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }
        $id = filter_var($value, FILTER_VALIDATE_INT);
        if ($id === false || $id <= 0) {
            return null;
        }
        return $id;
    }

    private function validateClassification(
        ?int $accountId,
        ?int $categoryId,
        ?int $taxAccountId,
        ?int $taxCategoryId,
        AccountingAccessContext $access
    ): void {
        foreach (array_filter([$accountId, $taxAccountId]) as $id) {
            if ($this->catalog->findAccount($id, $access) === null) {
                throw new HttpException('Invalid accounting account ID: ' . $id, 422);
            }
        }
        foreach (array_filter([$categoryId, $taxCategoryId]) as $id) {
            if ($this->catalog->findEurCategory($id, $access) === null) {
                throw new HttpException('Invalid EÜR category ID: ' . $id, 422);
            }
        }
    }
}
