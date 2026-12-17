<?php

declare(strict_types=1);

$accountingConfig = is_array($config ?? null) ? $config : [];
$section = (string) ($accountingConfig['section'] ?? 'dashboard');
$canManage = (bool) ($accountingConfig['can_manage'] ?? false);
$activeTitle = [
    'dashboard' => 'Buchhaltungsübersicht',
    'bookings' => 'Buchungen',
    'bookings/create' => 'Buchung erstellen',
    'income' => 'Einnahmen',
    'expenses' => 'Ausgaben',
    'invoices' => 'Rechnungen und Zahlungen',
    'assets' => 'Anlagenverzeichnis',
    'accounts' => 'Kontenverwaltung SKR04',
    'periods' => 'Buchungsperioden',
    'vouchers' => 'Buchungsbelege',
    'euer' => 'Einnahmen-Überschuss-Rechnung',
    'tax-exports' => 'Steuererklärungen / ELSTER-Exporte',
    'settings' => 'Buchhaltungseinstellungen',
][$section] ?? 'Buchhaltung';

$extraHead = '<link rel="stylesheet" href="/ui/_assets/css/admin-accounting.css" />';
$extraScripts = '<script>window.__ADMIN_ACCOUNTING_CONFIG = ' . json_encode(
    $accountingConfig,
    JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
) . ';</script><script src="/ui/_assets/js/admin-accounting.js" defer></script>';

ob_start();
?>
<div class="acc-root" id="accountingRoot" data-section="<?= htmlspecialchars($section, ENT_QUOTES, 'UTF-8'); ?>">
    <div class="acc-page-heading">
        <div>
            <p class="acc-eyebrow">Finanzverwaltung · EÜR · SKR04</p>
            <h1 class="acc-title"><?= htmlspecialchars($activeTitle, ENT_QUOTES, 'UTF-8'); ?></h1>
        </div>
        <div class="acc-heading-actions">
            <?php if ($canManage && $section !== 'bookings/create'): ?>
                <a class="acc-btn acc-btn--primary" href="/finance/accounting/bookings/create">Buchung erstellen</a>
            <?php endif; ?>
            <button class="acc-btn acc-btn--secondary" type="button" id="accountingRefresh">Aktualisieren</button>
        </div>
    </div>

    <nav class="acc-subnav" aria-label="Buchhaltungsnavigation">
        <?php foreach ((array) ($accountingConfig['sections'] ?? []) as $item): ?>
            <?php
            $key = (string) ($item['key'] ?? '');
            $active = $key === $section || ($key === 'bookings' && str_starts_with($section, 'bookings'));
            ?>
            <a class="acc-subnav__item<?= $active ? ' is-active' : ''; ?>"
               href="<?= htmlspecialchars((string) ($item['href'] ?? '#'), ENT_QUOTES, 'UTF-8'); ?>"
               <?= $active ? 'aria-current="page"' : ''; ?>>
                <?= htmlspecialchars((string) ($item['label'] ?? ''), ENT_QUOTES, 'UTF-8'); ?>
            </a>
        <?php endforeach; ?>
    </nav>

    <section class="acc-loading" id="accountingLoading" aria-live="polite">
        <span class="acc-spinner" aria-hidden="true"></span>
        <span>Buchhaltungsdaten werden geladen…</span>
    </section>
    <section class="acc-view" id="accountingView" hidden></section>
    <section class="acc-empty" id="accountingError" hidden role="alert"></section>
</div>
<?php
$content = ob_get_clean();
require __DIR__ . '/../../_partials/operations/admin-layout.php';
