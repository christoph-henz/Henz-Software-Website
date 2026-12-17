<?php

declare(strict_types=1);

namespace App\Accounting\Domain;

final class AccountingAccessContext
{
    private function __construct(
        public readonly ?int $userId,
        public readonly array $permissions,
        public readonly bool $internal,
    ) {
    }

    /** @param array<int, string> $permissions */
    public static function user(?int $userId, array $permissions): self
    {
        return new self($userId, array_values($permissions), false);
    }

    public static function internal(string $process): self
    {
        return new self(null, ['internal:' . $process], true);
    }

    public function canView(): bool
    {
        return $this->internal || in_array('finance.view', $this->permissions, true)
            || in_array('finance.manage', $this->permissions, true);
    }

    public function canManage(): bool
    {
        return $this->internal || in_array('finance.manage', $this->permissions, true);
    }
}
