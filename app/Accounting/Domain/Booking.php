<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class Booking
{
    /** @param list<BookingEntry> $entries */
    public function __construct(
        public readonly ?int $id,
        public readonly string $bookingNumber,
        public readonly string $bookingDate,
        public readonly string $voucherDate,
        public readonly ?string $performanceDate,
        public readonly ?string $paymentDate,
        public readonly string $description,
        public readonly BookingType $type,
        public readonly BookingStatus $status,
        public readonly Money $netAmount,
        public readonly Money $taxAmount,
        public readonly Money $grossAmount,
        public readonly ?int $periodId,
        public readonly ?int $voucherId,
        public readonly ?int $invoiceLinkId,
        public readonly array $entries,
        public readonly ?int $reversesBookingId = null,
        public readonly ?int $accountId = null,
        public readonly ?int $eurCategoryId = null,
        public readonly ?int $taxKeyId = null,
    ) {
        if ($netAmount->currency !== $taxAmount->currency || $netAmount->currency !== $grossAmount->currency) {
            throw new \InvalidArgumentException('Booking amounts must use one currency.');
        }
        if ($netAmount->add($taxAmount)->minorUnits !== $grossAmount->minorUnits) {
            throw new \InvalidArgumentException('Gross amount must equal net plus tax.');
        }
    }
}
