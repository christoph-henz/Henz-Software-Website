<?php

declare(strict_types=1);

namespace App\Core\Support;

/**
 * Checks a user's granted permission slugs (object.action) against a
 * required slug. Article and menu access require explicit view grants;
 * other domains retain implicit view access from their action grants.
 */
final class Authorization
{
    /** @param array<int, string> $granted */
    public static function check(array $granted, string $slug): bool
    {
        $slug = trim($slug);
        if ($slug === '') {
            return false;
        }

        if (str_starts_with($slug, 'article.') && !in_array('article.view', $granted, true)) {
            return false;
        }
        if (str_starts_with($slug, 'menu.') &&
            (!in_array('article.view', $granted, true) || !in_array('menu.view', $granted, true))) {
            return false;
        }

        if (in_array($slug, $granted, true)) {
            return true;
        }

        if (!str_ends_with($slug, '.view')) {
            return false;
        }

        $prefix = substr($slug, 0, -strlen('view'));
        foreach ($granted as $permission) {
            if (str_starts_with($permission, $prefix)) {
                return true;
            }
        }

        return false;
    }
}
