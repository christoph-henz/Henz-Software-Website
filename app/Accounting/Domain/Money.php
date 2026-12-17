<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

use InvalidArgumentException;

final class Money
{
    public function __construct(
        public readonly string $currency,
        public readonly int $minorUnits,
    ) {
        if (!preg_match('/^[A-Z]{3}$/', $currency)) {
            throw new InvalidArgumentException('Currency must be an ISO-like three-letter code.');
        }
    }

    public static function fromDecimal(mixed $amount, string $currency = 'EUR'): self
    {
        $normalized = self::normalizeDecimal($amount);
        [$whole, $fraction] = array_pad(explode('.', $normalized, 2), 2, '');
        $negative = str_starts_with($whole, '-');
        $whole = ltrim($whole, '+-');
        $minorUnits = ((int) $whole * 100) + (int) str_pad(substr($fraction, 0, 2), 2, '0');

        return new self(strtoupper($currency), $negative ? -$minorUnits : $minorUnits);
    }

    public static function normalizeDecimal(mixed $amount): string
    {
        $value = trim((string) $amount);
        if (!preg_match('/^-?\d+(?:\.\d{1,2})?$/', $value)) {
            throw new InvalidArgumentException('Amount must be a decimal with at most two fractional digits.');
        }
        if (str_contains($value, '.')) {
            return rtrim(rtrim($value, '0'), '.');
        }

        return $value;
    }

    public function decimal(): string
    {
        $negative = $this->minorUnits < 0 ? '-' : '';
        $absolute = abs($this->minorUnits);

        return sprintf('%s%d.%02d', $negative, intdiv($absolute, 100), $absolute % 100);
    }

    public function add(self $other): self
    {
        $this->assertSameCurrency($other);
        return new self($this->currency, $this->minorUnits + $other->minorUnits);
    }

    public function subtract(self $other): self
    {
        $this->assertSameCurrency($other);
        return new self($this->currency, $this->minorUnits - $other->minorUnits);
    }

    public function negate(): self
    {
        return new self($this->currency, -$this->minorUnits);
    }

    private function assertSameCurrency(self $other): void
    {
        if ($this->currency !== $other->currency) {
            throw new InvalidArgumentException('Cannot combine different currencies.');
        }
    }
}
