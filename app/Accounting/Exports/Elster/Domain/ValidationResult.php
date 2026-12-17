<?php

declare(strict_types=1);

namespace App\Accounting\Exports\Elster\Domain;

final class ValidationResult
{
    /** @param list<array<string, mixed>> $items */
    public function __construct(public readonly array $items)
    {
    }

    public function hasErrors(): bool
    {
        foreach ($this->items as $item) {
            if (($item['severity'] ?? '') === 'ERROR') {
                return true;
            }
        }
        return false;
    }

    public function count(string $severity): int
    {
        return count(array_filter(
            $this->items,
            static fn (array $item): bool => ($item['severity'] ?? '') === $severity
        ));
    }

    public static function error(string $code, string $message, ?string $field = null): array
    {
        return self::item('ERROR', 'COMPLETENESS', $code, $message, $field);
    }

    public static function warning(string $code, string $message, ?string $field = null): array
    {
        return self::item('WARNING', 'PLAUSIBILITY', $code, $message, $field);
    }

    public static function info(string $code, string $message, ?string $field = null): array
    {
        return self::item('INFO', 'COMPLETENESS', $code, $message, $field);
    }

    private static function item(
        string $severity,
        string $type,
        string $code,
        string $message,
        ?string $field
    ): array {
        return [
            'validation_type' => $type,
            'severity' => $severity,
            'error_code' => $code,
            'message' => $message,
            'field_reference' => $field,
            'source_reference' => null,
        ];
    }
}
