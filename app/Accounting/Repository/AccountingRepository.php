<?php

declare(strict_types=1);

namespace App\Accounting\Repository;

use App\Accounting\Domain\AccountingAccessContext;
use App\Core\Database\Database;
use App\Core\Exceptions\HttpException;
use PDO;

abstract class AccountingRepository
{
    public function __construct(protected readonly Database $db)
    {
    }

    protected function pdo(): PDO
    {
        return $this->db->connection();
    }

    protected function requireView(AccountingAccessContext $access): void
    {
        if (!$access->canView()) {
            throw new HttpException('Forbidden', 403);
        }
    }

    protected function requireManage(AccountingAccessContext $access): void
    {
        if (!$access->canManage()) {
            throw new HttpException('Forbidden', 403);
        }
    }

    protected function now(): string
    {
        return date('Y-m-d H:i:s');
    }
}
