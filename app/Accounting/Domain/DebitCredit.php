<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

enum DebitCredit: string
{
    case Debit = 'DEBIT';
    case Credit = 'CREDIT';
}
