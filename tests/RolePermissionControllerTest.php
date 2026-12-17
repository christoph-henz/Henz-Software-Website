<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use App\Controllers\Api\BaseApiController;
use App\Core\Http\Request;

$controller = new class extends BaseApiController {
    public function can(Request $request, string $permission): bool
    {
        return $this->hasPermission($request, $permission);
    }
};

$request = new Request([], [], [], [], [], ['REQUEST_METHOD' => 'GET'], '');
$request->session();
$sessionKey = (string) config('admin.session_key', 'admin_user');
$_SESSION[$sessionKey] = ['permissions' => ['booking.view', 'media.manage']];

if (!$controller->can($request, 'booking.view')) {
    throw new RuntimeException('Explicit view permission must authorize reads.');
}
if (!$controller->can($request, 'media.view')) {
    throw new RuntimeException('Manage permission must imply view access.');
}
if ($controller->can($request, 'client.manage')) {
    throw new RuntimeException('Unrelated permissions must be denied.');
}

$_SESSION[$sessionKey] = ['permissions' => []];
if ($controller->can($request, 'booking.manage')) {
    throw new RuntimeException('Missing permissions must deny protected actions.');
}

echo "Role permission controller checks passed.\n";
