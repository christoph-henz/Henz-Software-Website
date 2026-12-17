<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Domain;

enum AssetStatus: string
{
    case Active = 'ACTIVE';
    case FullyDepreciated = 'FULLY_DEPRECIATED';
    case Disposed = 'DISPOSED';
    case Review = 'REVIEW';
}
