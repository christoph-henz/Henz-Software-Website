<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Domain;

enum DepreciationMethod: string
{
    case Linear = 'LINEAR';
    case ImmediateGwg = 'IMMEDIATE_GWG';
    case Pool = 'POOL';
    case ImmediateSpecial = 'IMMEDIATE_SPECIAL';
}
