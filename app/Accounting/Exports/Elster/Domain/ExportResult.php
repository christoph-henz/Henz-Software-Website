<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Domain;

final class ExportResult
{
    /** @param list<array<string, mixed>> $validations */
    public function __construct(
        public readonly string $format,
        public readonly ?string $filePath,
        public readonly bool $official,
        public readonly array $payload,
        public readonly array $validations,
        public readonly ?string $checksumSha256 = null,
    ) {
    }
}
