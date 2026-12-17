<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

enum BookingType: string
{
    case Income = 'INCOME';
    case Expense = 'EXPENSE';
    case Transfer = 'TRANSFER';
    case Adjustment = 'ADJUSTMENT';
}
