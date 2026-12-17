<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Domain;

enum AssetTreatment: string
{
    case Expense = 'EXPENSE';
    case GwgImmediate = 'GWG_IMMEDIATE';
    case RegularAsset = 'REGULAR_ASSET';
    case Pool = 'POOL';
    case SubsequentCost = 'SUBSEQUENT_COST';
    case ManualReview = 'MANUAL_REVIEW';
}
