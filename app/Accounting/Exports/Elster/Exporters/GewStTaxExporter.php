<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Exporters;

use App\Accounting\Exports\Elster\Domain\ValidationResult;

final class GewStTaxExporter extends AbstractTaxExporter
{
    public function type(): string
    {
        return 'GEWST';
    }

    public function validate(array $context): ValidationResult
    {
        $result = $this->commonValidation($context, new ValidationResult([]));
        $items = $result->items;
        $profile = $context['profile'] ?? [];
        if (trim((string) ($profile['trade_tax_allowance'] ?? '')) === '') {
            $items[] = ValidationResult::warning(
                'TRADE_TAX_ALLOWANCE_MISSING',
                'Freibetrag nach § 11 GewStG ist nicht hinterlegt; der rechtsformspezifische Freibetrag wird nicht angenommen.',
                'trade_tax_allowance'
            );
        }
        if (trim((string) ($profile['trade_tax_addition_rate'] ?? '')) === '') {
            $items[] = ValidationResult::warning(
                'TRADE_TAX_RATE_MISSING',
                'Steuermesszahl ist nicht hinterlegt; ein Gewerbesteuermessbetrag wird nicht berechnet.',
                'trade_tax_addition_rate'
            );
        }
        $items[] = ValidationResult::warning(
            'TRADE_TAX_ADJUSTMENTS_MISSING',
            'Hinzurechnungen nach § 8 GewStG und Kürzungen nach § 9 GewStG sind noch nicht automatisch aus der Buchhaltung ermittelbar.',
            'additions_deductions'
        );
        $items[] = ValidationResult::warning(
            'NO_OFFICIAL_XML_SCHEMA',
            'Ein amtlicher externer XML-Dateiimport für GewSt 2026 wurde nicht öffentlich verifiziert.',
            'schema'
        );
        return new ValidationResult($items);
    }

    protected function values(array $context): array
    {
        return $this->mapper->tradeTax($context, $this->mapper->eur($context));
    }

    protected function title(): string
    {
        return 'Gewerbesteuererklärung – Vorbereitungsunterlage';
    }
}
