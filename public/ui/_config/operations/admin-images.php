<?php

declare(strict_types=1);

return [
    'max_file_size_bytes' => 10 * 1024 * 1024,
    'max_file_size_label' => '10 MB',
    'upload_chunk_size_bytes' => 500 * 1024,
    'allowed_mime_types' => [
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
    ],
    'allowed_extensions' => ['jpg', 'jpeg', 'png', 'webp', 'gif'],
    'gallery_slots' => [],
    'api' => [
        'assets_list' => '/images/data',
        'assets_upload' => '/images/data',
        'assets_upload_init' => '/images/data/chunk/init',
        'assets_upload_chunk' => '/images/data/chunk/{id}',
        'assets_upload_finish' => '/images/data/chunk/{id}/finish',
        'asset_detail' => '/images/data/{id}',
        'asset_update' => '/images/data/{id}',
        'asset_delete' => '/images/data/{id}',
        'galleries_list' => '/images/galleries/data',
        'gallery_detail' => '/images/galleries/data/{id}',
        'gallery_items' => '/images/galleries/data/{id}/items',
        'page_assignments_list' => '/images/pages/{page_key}/assignments',
        'page_assignments_store' => '/images/pages/{page_key}/assignments',
    ],
];
