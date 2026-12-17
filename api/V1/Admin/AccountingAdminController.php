<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

use App\Accounting\Domain\AccountingAccessContext;
use App\Accounting\Repository\AccountingAuditRepository;
use App\Accounting\Repository\AccountingCatalogRepository;
use App\Accounting\Repository\BookingRepository;
use App\Accounting\Repository\InvoiceLinkRepository;
use App\Accounting\Repository\PaymentRepository;
use App\Accounting\Service\AccountingService;
use App\Accounting\Service\InvoiceAccountingService;
use App\Accounting\Service\PaymentService;
use App\Controllers\Api\BaseApiController;
use App\Core\Exceptions\NotFoundHttpException;
use App\Core\Http\Request;
use App\Core\Http\Response;

final class AccountingAdminController extends BaseApiController
{
    public function __construct(
        private readonly AccountingCatalogRepository $catalog,
        private readonly BookingRepository $bookings,
        private readonly PaymentRepository $payments,
        private readonly InvoiceLinkRepository $invoices,
        private readonly AccountingAuditRepository $audit,
        private readonly AccountingService $accounting,
        private readonly PaymentService $paymentService,
        private readonly InvoiceAccountingService $invoiceAccounting,
    ) {
    }

    public function charts(Request $request): Response
    {
        return $this->ok(['charts' => $this->catalog->charts($this->access($request))]);
    }

    public function createChart(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if (trim((string) ($data['code'] ?? '')) === '' || trim((string) ($data['name'] ?? '')) === '') {
            return $this->fail('Validation failed', 422, [
                'code' => ['required'],
                'name' => ['required'],
            ]);
        }
        $data['vat_regime'] = strtoupper((string) ($data['vat_regime'] ?? 'STANDARD'));
        if (!in_array($data['vat_regime'], ['STANDARD', 'SMALL_BUSINESS'], true)) {
            return $this->fail('Validation failed', 422, ['vat_regime' => ['invalid']]);
        }
        $id = $this->catalog->createChart($data, $access);
        $this->audit->log('chart_of_accounts', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function updateChart(Request $request): Response
    {
        $access = $this->manage($request);
        $id = (int) $request->attribute('id', 0);
        $chart = $this->catalog->findChart($id, $access);
        if ($chart === null) {
            throw new NotFoundHttpException('Chart of accounts not found');
        }
        $data = $request->all();
        $payload = array_intersect_key($data, array_flip(['name', 'version', 'vat_regime', 'is_vat_liable', 'is_active']));
        if (isset($payload['vat_regime'])) {
            $payload['vat_regime'] = strtoupper((string) $payload['vat_regime']);
            if (!in_array($payload['vat_regime'], ['STANDARD', 'SMALL_BUSINESS'], true)) {
                return $this->fail('Validation failed', 422, ['vat_regime' => ['invalid']]);
            }
            if ($payload['vat_regime'] === 'SMALL_BUSINESS') {
                $payload['is_vat_liable'] = 0;
            }
        }
        $this->catalog->updateChart($id, $payload, $access);
        $this->audit->log('chart_of_accounts', $id, 'updated', $chart, array_merge($chart, $payload), $access);
        return $this->ok(['updated' => true]);
    }

    public function accounts(Request $request): Response
    {
        $chartId = $request->query('chart_of_accounts_id');
        return $this->ok(['accounts' => $this->catalog->accounts(
            $this->access($request),
            $chartId === null ? null : (int) $chartId
        )]);
    }

    public function createAccount(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        foreach (['chart_of_accounts_id', 'account_number', 'name'] as $field) {
            if (!isset($data[$field]) || $data[$field] === '') {
                return $this->fail('Validation failed', 422, [$field => ['required']]);
            }
        }
        $id = $this->catalog->createAccount($data, $access);
        $this->audit->log('account', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function updateAccount(Request $request): Response
    {
        $access = $this->manage($request);
        $id = (int) $request->attribute('id', 0);
        $this->catalog->updateAccount($id, $request->all(), $access);
        $this->audit->log('account', $id, 'updated', null, $request->all(), $access);
        return $this->ok(['updated' => true]);
    }

    public function importAccounts(Request $request): Response
    {
        $data = $request->all();
        $rows = $this->accountImportRows($data);
        $count = $this->accounting->importAccounts(
            (int) $request->attribute('id', 0),
            $rows,
            $this->manage($request)
        );
        return $this->ok(['imported' => $count]);
    }

    public function eurCategories(Request $request): Response
    {
        return $this->ok(['categories' => $this->catalog->eurCategories($this->access($request))]);
    }

    public function createEurCategory(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if (isset($data['report_side'])) {
            $data['report_side'] = strtoupper((string) $data['report_side']);
        }
        if (trim((string) ($data['code'] ?? '')) === '' || trim((string) ($data['name'] ?? '')) === ''
            || trim((string) ($data['section'] ?? '')) === ''
            || !in_array(strtoupper((string) ($data['report_side'] ?? '')), ['DEBIT', 'CREDIT'], true)) {
            return $this->fail('Validation failed', 422, ['category' => ['invalid']]);
        }
        $id = $this->catalog->createEurCategory($data, $access);
        $this->audit->log('eur_category', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function taxKeys(Request $request): Response
    {
        return $this->ok(['tax_keys' => $this->catalog->taxKeys($this->access($request))]);
    }

    public function createTaxKey(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if (trim((string) ($data['code'] ?? '')) === '' || trim((string) ($data['name'] ?? '')) === '') {
            return $this->fail('Validation failed', 422, ['tax_key' => ['invalid']]);
        }
        $id = $this->catalog->createTaxKey($data, $access);
        $this->audit->log('tax_key', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function taxRates(Request $request): Response
    {
        return $this->ok(['tax_rates' => $this->catalog->taxRates($this->access($request))]);
    }

    public function createTaxRate(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if ((int) ($data['tax_key_id'] ?? 0) <= 0 || !is_numeric($data['rate_percent'] ?? null)
            || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($data['valid_from'] ?? ''))) {
            return $this->fail('Validation failed', 422, ['tax_rate' => ['invalid']]);
        }
        $id = $this->catalog->createTaxRate($data, $access);
        $this->audit->log('tax_rate', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function periods(Request $request): Response
    {
        return $this->ok(['periods' => $this->catalog->periods($this->access($request))]);
    }

    public function createPeriod(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        $year = (int) ($data['year'] ?? 0);
        $chartId = (int) ($data['chart_of_accounts_id'] ?? 0);
        $startDate = $this->parseSqlDate((string) ($data['start_date'] ?? ''));
        $endDate = $this->parseSqlDate((string) ($data['end_date'] ?? ''));
        if ($year < 1900 || $chartId <= 0 || $startDate === null || $endDate === null) {
            return $this->fail('Validation failed', 422, ['period' => ['invalid']]);
        }
        if ($startDate > $endDate) {
            return $this->fail('Validation failed', 422, [
                'end_date' => ['must_be_after_start_date'],
            ]);
        }
        $data['start_date'] = $startDate->format('Y-m-d');
        $data['end_date'] = $endDate->format('Y-m-d');
        $data['status'] = 'OPEN';
        if ($this->catalog->hasOverlappingPeriod(
            $chartId,
            $data['start_date'],
            $data['end_date'],
            $access
        )) {
            return $this->fail('Period overlaps an existing accounting period', 409, [
                'period' => ['overlaps_existing'],
            ]);
        }
        $id = $this->catalog->createPeriod($data, $access);
        $this->audit->log('accounting_period', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function updatePeriod(Request $request): Response
    {
        $this->accounting->closePeriod(
            (int) $request->attribute('id', 0),
            strtoupper((string) ($request->input('status') ?? '')),
            $this->manage($request)
        );
        return $this->ok(['updated' => true]);
    }

    public function vouchers(Request $request): Response
    {
        return $this->ok(['vouchers' => $this->catalog->vouchers($this->access($request))]);
    }

    public function createVoucher(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        $file = $request->file('file');
        if (is_array($file) && (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
            $temporary = (string) ($file['tmp_name'] ?? '');
            $size = (int) ($file['size'] ?? 0);
            $mime = (string) (($file['type'] ?? '') ?: 'application/octet-stream');
            if ($temporary === '' || $size <= 0 || $size > 15 * 1024 * 1024) {
                return $this->fail('Validation failed', 422, ['file' => ['invalid_size']]);
            }
            $allowedMime = ['application/pdf', 'image/jpeg', 'image/png'];
            if (!in_array($mime, $allowedMime, true) && function_exists('finfo_file')) {
                $detector = new \finfo(FILEINFO_MIME_TYPE);
                $mime = (string) $detector->file($temporary);
            }
            if (!in_array($mime, $allowedMime, true)) {
                return $this->fail('Validation failed', 422, ['file' => ['invalid_type']]);
            }
            $checksum = hash_file('sha256', $temporary);
            $extension = match ($mime) {
                'application/pdf' => 'pdf',
                'image/jpeg' => 'jpg',
                'image/png' => 'png',
                default => 'bin',
            };
            $directory = base_path('storage/accounting/vouchers');
            if (!is_dir($directory) && !mkdir($directory, 0770, true) && !is_dir($directory)) {
                throw new \RuntimeException('Voucher storage directory could not be created.');
            }
            $storedName = $checksum . '.' . $extension;
            $target = $directory . DIRECTORY_SEPARATOR . $storedName;
            if (!is_file($target) && !move_uploaded_file($temporary, $target)) {
                throw new \RuntimeException('Voucher upload could not be stored.');
            }
            $data['file_path'] = 'storage/accounting/vouchers/' . $storedName;
            $data['mime_type'] = $mime;
            $data['file_size'] = $size;
            $data['checksum_sha256'] = $checksum;
        }
        if (trim((string) ($data['reference'] ?? '')) === ''
            || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($data['voucher_date'] ?? ''))) {
            return $this->fail('Validation failed', 422, ['voucher' => ['invalid']]);
        }
        $id = $this->catalog->createVoucher($data, $access);
        $this->audit->log('voucher', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function downloadVoucher(Request $request): Response
    {
        $voucher = $this->catalog->findVoucher(
            (int) $request->attribute('id', 0),
            $this->access($request)
        );
        if ($voucher === null) {
            throw new NotFoundHttpException('Voucher not found');
        }
        $root = realpath(base_path('storage'));
        $relative = (string) ($voucher['file_path'] ?? '');
        $path = base_path($relative);
        $absolute = realpath($path);
        if ($root === false || $absolute === false || !str_starts_with($absolute, $root . DIRECTORY_SEPARATOR)
            || !is_file($absolute)) {
            throw new NotFoundHttpException('Voucher file not found');
        }
        return new Response((string) file_get_contents($absolute), 200, [
            'Content-Type' => (string) ($voucher['mime_type'] ?? 'application/octet-stream'),
            'Content-Disposition' => 'inline; filename="' . addcslashes(basename($absolute), '"\\') . '"',
            'Content-Length' => (string) filesize($absolute),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function templates(Request $request): Response
    {
        return $this->ok(['templates' => $this->catalog->templates($this->access($request))]);
    }

    public function createTemplate(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if (trim((string) ($data['name'] ?? '')) === ''
            || !is_array($data['definition'] ?? null)) {
            return $this->fail('Validation failed', 422, ['template' => ['invalid']]);
        }
        $id = $this->catalog->createTemplate($data, $access);
        $this->audit->log('booking_template', $id, 'created', null, $data, $access);
        return $this->ok(['id' => $id], 201);
    }

    public function bookingIndex(Request $request): Response
    {
        $from = trim((string) $request->query('from', ''));
        $to = trim((string) $request->query('to', ''));
        return $this->ok(['bookings' => $this->bookings->all(
            $this->access($request),
            $from === '' ? null : $from,
            $to === '' ? null : $to
        )]);
    }

    public function bookingShow(Request $request): Response
    {
        $booking = $this->bookings->find((int) $request->attribute('id', 0), $this->access($request));
        if ($booking === null) {
            throw new NotFoundHttpException('Booking not found');
        }
        return $this->ok(['booking' => $booking]);
    }

    public function bookingStore(Request $request): Response
    {
        return $this->ok(
            ['booking' => $this->accounting->create($request->all(), $this->manage($request))],
            201
        );
    }

    public function bookingPost(Request $request): Response
    {
        return $this->ok(['booking' => $this->accounting->post(
            (int) $request->attribute('id', 0),
            $this->manage($request)
        )]);
    }

    public function bookingUpdate(Request $request): Response
    {
        return $this->ok(['booking' => $this->accounting->updateDraft(
            (int) $request->attribute('id', 0),
            $request->all(),
            $this->manage($request)
        )]);
    }

    public function bookingReverse(Request $request): Response
    {
        $data = $request->all();
        return $this->ok(['booking' => $this->accounting->reverse(
            (int) $request->attribute('id', 0),
            (string) ($data['reversal_date'] ?? date('Y-m-d')),
            (string) ($data['reason'] ?? ''),
            $this->manage($request)
        )], 201);
    }

    public function eurReport(Request $request): Response
    {
        $from = (string) $request->query('from', date('Y-01-01'));
        $to = (string) $request->query('to', date('Y-12-31'));
        return $this->ok([
            'from' => $from,
            'to' => $to,
            'categories' => $this->bookings->eurReport($from, $to, $this->access($request)),
        ]);
    }

    public function paymentIndex(Request $request): Response
    {
        return $this->ok(['payments' => $this->payments->all($this->access($request))]);
    }

    public function paymentStore(Request $request): Response
    {
        return $this->ok([
            'payment' => $this->paymentService->record($request->all(), $this->manage($request)),
        ], 201);
    }

    public function paymentReverse(Request $request): Response
    {
        $data = $request->all();
        return $this->ok($this->paymentService->reverse(
            (int) $request->attribute('id', 0),
            (string) ($data['reversal_date'] ?? date('Y-m-d')),
            (string) ($data['reason'] ?? ''),
            $this->manage($request)
        ));
    }

    public function invoiceIndex(Request $request): Response
    {
        return $this->ok(['invoices' => $this->invoices->all($this->access($request))]);
    }

    public function syncInvoice(Request $request): Response
    {
        return $this->ok(['invoice' => $this->invoiceAccounting->syncOutgoingInvoice(
            (int) $request->attribute('id', 0),
            $this->manage($request)
        )]);
    }

    public function syncAllInvoices(Request $request): Response
    {
        return $this->ok($this->invoiceAccounting->syncAllOutgoingInvoices(
            $this->manage($request)
        ));
    }

    public function registerIncomingInvoice(Request $request): Response
    {
        return $this->ok(['invoice' => $this->invoiceAccounting->registerIncoming(
            $request->all(),
            $this->manage($request)
        )], 201);
    }

    public function classifyInvoice(Request $request): Response
    {
        $data = $request->all();
        $accountId = (int) ($data['account_id'] ?? 0);
        $categoryId = (int) ($data['eur_category_id'] ?? 0);
        $taxAccountId = (int) ($data['tax_account_id'] ?? 0);
        $taxCategoryId = (int) ($data['tax_eur_category_id'] ?? 0);
        if ($accountId <= 0 || $categoryId <= 0) {
            return $this->fail('Validation failed', 422, [
                'classification' => ['account_and_eur_category_required'],
            ]);
        }
        $access = $this->manage($request);
        $id = (int) $request->attribute('id', 0);
        $invoice = $this->invoices->find($id, $access);
        if ($invoice === null) {
            throw new NotFoundHttpException('Invoice link not found');
        }
        if ($this->catalog->findAccount($accountId, $access) === null
            || $this->catalog->findEurCategory($categoryId, $access) === null) {
            return $this->fail('Validation failed', 422, [
                'classification' => ['invalid_account_or_eur_category'],
            ]);
        }
        if ($taxAccountId > 0 && $this->catalog->findAccount($taxAccountId, $access) === null) {
            return $this->fail('Validation failed', 422, ['tax_account_id' => ['not_found']]);
        }
        if ($taxCategoryId > 0 && $this->catalog->findEurCategory($taxCategoryId, $access) === null) {
            return $this->fail('Validation failed', 422, ['tax_eur_category_id' => ['not_found']]);
        }
        $this->invoices->classify(
            $id,
            $accountId,
            $categoryId,
            $taxAccountId > 0 ? $taxAccountId : null,
            $taxCategoryId > 0 ? $taxCategoryId : null,
            $access
        );
        $classified = $this->invoices->find($id, $access);
        $this->audit->log('invoice_link', $id, 'classified', $invoice, $classified, $access);
        return $this->ok(['invoice' => $classified]);
    }

    public function auditLog(Request $request): Response
    {
        $entityType = (string) $request->attribute('entity_type', '');
        return $this->ok(['entries' => $this->audit->all(
            (int) $request->attribute('id', 0),
            $entityType === '' ? null : $entityType,
            $this->access($request)
        )]);
    }

    private function access(Request $request): AccountingAccessContext
    {
        return AccountingAccessContext::user($this->sessionUserId($request), $this->grantedPermissions($request));
    }

    private function manage(Request $request): AccountingAccessContext
    {
        $access = $this->access($request);
        if (!$access->canManage()) {
            http_response_code(403);
            throw new \App\Core\Exceptions\HttpException('Forbidden', 403);
        }
        return $access;
    }

    private function sessionUserId(Request $request): ?int
    {
        $session = $request->session();
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $user = is_array($session[$sessionKey] ?? null) ? $session[$sessionKey] : [];
        return isset($user['id']) ? (int) $user['id'] : null;
    }

    private function parseSqlDate(string $value): ?\DateTimeImmutable
    {
        $date = trim($value);
        if ($date === '') {
            return null;
        }
        $parsed = \DateTimeImmutable::createFromFormat('Y-m-d', $date);
        return $parsed !== false && $parsed->format('Y-m-d') === $date ? $parsed : null;
    }

    /** @return list<array<string, mixed>> */
    private function accountImportRows(array $data): array
    {
        if (isset($data['rows']) && is_array($data['rows'])) {
            return array_values($data['rows']);
        }
        $csv = (string) ($data['csv'] ?? '');
        $stream = fopen('php://temp', 'r+');
        if ($stream === false || $csv === '') {
            throw new \App\Core\Exceptions\HttpException('CSV data or account rows required', 422);
        }
        fwrite($stream, $csv);
        rewind($stream);
        $delimiter = (string) ($data['delimiter'] ?? ';');
        $headers = fgetcsv($stream, 0, $delimiter);
        if (!is_array($headers)) {
            fclose($stream);
            throw new \App\Core\Exceptions\HttpException('CSV header is missing', 422);
        }
        $headers = array_map(
            static fn (mixed $header): string => ltrim(trim((string) $header), "\xEF\xBB\xBF"),
            $headers
        );
        $rows = [];
        while (($values = fgetcsv($stream, 0, $delimiter)) !== false) {
            if ($values === [null] || $values === []) {
                continue;
            }
            $rows[] = array_combine($headers, array_pad($values, count($headers), null));
        }
        fclose($stream);
        return $rows;
    }
}
