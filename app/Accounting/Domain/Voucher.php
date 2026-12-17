<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class Voucher
{
    public function __construct(
        public readonly int $id,
        public readonly string $reference,
        public readonly string $voucherDate,
        public readonly ?string $filePath,
        public readonly ?string $checksumSha256,
    ) {
    }
}
