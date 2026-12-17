<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Exporters;

use App\Accounting\Exports\Elster\Contracts\TaxExporterInterface;
use App\Accounting\Exports\Elster\Domain\ExportResult;
use App\Accounting\Exports\Elster\Domain\ValidationResult;
use App\Accounting\Exports\Elster\Mappings\TaxPositionMapper;
use App\Accounting\Exports\Elster\Services\TaxDataMapper;
use DOMDocument;
use DOMElement;
use Dompdf\Dompdf;

abstract class AbstractTaxExporter implements TaxExporterInterface
{
    public function __construct(
        protected readonly TaxDataMapper $mapper,
        protected readonly TaxPositionMapper $positions,
    ) {
    }

    abstract protected function values(array $context): array;

    abstract protected function title(): string;

    public function export(array $context, string $format): ExportResult
    {
        $format = strtoupper($format);
        $validation = $this->validate($context);
        if ($validation->hasErrors()) {
            return new ExportResult($format, null, false, $this->values($context), $validation->items);
        }

        $directory = base_path(sprintf(
            'storage/accounting/tax-exports/%d/%s',
            (int) $context['tax_year'],
            strtolower($this->type())
        ));
        if (!is_dir($directory) && !mkdir($directory, 0770, true) && !is_dir($directory)) {
            throw new \RuntimeException('Tax export directory could not be created.');
        }
        $extension = $format === 'XML' ? 'xml' : 'pdf';
        $fileName = sprintf(
            '%s-%d-%d-%s.%s',
            strtolower($this->type()),
            (int) $context['tax_year'],
            (int) ($context['chart']['id'] ?? 0),
            date('YmdHis-u'),
            $extension
        );
        $path = $directory . DIRECTORY_SEPARATOR . $fileName;
        if ($format === 'XML') {
            $content = $this->internalXml($context, $validation);
        } elseif ($format === 'PDF') {
            $content = $this->workpaperPdf($context, $validation);
        } else {
            throw new \InvalidArgumentException('Unsupported export format.');
        }
        if (file_put_contents($path, $content) === false) {
            throw new \RuntimeException('Tax export file could not be written.');
        }
        $relative = sprintf(
            'storage/accounting/tax-exports/%d/%s/%s',
            (int) $context['tax_year'],
            strtolower($this->type()),
            $fileName
        );
        return new ExportResult(
            $format,
            $relative,
            false,
            $this->values($context),
            $validation->items,
            hash_file('sha256', $path)
        );
    }

    public function preview(array $context): array
    {
        return $this->values($context);
    }

    /** @param ValidationResult $validation */
    protected function commonValidation(array $context, ValidationResult $validation): ValidationResult
    {
        $items = $validation->items;
        try {
            $mapping = $this->positions->forYear((int) $context['tax_year']);
        } catch (\InvalidArgumentException $exception) {
            $items[] = ValidationResult::error('MAPPING_MISSING', $exception->getMessage(), 'tax_year');
            return new ValidationResult($items);
        }
        if (!isset($mapping[$this->type()])) {
            $items[] = ValidationResult::error(
                'MAPPING_MISSING',
                'Keine zentrale Positionszuordnung für diese Steuerart hinterlegt.',
                'mapping'
            );
            return new ValidationResult($items);
        }
        $profile = $context['profile'] ?? null;
        if (!is_array($profile)) {
            $items[] = ValidationResult::error(
                'TAX_PROFILE_MISSING',
                'Keine steuerlichen Stammdaten für diesen Kontenrahmen hinterlegt.',
                'profile'
            );
            return new ValidationResult($items);
        }
        foreach ([
            'taxpayer_name' => 'Name des Steuerpflichtigen',
            'legal_form' => 'Rechtsform',
            'tax_number' => 'Steuernummer',
            'tax_office' => 'Finanzamt',
        ] as $field => $label) {
            if (trim((string) ($profile[$field] ?? '')) === '') {
                $items[] = ValidationResult::error(
                    'TAX_PROFILE_FIELD_MISSING',
                    $label . ' fehlt.',
                    $field
                );
            }
        }
        $items[] = ValidationResult::info(
            'NOT_SUBMITTED',
            'Datei wird nur vorbereitet; es erfolgt keine Übermittlung an die Finanzverwaltung.',
            'submission'
        );
        return new ValidationResult($items);
    }

    private function internalXml(array $context, ValidationResult $validation): string
    {
        $document = new DOMDocument('1.0', 'UTF-8');
        $document->formatOutput = true;
        $root = $document->createElement('AccountingTaxExport');
        $root->setAttribute('format', 'INTERNAL-STRUCTURED-DATA');
        $root->setAttribute('elsterCompatible', 'false');
        $root->setAttribute('submitted', 'false');
        $document->appendChild($root);
        foreach ([
            'TaxType' => $this->type(),
            'TaxYear' => (string) $context['tax_year'],
            'PeriodFrom' => (string) $context['period_from'],
            'PeriodTo' => (string) $context['period_to'],
            'DataBasis' => (string) ($context['data_basis'] ?? 'posted_payment_flows'),
            'GeneratedAt' => (string) $context['generated_at'],
        ] as $name => $value) {
            $root->appendChild($document->createElement($name, htmlspecialchars($value, ENT_XML1)));
        }
        $valuesElement = $document->createElement('Values');
        $root->appendChild($valuesElement);
        $this->appendXmlValue($document, $valuesElement, $this->values($context));
        $validations = $document->createElement('Validations');
        $root->appendChild($validations);
        foreach ($validation->items as $item) {
            $entry = $document->createElement('Validation');
            foreach (['validation_type', 'severity', 'error_code', 'message', 'field_reference'] as $field) {
                $entry->setAttribute($field, (string) ($item[$field] ?? ''));
            }
            $validations->appendChild($entry);
        }
        return (string) $document->saveXML();
    }

    private function appendXmlValue(DOMDocument $document, DOMElement $parent, array $values): void
    {
        foreach ($values as $key => $value) {
            $safe = preg_replace('/[^A-Za-z0-9_.-]/', '_', (string) $key);
            $name = $safe !== '' && ctype_alpha($safe[0]) ? $safe : 'Item_' . $safe;
            $element = $document->createElement($name);
            if (is_array($value)) {
                $this->appendXmlValue($document, $element, $value);
            } else {
                $element->textContent = is_scalar($value) ? (string) $value : '';
            }
            $parent->appendChild($element);
        }
    }

    private function workpaperPdf(array $context, ValidationResult $validation): string
    {
        $rows = '';
        foreach ($this->values($context) as $key => $value) {
            if (is_array($value)) {
                continue;
            }
            $rows .= sprintf(
                '<tr><th>%s</th><td>%s</td></tr>',
                htmlspecialchars((string) $key, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'),
                htmlspecialchars($this->formatPdfValue($key, $value), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
            );
        }
        $validationRows = $validation->items === []
            ? '<p>Keine strukturellen Hinweise.</p>'
            : '<ul><li>' . implode('</li><li>', array_map(
                static fn (array $item): string => htmlspecialchars(
                    (string) ($item['severity'] ?? '') . ': ' . (string) ($item['message'] ?? ''),
                    ENT_QUOTES | ENT_SUBSTITUTE,
                    'UTF-8'
                ),
                $validation->items
            )) . '</li></ul>';
        $html = '<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
            body{font-family:DejaVu Sans,sans-serif;font-size:10pt;color:#111}
            h1{font-size:18pt} h2{font-size:12pt;margin-top:24px}
            .warning{border:2px solid #b45309;padding:10px;color:#7c2d12}
            table{width:100%;border-collapse:collapse}th,td{border:1px solid #aaa;padding:6px;text-align:left}
            th{width:65%;background:#eee}footer{margin-top:24px;font-size:8pt;color:#555}
            </style></head><body>
            <h1>' . htmlspecialchars($this->title(), ENT_QUOTES, 'UTF-8') . ' ' . (int) $context['tax_year'] . '</h1>
            <div class="warning">Vorbereitungsunterlage – kein amtlicher Vordruck und keine Steuerübermittlung.</div>
            <p>Zeitraum: ' . htmlspecialchars((string) $context['period_from']) . ' bis ' .
                htmlspecialchars((string) $context['period_to']) . '</p>
            <table>' . $rows . '</table><h2>Validierung und offene Angaben</h2>' . $validationRows .
            '<footer>Interne Datenbasis: gebuchte Zahlungsströme. Technisch erzeugte Ausgabe; fachliche und steuerliche Vollständigkeit nicht bestätigt.</footer>
            </body></html>';
        $dompdf = new Dompdf();
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();
        return $dompdf->output();
    }

    private function formatPdfValue(string $key, mixed $value): string
    {
        if (str_ends_with($key, '_minor') && is_numeric($value)) {
            return number_format(((int) $value) / 100, 2, ',', '.') . ' EUR';
        }
        return is_scalar($value) ? (string) $value : json_encode($value, JSON_UNESCAPED_UNICODE);
    }
}
