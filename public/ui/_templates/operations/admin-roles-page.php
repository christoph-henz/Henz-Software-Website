<?php

declare(strict_types=1);

$extraScripts = '<script>window.__ADMIN_ROLES_CONFIG = ' . json_encode(
    $rolesConfig,
    JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
) . ';</script><script src="/ui/_assets/js/admin-roles.js" defer></script>';

ob_start();
?>
<div class="admin-page-header admin-users-header">
    <h1 class="admin-page-title">Rollen &amp; Berechtigungen</h1>
</div>
<div class="flex flex-col items-stretch gap-8 lg:flex-row">
    <section class="min-w-0 flex-1" aria-labelledby="permissions-heading">
        <div class="admin-page-header admin-users-header flex-wrap gap-3">
            <h2 class="admin-page-title" id="permissions-heading">Permissions</h2>
            <button type="button" class="admin-users-create-btn" id="openCreatePermission">Permission erstellen</button>
        </div>
        <div class="admin-users-section overflow-x-auto" id="adminPermissionsRoot"></div>
    </section>
    <section class="min-w-0 flex-1" aria-labelledby="roles-heading">
        <div class="admin-page-header admin-users-header flex-wrap gap-3">
            <h2 class="admin-page-title" id="roles-heading">Rollen</h2>
            <button type="button" class="admin-users-create-btn" id="openCreateRole">Rolle erstellen</button>
        </div>
        <div class="admin-users-section overflow-x-auto" id="adminRolesRoot"></div>
    </section>
</div>
<?php
$content = ob_get_clean();
require __DIR__ . '/../../_partials/operations/admin-layout.php';