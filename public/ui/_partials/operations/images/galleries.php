<?php
declare(strict_types=1);
?>
<section class="rounded-2xl border border-border bg-card p-5 space-y-4" aria-labelledby="adminGalleriesTitle">
    <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="adminGalleriesTitle" class="text-xl font-semibold">Galerien</h2>
        <button type="button" id="adminGalleryCreate" class="rounded-xl bg-primary px-4 py-3 text-primary-foreground font-semibold">Galerie erstellen</button>
    </div>
    <p class="text-sm text-muted-foreground">Vorhandene Bilder zusammenstellen, Reihenfolge festlegen und die gesamte Galerie einem Slot zuweisen. Bilder bleiben beim Entfernen oder beim Löschen einer Galerie erhalten.</p>
    <div id="adminGalleriesList" class="space-y-3" aria-live="polite"></div>
    <div id="adminGalleryDetail" class="space-y-4"></div>
</section>
<template id="adminGalleryFormTemplate">
    <form id="adminGalleryForm" class="space-y-4">
        <label class="block space-y-2">Titel
            <input name="title" required maxlength="255" class="block w-full rounded-xl border border-border bg-input-background p-3">
        </label>
        <label class="block space-y-2" data-gallery-slug>Slug (eindeutiger Name)
            <input name="slug" required maxlength="100" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="restaurant-einblicke" class="block w-full rounded-xl border border-border bg-input-background p-3">
        </label>
        <label class="block space-y-2">Beschreibung
            <textarea name="description" class="block w-full rounded-xl border border-border bg-input-background p-3"></textarea>
        </label>
        <label class="flex items-center gap-2"><input type="checkbox" name="is_active" checked>Aktiv</label>
        <label class="block space-y-2">Slideshow
            <select name="slideshow_mode" class="block w-full rounded-xl border border-border bg-input-background p-3">
                <option value="both">Automatisch und manuell</option>
                <option value="auto">Automatisch (mit Pause/Start)</option>
                <option value="manual">Nur manuell</option>
            </select>
        </label>
        <label class="block space-y-2">Bildwechsel alle (Sekunden)
            <input type="number" name="slideshow_interval_seconds" min="2" max="60" step="1" required value="5" class="block w-full rounded-xl border border-border bg-input-background p-3">
        </label>
        <label class="block space-y-2">Übergangsart
            <select name="slideshow_transition" class="block w-full rounded-xl border border-border bg-input-background p-3">
                <option value="none">Ohne Animation</option>
                <option value="fade">Überblenden</option>
                <option value="slide">Schieben</option>
            </select>
        </label>
        <p class="text-sm text-muted-foreground">Gilt für alle Slots dieser Galerie. Automatische Wiedergabe pausiert bei Mauszeiger, Fokus und ausgeblendeter Seite. Bei reduzierter Bewegung startet sie pausiert.</p>
        <p data-gallery-form-status role="status"></p>
    </form>
</template>
