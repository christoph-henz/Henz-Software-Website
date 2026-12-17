<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Contracts;

use App\Accounting\Exports\Elster\Domain\ExportResult;
use App\Accounting\Exports\Elster\Domain\ValidationResult;

interface TaxExporterInterface
{
    public function type(): string;

    /** @param array<string, mixed> $context */
    public function validate(array $context): ValidationResult;

    /** @param array<string, mixed> $context */
    public function preview(array $context): array;

    /** @param array<string, mixed> $context */
    public function export(array $context, string $format): ExportResult;
}
