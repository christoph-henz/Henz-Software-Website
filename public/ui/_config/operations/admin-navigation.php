<?php

declare(strict_types=1);
/**
 * Admin sidebar navigation config.
 *
 * Each entry:
 *   label           – displayed text
 *   href            – target URL
 *   exact           – if true: active only on exact path match; otherwise prefix match
 *   icon            – filename (without .svg) inside public/ui/_assets/images/admin-icons/
 *   permission      – required permission slug, or an array of alternative slugs
 *   match_patterns  – optional array of additional URL prefixes that also activate this item
 *                     (e.g. detail pages under a section)
 */

return [
    [
        'label' => 'Dashboard',
        'href' => '/dashboard',
        'exact' => true,
        'icon' => 'home',
        'match_patterns' => ['/dashboard', '/calender'],
    ],
    [
        'label' => 'Klientenverwaltung',
        'href' => '/clients',
        'exact' => true,
        'icon' => 'users',
        'permission' => 'client.view',
        'children' => [
            [
                'label' => 'Clientverwaltung',
                'href' => '/clients',
                'exact' => false,
                'icon' => 'users',
                'permission' => 'client.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Kalender',
                'href' => '/calendar',
                'exact' => false,
                'icon' => 'calendar',
                'permission' => 'booking.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Termine',
                'href' => '/appointments',
                'exact' => false,
                'icon' => 'appointments',
                'permission' => 'booking.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Tickets',
                'href' => '/tickets',
                'exact' => false,
                'icon' => 'warning',
                'permission' => 'client.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Projekte',
                'href' => '/projects',
                'exact' => false,
                'icon' => 'projects',
                'permission' => 'project.view',
                'match_patterns' => [],
            ],
        ],
        'match_patterns' => [],
    ],
    [
        'label' => 'Medienverwaltung',
        'href' => '/media',
        'exact' => false,
        'icon' => 'inbox',
        'permission' => ['media.view', 'form_template.manage', 'setting.view'],
        'children' => [
            [
                'label' => 'Formulare',
                'href' => '/form-templates',
                'exact' => false,
                'icon' => 'inbox',
                'permission' => 'form_template.manage',
                'match_patterns' => [],
            ],
            [
                'label' => 'Bilderverwaltung',
                'href' => '/images',
                'exact' => false,
                'icon' => 'images',
                'permission' => 'media.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'E-Mail-Vorlagen',
                'href' => '/email-templates',
                'exact' => false,
                'icon' => 'inbox',
                'permission' => 'setting.view',
                'match_patterns' => [],
            ],
        ],
        'match_patterns' => [],
    ],
    [
        'label' => 'Gewerbeverwaltung',
        'href' => '/admin',
        'exact' => false,
        'icon' => 'factory',
        'permission' => ['service.view', 'service.manage', 'booking.view', 'finance.view'],
        'children' => [
            [
                'label' => 'Leistungen',
                'href' => '/services',
                'exact' => false,
                'icon' => 'power',
                'permission' => 'service.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Referenzprojekte',
                'href' => '/referenced-projects',
                'exact' => false,
                'icon' => 'projects',
                'permission' => 'service.manage',
                'match_patterns' => [],
            ],
            [
                'label' => 'Öffnungszeiten & Betriebsurlaub',
                'href' => '/availability',
                'exact' => false,
                'icon' => 'calendar',
                'permission' => 'booking.manage',
                'match_patterns' => ['/availability'],
            ],
            [
                'label' => 'Finanzverwaltung',
                'href' => '/finance/accounting',
                'exact' => false,
                'icon' => 'finance',
                'permission' => 'finance.view',
                'match_patterns' => [],
            ],
        ],
        'match_patterns' => [],
    ],
    [
        'label' => 'Seitenverwaltung',
        'href' => '/admin',
        'exact' => false,
        'icon' => 'users',
        'permission' => ['user.view', 'admin_setting.manage', 'setting.view'],
        'children' => [
            [
                'label' => 'Benutzerverwaltung',
                'href' => '/users',
                'exact' => false,
                'icon' => 'users',
                'permission' => 'user.view',
                'match_patterns' => [],
            ],
            [
                'label' => 'Rollen & Berechtigungen',
                'href' => '/roles',
                'exact' => false,
                'icon' => 'users',
                'permission' => 'user.manage',
                'match_patterns' => ['/roles'],
            ],
            [
                'label' => 'Einstellungen',
                'href' => '/settings',
                'exact' => false,
                'icon' => 'settings',
                'permission' => 'setting.view',
                'match_patterns' => [],
            ],
        ],
        'match_patterns' => [],
    ],
];
