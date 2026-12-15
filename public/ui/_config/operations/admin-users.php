<?php

declare(strict_types=1);

return [
    'data_url'                   => '/users/data',
    'per_page'                   => 20,
    'can_manage'                 => false, // overridden by UsersPageController
    'current_permissions'        => [],
    'role_catalog'               => [],
    'can_manage_settings'        => false,
    'can_manage_admin_settings'  => false,
];
