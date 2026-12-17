<?php

declare(strict_types=1);

namespace App\Accounting\Assets\Domain;

final class AssetRuleSnapshot
{
    public function __construct(
        public readonly int $ruleId,
        public readonly int $taxYear,
        public readonly string $version,
        public readonly int $gwgLimitMinor,
        public readonly int $poolLowerMinor,
        public readonly int $poolUpperMinor,
        public readonly int $poolLifeMonths,
        public readonly int $recordingLimitMinor,
        public readonly int $computerLifeMonths,
        public readonly string $sourceReference,
    ) {
    }
}
