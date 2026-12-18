<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

use App\Accounting\Assets\Repository\AssetAuditRepository;
use App\Accounting\Assets\Repository\AssetCategoryRepository;
use App\Accounting\Assets\Repository\AssetDepreciationRepository;
use App\Accounting\Assets\Repository\AssetPoolRepository;
use App\Accounting\Assets\Repository\AssetRepository;
use App\Accounting\Assets\Service\AssetDisposalService;
use App\Accounting\Assets\Service\AssetExportService;
use App\Accounting\Assets\Service\AssetService;
use App\Accounting\Assets\Service\DepreciationRunService;
use App\Accounting\Domain\AccountingAccessContext;
use App\Controllers\Api\BaseApiController;
use App\Core\Exceptions\NotFoundHttpException;
use App\Core\Http\Request;
use App\Core\Http\Response;

final class AssetAdminController extends BaseApiController
{
    public function __construct(
        private readonly AssetRepository $assets,
        private readonly AssetCategoryRepository $categories,
        private readonly AssetDepreciationRepository $depreciations,
        private readonly AssetPoolRepository $pools,
        private readonly AssetAuditRepository $audit,
        private readonly AssetService $service,
        private readonly DepreciationRunService $runs,
        private readonly AssetDisposalService $disposals,
        private readonly AssetExportService $exports,
    ) {
    }

    public function index(Request $request): Response
    {
        $filters = [
            'chart_id' => (int) $request->query('chart_id', 0) ?: null,
            'category_id' => (int) $request->query('category_id', 0) ?: null,
            'status' => (string) $request->query('status', ''),
            'method' => (string) $request->query('method', ''),
        ];
        return $this->ok(['assets' => $this->assets->all($this->access($request), $filters)]);
    }

    public function show(Request $request): Response
    {
        $id = (int) $request->attribute('id', 0);
        $asset = $this->assets->find($id, $this->access($request));
        if ($asset === null) {
            throw new NotFoundHttpException('Asset not found');
        }
        return $this->ok([
            'asset' => $asset,
            'audit' => $this->audit->all('asset', $id, $this->access($request)),
        ]);
    }

    public function proposal(Request $request): Response
    {
        return $this->ok(['proposal' => $this->service->proposal(
            $request->all(),
            $this->manage($request)
        )]);
    }

    public function store(Request $request): Response
    {
        return $this->ok(['asset' => $this->service->create(
            $request->all(),
            $this->manage($request)
        )], 201);
    }

    public function categoryIndex(Request $request): Response
    {
        return $this->ok(['categories' => $this->categories->all($this->access($request))]);
    }

    public function categoryStore(Request $request): Response
    {
        $access = $this->manage($request);
        $data = $request->all();
        if (trim((string) ($data['code'] ?? '')) === '' || trim((string) ($data['name'] ?? '')) === '') {
            return $this->fail('Validation failed', 422, ['category' => ['invalid']]);
        }
        return $this->ok([
            'id' => $this->categories->create($data, $access),
        ], 201);
    }

    public function categoryUpdate(Request $request): Response
    {
        $id = (int) $request->attribute('id', 0);
        if ($id <= 0 || $this->categories->find($id, $this->access($request)) === null) {
            throw new NotFoundHttpException('Asset category not found');
        }
        $this->categories->update($id, $request->all(), $this->manage($request));
        return $this->ok(['updated' => true, 'category' => $this->categories->find($id, $this->access($request))]);
    }

    public function depreciationRules(Request $request): Response
    {
        return $this->ok(['rules' => $this->depreciations->rules($this->access($request))]);
    }

    public function depreciationPreview(Request $request): Response
    {
        return $this->ok($this->runs->preview(
            (int) $request->query('chart_id', 0),
            (int) $request->query('year', date('Y')),
            $this->access($request)
        ));
    }

    public function depreciationPost(Request $request): Response
    {
        $data = $request->all();
        return $this->ok($this->runs->post(
            (int) ($data['chart_id'] ?? 0),
            (int) ($data['year'] ?? 0),
            $this->manage($request)
        ));
    }

    public function migrationStatus(Request $request): Response
    {
        $pdo = app(\App\Core\Database\Database::class)->connection();
        $statement = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.tables
             WHERE table_schema = DATABASE()
               AND table_name = "accounting_asset_categories"'
        );
        $statement->execute();
        $hasTables = (int) $statement->fetchColumn() > 0;
        return $this->ok([
            'required_migrations' => $hasTables
                ? ['migration_0023_map_asset_categories.sql']
                : ['migration_0022_add_accounting_assets.sql', 'migration_0023_map_asset_categories.sql'],
        ]);
    }

    public function poolIndex(Request $request): Response
    {
        $chartId = (int) $request->query('chart_id', 0);
        return $this->ok(['pools' => $this->pools->all(
            $this->access($request),
            $chartId > 0 ? $chartId : null
        )]);
    }

    public function disposalPreview(Request $request): Response
    {
        return $this->ok(['disposal' => $this->disposals->preview(
            (int) $request->attribute('id', 0),
            $request->all(),
            $this->manage($request)
        )]);
    }

    public function dispose(Request $request): Response
    {
        return $this->ok($this->disposals->dispose(
            (int) $request->attribute('id', 0),
            $request->all(),
            $this->manage($request)
        ), 201);
    }

    public function export(Request $request): Response
    {
        $result = $this->exports->register(
            (int) $request->query('chart_id', 0),
            (int) $request->query('year', date('Y')),
            (string) $request->query('format', 'pdf'),
            (string) $request->query('kind', 'REGISTER'),
            $this->access($request)
        );
        $body = file_get_contents($result['path']);
        if ($body === false) {
            throw new NotFoundHttpException('Asset export not found');
        }
        return new Response($body, 200, [
            'Content-Type' => $result['mime'],
            'Content-Disposition' => 'attachment; filename="' . addcslashes($result['filename'], '"\\') . '"',
            'Content-Length' => (string) strlen($body),
            'Cache-Control' => 'private, no-store',
        ]);
    }

    private function access(Request $request): AccountingAccessContext
    {
        $sessionKey = (string) config('admin.session_key', 'admin_user');
        $user = $request->session()[$sessionKey] ?? [];
        return AccountingAccessContext::user(
            isset($user['id']) ? (int) $user['id'] : null,
            is_array($user['permissions'] ?? null) ? $user['permissions'] : []
        );
    }

    private function manage(Request $request): AccountingAccessContext
    {
        $access = $this->access($request);
        if (!$access->canManage()) {
            throw new \App\Core\Exceptions\HttpException('Forbidden', 403);
        }
        return $access;
    }
}
