<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Exporters;

use App\Accounting\Exports\Elster\Domain\ValidationResult;

final class EuerTaxExporter extends AbstractTaxExporter
{
    public function type(): string
    {
        return 'EUER';
    }

    public function validate(array $context): ValidationResult
    {
        $result = $this->commonValidation($context, new ValidationResult([]));
        $items = $result->items;
        $profile = $context['profile'] ?? [];
        if (in_array(strtoupper((string) ($profile['legal_form'] ?? '')), [
            'UG', 'UG (HAFTUNGSBESCHRÄNKT)', 'GMBH', 'AG', 'KAPITALGESELLSCHAFT',
        ], true)) {
            $items[] = ValidationResult::error(
                'EUR_NOT_ALLOWED_FOR_LEGAL_FORM',
                'Für die hinterlegte Rechtsform ist die EÜR grundsätzlich nicht verwendbar.',
                'legal_form'
            );
        }
        if (($profile['profit_determination'] ?? 'EUR') !== 'EUR') {
            $items[] = ValidationResult::error(
                'INVALID_PROFIT_METHOD',
                'Die EÜR ist nur bei hinterlegter Gewinnermittlungsart EUR zulässig.',
                'profit_determination'
            );
        }
        if (($context['chart']['code'] ?? '') === '') {
            $items[] = ValidationResult::error('CHART_MISSING', 'Kein Kontenrahmen ausgewählt.', 'chart');
        }
        foreach ($context['bookings'] as $booking) {
            if ($booking['entries'] === []) {
                $items[] = ValidationResult::error(
                    'BOOKING_WITHOUT_ENTRIES',
                    'Buchung ' . $booking['booking_number'] . ' hat keine Auswertungspositionen.',
                    'booking.entries'
                );
            }
            foreach ($booking['entries'] as $entry) {
                if (trim((string) ($entry['eur_section'] ?? '')) === '') {
                    $items[] = ValidationResult::warning(
                        'UNMAPPED_BOOKING_ENTRY',
                        'Buchungsposition ' . $entry['id'] . ' hat keine EÜR-Kategorie.',
                        'booking.entries.' . $entry['id']
                    );
                }
            }
        }
        return new ValidationResult($items);
    }

    protected function values(array $context): array
    {
        return $this->mapper->eur($context);
    }

    protected function title(): string
    {
        return 'Einnahmenüberschussrechnung – Vorbereitungsunterlage';
    }
}
