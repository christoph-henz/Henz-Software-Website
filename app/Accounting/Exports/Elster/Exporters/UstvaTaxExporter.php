<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Exporters;

use App\Accounting\Exports\Elster\Domain\ValidationResult;

final class UstvaTaxExporter extends AbstractTaxExporter
{
    public function type(): string
    {
        return 'USTVA';
    }

    public function validate(array $context): ValidationResult
    {
        $result = $this->commonValidation($context, new ValidationResult([]));
        $items = $result->items;
        if ((int) ($context['chart']['is_vat_liable'] ?? 1) === 0) {
            $items[] = ValidationResult::error(
                'SMALL_BUSINESS_USTVA',
                'Bei Anwendung der Kleinunternehmerregelung nach § 19 UStG ist keine UStVA verfügbar.',
                'vat_regime'
            );
        }
        $cycle = (string) ($context['profile']['ustva_cycle'] ?? 'NONE');
        if ($cycle === 'NONE') {
            $items[] = ValidationResult::error(
                'USTVA_CYCLE_MISSING',
                'Voranmeldungszeitraum und Melderhythmus sind nicht hinterlegt.',
                'ustva_cycle'
            );
        }
        $vat = $this->mapper->vat($context);
        foreach ($vat['unclassified_tax_bookings'] as $booking) {
            $items[] = ValidationResult::warning(
                'UNCLASSIFIED_VAT_RATE',
                'Steuerbetrag der Buchung ' . $booking['booking_number'] . ' konnte keinem 7-%- oder 19-%-Steuersatz zugeordnet werden.',
                'booking.' . $booking['booking_id']
            );
        }
        $items[] = ValidationResult::warning(
            'NO_OFFICIAL_XML_SCHEMA',
            'Der Export ist interner Datenaustausch. Ein öffentlich verifiziertes, installiertes UStVA-2026-ELSTER-Schema liegt nicht vor.',
            'schema'
        );
        return new ValidationResult($items);
    }

    protected function values(array $context): array
    {
        return $this->mapper->vat($context);
    }

    protected function title(): string
    {
        return 'Umsatzsteuervoranmeldung – Vorbereitungsunterlage';
    }
}
