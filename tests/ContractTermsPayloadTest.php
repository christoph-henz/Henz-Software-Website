<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Controllers\Api\V1\Admin\ClientAdminController;
use App\Services\ContractPdfService;

$controller = new ClientAdminController();
$pdfService = new ContractPdfService();
$extract = new ReflectionMethod($controller, 'extractCanonicalContractText');
$encode = new ReflectionMethod($controller, 'encodeContractTermsPayload');
$pdfExtract = new ReflectionMethod($pdfService, 'extractCanonicalContractText');
$normalizeTemplateDate = new ReflectionMethod($controller, 'normalizeContractTemplateDate');
$extractInvoiceTemplate = new ReflectionMethod($controller, 'extractContractInvoiceTemplate');

$templateTimestamp = (new DateTimeImmutable('2026-08-01', new DateTimeZone('Europe/Berlin')))->getTimestamp();
if ($normalizeTemplateDate->invoke($controller, $templateTimestamp) !== '2026-08-01') {
    throw new RuntimeException('Template date timestamps must be converted to contract dates.');
}

$invoiceTemplate = $extractInvoiceTemplate->invoke($controller, [
    'text' => '',
    'builder_data' => [
        'pg_payment_once' => 1250.0,
        'pg_payment_recurrent' => 85.0,
    ],
], false);
if (($invoiceTemplate['setup_fee'] ?? null) !== 1250.0
    || ($invoiceTemplate['monthly_fee'] ?? null) !== 85.0
    || ($invoiceTemplate['include_setup_fee'] ?? null) !== true) {
    throw new RuntimeException('Template payment values must be forwarded to the first invoice.');
}

$followUpInvoiceTemplate = $extractInvoiceTemplate->invoke($controller, [
    'text' => '',
    'builder_data' => [
        'pg_payment_once' => 1250.0,
        'pg_payment_recurrent' => 85.0,
    ],
], true);
if (($followUpInvoiceTemplate['include_setup_fee'] ?? null) !== false) {
    throw new RuntimeException('The one-time fee must not be added to follow-up invoices.');
}

$contractText = "§ 13 Schlussbestimmungen\nGerichtsstand ist - soweit gesetzlich zulässig - der Sitz des Auftraggebers.";
$metadata = ',"builder_data":{"contractor_name":"Ioanni Gkogkas","services":["Hosting"]},"file":{"storage_path":"storage/media/contracts/generated/2026/08/contract.pdf"}}';
$corruptText = $contractText . '"' . $metadata;

$decoded = $extract->invoke($controller, $corruptText);
if ($decoded !== $contractText) {
    throw new RuntimeException('Appended contract metadata must be removed.');
}

$pdfDecoded = $pdfExtract->invoke($pdfService, $corruptText);
if ($pdfDecoded !== $contractText) {
    throw new RuntimeException('PDF generation must remove appended contract metadata.');
}

$encoded = $encode->invoke($controller, [
    'kind' => 'builder',
    'text' => $corruptText,
    'builder_data' => ['contractor_name' => 'Ioanni Gkogkas'],
]);
$encodedJson = ltrim(substr($encoded, strlen('__CONTRACT_PAYLOAD__')));
$payload = json_decode($encodedJson, true);
if (!is_array($payload)) {
    throw new RuntimeException('Encoded contract payload must be valid JSON: ' . json_last_error_msg());
}

if (($payload['text'] ?? null) !== $contractText) {
    throw new RuntimeException('Encoding must persist canonical contract text.');
}

if ($extract->invoke($controller, $payload['text']) !== $contractText) {
    throw new RuntimeException('Contract text cleanup must be idempotent.');
}

$legacyEncoded = '__CONTRACT_PAYLOAD__\n' . json_encode([
    'kind' => 'builder',
    'text' => $contractText,
    'builder_data' => ['contractor_name' => 'Ioanni Gkogkas'],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
$legacyDecoded = (new ReflectionMethod($controller, 'decodeContractTermsPayload'))->invoke($controller, $legacyEncoded);
if (($legacyDecoded['text'] ?? null) !== $contractText) {
    throw new RuntimeException('Legacy payloads with a literal newline marker must remain readable.');
}

echo "Contract payload checks passed.\n";
