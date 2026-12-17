<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

enum BookingStatus: string
{
    case Draft = 'DRAFT';
    case Posted = 'POSTED';
    case Cancelled = 'CANCELLED';
}
