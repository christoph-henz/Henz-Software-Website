<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Service;

use App\Accounting\Assets\Repository\AssetDepreciationRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Domain\AccountingAccessContext;
use App\Core\Exceptions\HttpException;
use Dompdf\Dompdf;
use ZipArchive;

final class AssetExportService
{
    public function __construct(
        private readonly AssetRepository $assets,
        private readonly AssetDepreciationRepository $depreciations,
    ) {
    }

    /** @return array{path:string,mime:string,filename:string} */
    public function register(
        int $chartId,
        int $year,
        string $format,
        string $kind,
        AccountingAccessContext $access
    ): array {
        $format = strtolower($format);
        $kind = strtoupper($kind);
        if (!in_array($format, ['pdf', 'csv', 'xlsx'], true)
            || !in_array($kind, ['REGISTER', 'DEPRECIATION', 'GWG', 'POOLS'], true)) {
            throw new HttpException('Invalid asset export type', 422);
        }
        $rows = $this->rows($chartId, $year, $kind, $access);
        $directory = base_path('storage/accounting/asset-exports/' . $year);
        if (!is_dir($directory) && !mkdir($directory, 0770, true) && !is_dir($directory)) {
            throw new \RuntimeException('Asset export directory could not be created.');
        }
        $filename = sprintf('%s-%d-%s.%s', strtolower($kind), $year, date('YmdHis-u'), $format);
        $path = $directory . DIRECTORY_SEPARATOR . $filename;
        $headers = $this->headers($kind);
        if ($format === 'csv') {
            $stream = fopen($path, 'wb');
            if ($stream === false) {
                throw new \RuntimeException('CSV export could not be created.');
            }
            fputcsv($stream, $headers, ';');
            foreach ($rows as $row) {
                fputcsv($stream, array_values($row), ';');
            }
            fclose($stream);
            $mime = 'text/csv; charset=utf-8';
        } elseif ($format === 'xlsx') {
            $this->writeXlsx($path, $headers, $rows);
            $mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        } else {
            $this->writePdf($path, $headers, $rows, $kind, $year);
            $mime = 'application/pdf';
        }
        return ['path' => $path, 'mime' => $mime, 'filename' => $filename];
    }

    private function rows(int $chartId, int $year, string $kind, AccountingAccessContext $access): array
    {
        if ($kind === 'DEPRECIATION') {
            return array_map(static fn (array $row): array => [
                'asset' => $row['asset_number'] ?: 'POOL',
                'name' => $row['asset_name'] ?: 'Sammelposten',
                'category' => $row['category_name'] ?: '',
                'year' => $row['fiscal_year'],
                'date' => $row['depreciation_date'],
                'basis' => $row['calculation_basis'],
                'amount' => $row['depreciation_amount'],
                'accumulated' => $row['accumulated_depreciation'],
                'book_value' => $row['book_value'],
            ], $this->depreciations->yearlyRows($chartId, $year, $access));
        }
        $assets = $this->assets->all($access, ['chart_id' => $chartId]);
        if ($kind === 'GWG') {
            $assets = array_filter($assets, static fn (array $asset): bool =>
                $asset['depreciation_method'] === 'IMMEDIATE_GWG'
            );
        } elseif ($kind === 'POOLS') {
            $assets = array_filter($assets, static fn (array $asset): bool =>
                $asset['depreciation_method'] === 'POOL'
            );
        }
        return array_map(static fn (array $asset): array => [
            'number' => $asset['asset_number'],
            'name' => $asset['name'],
            'category' => $asset['category_name'],
            'acquisition_date' => $asset['acquisition_date'],
            'basis' => $asset['depreciable_basis'],
            'method' => $asset['depreciation_method'],
            'life_months' => $asset['useful_life_months'],
            'accumulated' => $asset['accumulated_depreciation'] ?? '0.00',
            'book_value' => $asset['current_book_value'] ?? $asset['opening_book_value'],
            'status' => $asset['status'],
        ], $assets);
    }

    private function headers(string $kind): array
    {
        return $kind === 'DEPRECIATION'
            ? ['Anlage', 'Bezeichnung', 'Kategorie', 'Jahr', 'Datum', 'Bemessungsgrundlage', 'AfA', 'Kumuliert', 'Buchwert']
            : ['Anlagennummer', 'Bezeichnung', 'Kategorie', 'Anschaffung', 'Basis', 'Methode', 'ND Monate', 'Kumulierte AfA', 'Restbuchwert', 'Status'];
    }

    /** @param list<array<string, mixed>> $rows */
    private function writePdf(string $path, array $headers, array $rows, string $kind, int $year): void
    {
        $thead = '<tr>' . implode('', array_map(
            static fn (string $header): string => '<th>' . htmlspecialchars($header, ENT_QUOTES, 'UTF-8') . '</th>',
            $headers
        )) . '</tr>';
        $tbody = implode('', array_map(static function (array $row): string {
            return '<tr>' . implode('', array_map(
                static fn (mixed $value): string => '<td>' . htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8') . '</td>',
                array_values($row)
            )) . '</tr>';
        }, $rows));
        $html = '<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
            @page{size:A4 landscape;margin:12mm}body{font-family:DejaVu Sans,sans-serif;font-size:8pt}
            h1{font-size:15pt}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px}
            th{background:#eee}footer{margin-top:10px;font-size:7pt}</style></head><body><h1>'
            . htmlspecialchars($kind, ENT_QUOTES, 'UTF-8') . ' ' . $year . '</h1><table><thead>'
            . $thead . '</thead><tbody>' . $tbody . '</tbody></table>'
            . '<footer>Aus der Buchhaltungsdatenbasis; keine amtliche Steuerbescheinigung.</footer></body></html>';
        $dompdf = new Dompdf();
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4', 'landscape');
        $dompdf->render();
        file_put_contents($path, $dompdf->output());
    }

    /** @param list<array<string, mixed>> $rows */
    private function writeXlsx(string $path, array $headers, array $rows): void
    {
        $zip = new ZipArchive();
        if ($zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new \RuntimeException('XLSX archive could not be created.');
        }
        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
        $zip->addFromString('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $zip->addFromString('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Export" sheetId="1" r:id="rId1"/></sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
        $sheetRows = [$headers];
        foreach ($rows as $row) {
            $sheetRows[] = array_values($row);
        }
        $xmlRows = '';
        foreach ($sheetRows as $rowIndex => $row) {
            $cells = '';
            foreach ($row as $columnIndex => $value) {
                $ref = $this->columnLetter($columnIndex + 1) . ($rowIndex + 1);
                $cells .= '<c r="' . $ref . '" t="inlineStr"><is><t>'
                    . htmlspecialchars((string) $value, ENT_XML1 | ENT_QUOTES, 'UTF-8')
                    . '</t></is></c>';
            }
            $xmlRows .= '<row r="' . ($rowIndex + 1) . '">' . $cells . '</row>';
        }
        $zip->addFromString('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' . $xmlRows . '</sheetData></worksheet>');
        $zip->close();
    }

    private function columnLetter(int $column): string
    {
        $letter = '';
        while ($column > 0) {
            $column--;
            $letter = chr(65 + ($column % 26)) . $letter;
            $column = intdiv($column, 26);
        }
        return $letter;
    }
}
