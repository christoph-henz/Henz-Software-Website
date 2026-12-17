<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Exporters;

use App\Accounting\Exports\Elster\Domain\ValidationResult;

final class UstTaxExporter extends AbstractTaxExporter
{
    public function type(): string
    {
        return 'UST';
    }

    public function validate(array $context): ValidationResult
    {
        $result = $this->commonValidation($context, new ValidationResult([]));
        $items = $result->items;
        $vat = $this->mapper->vat($context);
        foreach ($vat['unclassified_tax_bookings'] as $booking) {
            $items[] = ValidationResult::warning(
                'UNCLASSIFIED_VAT_RATE',
                'Steuerbetrag der Buchung ' . $booking['booking_number'] . ' konnte keinem Steuersatz zugeordnet werden.',
                'booking.' . $booking['booking_id']
            );
        }
        $items[] = ValidationResult::warning(
            'VAT_PREPAYMENTS_UNKNOWN',
            'Bereits geleistete USt-Vorauszahlungen sind nicht automatisch aus der Buchhaltung als steuerliche Vorauszahlung klassifiziert.',
            'prepayments'
        );
        $items[] = ValidationResult::warning(
            'NO_OFFICIAL_XML_SCHEMA',
            'Für die Umsatzsteuer-Jahreserklärung wird kein amtlicher externer XML-Dateiimport als vorhanden behauptet.',
            'schema'
        );
        return new ValidationResult($items);
    }

    protected function values(array $context): array
    {
        $vat = $this->mapper->vat($context);
        $vat['prepayments_minor'] = null;
        $vat['closing_balance_minor'] = null;
        return $vat;
    }

    protected function title(): string
    {
        return 'Umsatzsteuer-Jahreserklärung – Vorbereitungsunterlage';
    }
}
