<?php

declare(strict_types=1);

namespace App\Controllers\Api\V1\Admin;

use App\Core\Http\Response;
use App\Core\Http\Request;
use App\Controllers\Api\BaseApiController;

class GalleryController extends BaseApiController
{
    /**
     * GET /v1/admin/galleries
     * List all galleries
     */
    public function index(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $page = max(1, (int) ($request->query('page') ?? 1));
        $perPage = max(1, min(100, (int) ($request->query('per_page') ?? 20)));
        $isActive = $request->query('is_active');

        $query = db('media_galleries');

        if ($isActive !== null) {
            $query = $query->where('is_active', (int) filter_var($isActive, FILTER_VALIDATE_BOOLEAN));
        }

        $total = $query->count();
        $offset = ($page - 1) * $perPage;

        $galleries = $query
            ->select(['*'])
            ->offset($offset)
            ->limit($perPage)
            ->orderBy('created_at', 'DESC')
            ->orderBy('id', 'DESC')
            ->get();

        return Response::json([
            'data' => $galleries,
            'meta' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => ceil($total / $perPage),
            ],
        ], 200);
    }

    /**
     * POST /v1/admin/galleries
     * Create a new gallery
     */
    public function store(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $slug = trim((string) ($request->input('slug') ?? ''));
        $title = trim((string) ($request->input('title') ?? ''));
        $description = (string) ($request->input('description') ?? '');
        $slideshow = $this->slideshowOptions($request);
        if ($slideshow === null) {
            return $this->fail('Bitte gültige Slideshow-Optionen wählen: Modus, Übergangsart und 2 bis 60 Sekunden Intervall.', 422);
        }

        // Validate required fields
        $errors = [];
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $slug) || strlen($slug) > 100) {
            $errors['slug'] = 'Bitte einen eindeutigen Slug mit Kleinbuchstaben, Zahlen und Bindestrichen eingeben (max. 100 Zeichen).';
        }
        if ($title === '' || mb_strlen($title) > 255) {
            $errors['title'] = 'Bitte einen Titel mit maximal 255 Zeichen eingeben.';
        }

        if (!empty($errors)) {
            return Response::json([
                'error' => true,
                'message' => 'Validation failed',
                'errors' => $errors,
            ], 422);
        }

        // Check for duplicate slug
        $exists = db('media_galleries')
            ->where('slug', $slug)
            ->count();

        if ($exists > 0) {
            return Response::json([
                'error' => true,
                'message' => 'Gallery with this slug already exists',
                'field' => 'slug',
            ], 422);
        }

        // Insert gallery
        db('media_galleries')->insert([
            'slug' => $slug,
            'title' => $title,
            'description' => $description,
            ...$slideshow,
            'is_active' => (int) filter_var($request->input('is_active', true), FILTER_VALIDATE_BOOLEAN),
        ]);

        $gallery = db('media_galleries')
            ->where('slug', $slug)
            ->select(['*'])
            ->first();

        return Response::json([
            'data' => $gallery,
            'message' => 'Gallery created successfully',
        ], 201);
    }

    /**
     * GET /v1/admin/galleries/{id}
     * Get gallery with items
     */
    public function show(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $id = (int) $request->attribute('id', 0);

        $gallery = db('media_galleries')
            ->where('id', $id)
            ->select(['*'])
            ->first();

        if (!$gallery) {
            return Response::json([
                'error' => true,
                'message' => 'Gallery not found',
            ], 404);
        }

        // Get gallery items with asset details
        $items = db('media_gallery_items')
            ->where('gallery_id', $id)
            ->join('media_assets', 'media_gallery_items.asset_id', '=', 'media_assets.id')
            ->select(['media_gallery_items.*', 'media_assets.filename', 'media_assets.mime_type', 'media_assets.width', 'media_assets.height', 'media_assets.alt_text', 'media_assets.is_active'])
            ->orderBy('media_gallery_items.sort_order', 'ASC')
            ->orderBy('media_gallery_items.id', 'ASC')
            ->get();

        return Response::json([
            'data' => array_merge($gallery, ['items' => $items]),
        ], 200);
    }

    /**
     * PATCH /v1/admin/galleries/{id}
     * Update gallery metadata
     */
    public function update(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $id = (int) $request->attribute('id', 0);

        $gallery = db('media_galleries')
            ->where('id', $id)
            ->select(['*'])
            ->first();

        if (!$gallery) {
            return Response::json([
                'error' => true,
                'message' => 'Gallery not found',
            ], 404);
        }

        $updates = [];
        if (array_key_exists('slideshow_mode', $request->all()) || array_key_exists('slideshow_interval_seconds', $request->all()) || array_key_exists('slideshow_transition', $request->all())) {
            $slideshow = $this->slideshowOptions($request, $gallery);
            if ($slideshow === null) {
                return $this->fail('Bitte gültige Slideshow-Optionen wählen: Modus, Übergangsart und 2 bis 60 Sekunden Intervall.', 422);
            }
            $updates = $slideshow;
        }
        if (array_key_exists('title', $request->all())) {
            $title = trim((string) $request->input('title'));
            if ($title === '' || mb_strlen($title) > 255) {
                return $this->fail('Bitte einen Titel mit maximal 255 Zeichen eingeben.', 422);
            }
            $updates['title'] = $title;
        }
        if (array_key_exists('description', $request->all())) {
            $updates['description'] = (string) $request->input('description');
        }
        if (array_key_exists('is_active', $request->all())) {
            $updates['is_active'] = (int) filter_var($request->input('is_active'), FILTER_VALIDATE_BOOLEAN);
        }

        if (empty($updates)) {
            return Response::json(['data' => $gallery], 200);
        }

        db('media_galleries')
            ->where('id', $id)
            ->update($updates);

        $updated = db('media_galleries')
            ->where('id', $id)
            ->select(['*'])
            ->first();

        return Response::json(['data' => $updated], 200);
    }

    /**
     * DELETE /v1/admin/galleries/{id}
     * Delete gallery (cascade deletes items)
     */
    public function destroy(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $id = (int) $request->attribute('id', 0);

        $gallery = db('media_galleries')
            ->where('id', $id)
            ->select(['*'])
            ->first();

        if (!$gallery) {
            return Response::json([
                'error' => true,
                'message' => 'Gallery not found',
            ], 404);
        }

        // Delete gallery items (cascade)
        db('page_media_assignments')->where('gallery_id', $id)->delete();
        db('media_gallery_items')
            ->where('gallery_id', $id)
            ->delete();

        // Delete gallery
        db('media_galleries')
            ->where('id', $id)
            ->delete();

        return Response::json([
            'message' => 'Gallery deleted successfully',
        ], 200);
    }

    /**
     * POST /v1/admin/galleries/{id}/items
     * Add asset to gallery
     */
    public function addItem(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $galleryId = (int) $request->attribute('id', 0);
        $assetId = (int) ($request->input('asset_id') ?? 0);

        // Validate gallery exists
        $gallery = db('media_galleries')
            ->where('id', $galleryId)
            ->count();

        if ($gallery === 0) {
            return Response::json([
                'error' => true,
                'message' => 'Gallery not found',
            ], 404);
        }

        // Validate asset exists
        $asset = db('media_assets')
            ->where('id', $assetId)
            ->count();

        if ($asset === 0) {
            return Response::json([
                'error' => true,
                'message' => 'Asset not found',
            ], 404);
        }

        // Check if already in gallery
        $exists = db('media_gallery_items')
            ->where('gallery_id', $galleryId)
            ->where('asset_id', $assetId)
            ->count();

        if ($exists > 0) {
            return Response::json([
                'error' => true,
                'message' => 'Asset already in this gallery',
            ], 409);
        }

        // Get max sort order
        $lastItem = db('media_gallery_items')
            ->where('gallery_id', $galleryId)
            ->select(['sort_order'])
            ->orderBy('sort_order', 'DESC')
            ->first();
        if ((int) ($lastItem['sort_order'] ?? 0) >= 2147483647) {
            return $this->fail('Bitte zuerst die vorhandenen Bildpositionen verkleinern.', 422);
        }

        db('media_gallery_items')->insert([
            'gallery_id' => $galleryId,
            'asset_id' => $assetId,
            'sort_order' => (int) ($lastItem['sort_order'] ?? 0) + 1,
        ]);

        $item = db('media_gallery_items')
            ->where('gallery_id', $galleryId)
            ->where('asset_id', $assetId)
            ->select(['*'])
            ->first();

        return Response::json([
            'data' => $item,
            'message' => 'Asset added to gallery',
        ], 201);
    }

    /**
     * PATCH /v1/admin/galleries/{id}/items/{item_id}
     * Update gallery item sort order
     */
    public function updateItem(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $galleryId = (int) $request->attribute('id', 0);
        $itemId = (int) $request->attribute('item_id', 0);
        $sortOrder = filter_var($request->input('sort_order'), FILTER_VALIDATE_INT);
        if ($sortOrder === false || $sortOrder < 0 || $sortOrder > 2147483647) {
            return $this->fail('Bitte eine ganze Position zwischen 0 und 2147483647 eingeben.', 422);
        }

        $item = db('media_gallery_items')
            ->where('id', $itemId)
            ->where('gallery_id', $galleryId)
            ->select(['*'])
            ->first();

        if (!$item) {
            return Response::json([
                'error' => true,
                'message' => 'Item not found',
            ], 404);
        }

        db('media_gallery_items')
            ->where('id', $itemId)
            ->update(['sort_order' => $sortOrder]);

        $updated = db('media_gallery_items')
            ->where('id', $itemId)
            ->select(['*'])
            ->first();

        return Response::json(['data' => $updated], 200);
    }

    /**
     * DELETE /v1/admin/galleries/{id}/items/{item_id}
     * Remove asset from gallery
     */
    public function removeItem(Request $request): Response
    {
        if (!$this->canManageMedia($request)) {
            return Response::json([
                'success' => false,
                'error' => true,
                'message' => 'Forbidden',
                'errors' => ['permission' => ['insufficient_role']],
            ], 403);
        }

        $galleryId = (int) $request->attribute('id', 0);
        $itemId = (int) $request->attribute('item_id', 0);

        $item = db('media_gallery_items')
            ->where('id', $itemId)
            ->where('gallery_id', $galleryId)
            ->select(['*'])
            ->first();

        if (!$item) {
            return Response::json([
                'error' => true,
                'message' => 'Item not found',
            ], 404);
        }

        db('media_gallery_items')
            ->where('id', $itemId)
            ->delete();

        return Response::json([
            'message' => 'Item removed from gallery',
        ], 200);
    }

    private function canManageMedia(Request $request): bool
    {
        return $this->hasPermission($request, 'media.manage');
    }

    /** @return array{slideshow_mode:string,slideshow_interval_seconds:int,slideshow_transition:string}|null */
    private function slideshowOptions(Request $request, array $gallery = []): ?array
    {
        $mode = $request->input('slideshow_mode', $gallery['slideshow_mode'] ?? 'both');
        $interval = filter_var($request->input('slideshow_interval_seconds', $gallery['slideshow_interval_seconds'] ?? 5), FILTER_VALIDATE_INT);
        $transition = $request->input('slideshow_transition', $gallery['slideshow_transition'] ?? 'none');
        if (!in_array($mode, ['auto', 'manual', 'both'], true) || $interval === false || $interval < 2 || $interval > 60 || !in_array($transition, ['none', 'fade', 'slide'], true)) {
            return null;
        }
        return ['slideshow_mode' => $mode, 'slideshow_interval_seconds' => $interval, 'slideshow_transition' => $transition];
    }
}
