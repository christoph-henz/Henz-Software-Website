(() => {
    'use strict';

    const config = window.__FORM_USAGE_CONFIG || {};
    const templates = Array.isArray(config.templates) ? config.templates : [];
    const templateSelect = document.querySelector('#formUsageTemplate');
    const clientNameInput = document.querySelector('#formUsageClientName');
    const form = document.querySelector('#formUsageForm');
    const preview = document.querySelector('#formUsagePreview');
    const empty = document.querySelector('#formUsageEmpty');
    const status = document.querySelector('#formUsageStatus');
    const generateButton = document.querySelector('#formUsageGenerate');

    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);

    templates.forEach((template) => {
        const option = document.createElement('option');
        option.value = String(template.id);
        option.textContent = `${template.name} · v${template.version_no}`;
        templateSelect.appendChild(option);
    });

    if (templates.length === 0) {
        empty.textContent = 'Keine veröffentlichten Formulare verfügbar.';
        return;
    }

    empty.textContent = 'Vorlage auswählen, Formular ausfüllen und als PDF erzeugen.';
    templateSelect.addEventListener('change', renderSelectedTemplate);
    clientNameInput.addEventListener('input', updateContextLine);
    form.addEventListener('submit', generatePdf);

    function renderSelectedTemplate() {
        const template = selectedTemplate();
        form.hidden = !template;
        empty.hidden = Boolean(template);
        if (!template) {
            preview.innerHTML = '';
            return;
        }

        const schema = Array.isArray(template.schema_json) ? template.schema_json : [];
        const letterhead = schema.find((item) => item && String(item.type || '').toLowerCase() === 'letterhead') || {};
        const contextLine = String(letterhead.context_line || '')
            .replace(/\{\{\s*name\s*\}\}/gi, clientNameInput.value.trim() || '[Klient]')
            .replace(/\{\{\s*created_date\s*\}\}/gi, new Intl.DateTimeFormat('de-DE').format(new Date()));
        const watermarkUrl = safeMediaUrl(letterhead.watermark_url);
        const watermark = letterhead.watermark_enabled && watermarkUrl
            ? `<img class="form-usage-watermark" src="${escapeHtml(watermarkUrl)}" alt="" style="opacity:${clamp(letterhead.watermark_opacity, 0.02, 0.35, 0.12)};width:${clamp(letterhead.watermark_width, 20, 100, 60)}%">`
            : '';
        const alignment = ['left', 'center', 'right'].includes(letterhead.alignment) ? letterhead.alignment : 'left';
        const header = [
            letterhead.show_practice_name !== false && letterhead.practice_name ? `<div class="form-usage-practice">${escapeHtml(letterhead.practice_name)}</div>` : '',
            letterhead.show_form_title !== false && letterhead.form_title ? `<h2>${escapeHtml(letterhead.form_title)}</h2>` : '',
            letterhead.show_subtitle !== false && letterhead.subtitle ? `<p>${escapeHtml(letterhead.subtitle)}</p>` : '',
            letterhead.show_context_line !== false && contextLine ? `<small data-context-line>${escapeHtml(contextLine)}</small>` : ''
        ].join('');
        const body = schema.filter((item) => item && String(item.type || '').toLowerCase() !== 'letterhead')
            .map((item) => renderSchemaItem(item, 0)).join('');

        preview.innerHTML = watermark + `<header class="form-usage-letterhead" style="text-align:${alignment}">${header}</header>` + body;
        status.textContent = '';
    }

    function renderSchemaItem(item, depth) {
        const type = String(item.type || 'text').toLowerCase();
        if (type === 'section') {
            const children = Array.isArray(item.items) ? item.items : [];
            return `<section class="form-usage-section" style="--section-depth:${Math.min(depth, 4)}">
                ${String(item.label || '').trim() ? `<h3>${escapeHtml(item.label)}</h3>` : ''}
                ${item.description ? `<p class="form-usage-section-description">${escapeHtml(item.description)}</p>` : ''}
                ${children.map((child) => renderSchemaItem(child, depth + 1)).join('')}
            </section>`;
        }

        if (type === 'static_text') {
            const fontSize = clamp(item.font_size, 8, 120, 14);
            const alignment = ['left', 'center', 'right'].includes(item.alignment) ? item.alignment : 'left';
            const style = `font-size:${fontSize}px;text-align:${alignment};${item.bold ? 'font-weight:700;' : ''}${item.italic ? 'font-style:italic;' : ''}${item.underline ? 'text-decoration:underline;' : ''}`;
            return `<div class="form-usage-static-text" style="${style}">${escapeHtml(item.content || item.label || '').replace(/\n/g, '<br>')}</div>`;
        }

        if (type === 'article_list' || type === 'menu_list') {
            const selected = Array.isArray(item.selected_items) ? item.selected_items : [];
            if (type === 'menu_list') {
                const menus = selected.map((menu) => {
                    const articles = sortMenuArticles(menu.articles, item.menu_sort_order);
                    const rows = articles.map((article, index) => `<li><span class="form-usage-menu-number">${index + 1}.</span><strong class="form-usage-menu-name">${escapeHtml(article.name || '')}</strong><small class="form-usage-menu-description">${escapeHtml(article.description || '')}</small><strong class="form-usage-menu-price">${formatMenuPrice(article.base_price)}</strong></li>`).join('');
                    const title = item.show_menu_title !== false ? `<h4>${escapeHtml(menu.name || 'Menü')}</h4>` : '';
                    return `<section class="form-usage-menu">${title}${menu.description ? `<p>${escapeHtml(menu.description)}</p>` : ''}<ol>${rows || '<li>Keine Artikel zugeordnet.</li>'}</ol></section>`;
                }).join('');
                return `<section class="form-usage-catalog"><h3>${escapeHtml(item.label || 'Menü')}</h3>${menus || '<p>Keine Menüs ausgewählt.</p>'}</section>`;
            }
            const items = selected.map((entry) => {
                const detail = [entry.plu ? `PLU ${entry.plu}` : '', entry.description || ''].filter(Boolean).join(' · ');
                return `<li><strong>${escapeHtml(entry.name || '')}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</li>`;
            }).join('');
            return `<section class="form-usage-catalog"><h3>${escapeHtml(item.label || (type === 'article_list' ? 'Artikel' : 'Menü'))}</h3>${items ? `<ul>${items}</ul>` : '<p>Keine Einträge ausgewählt.</p>'}</section>`;
        }

        const key = String(item.field_key || '').trim();
        if (!key) return '';
        const label = escapeHtml(item.label || key);
        const required = Boolean(item.required);
        const requiredMark = required ? ' <span aria-hidden="true">*</span>' : '';
        const name = escapeHtml(key);
        const placeholder = escapeHtml(item.placeholder || '');
        let control = '';

        if (type === 'radio' || type === 'checkbox_single' || type === 'checkbox_multiple' || type === 'select') {
            const options = Array.isArray(item.options) ? item.options : [];
            if (type === 'select') {
                control = `<select id="form-field-${name}" name="${name}" data-field-key="${name}" data-field-type="select" ${required ? 'required' : ''}><option value="">Auswählen …</option>${options.map((option) => `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`).join('')}</select>`;
            } else {
                const inputType = type === 'radio' ? 'radio' : 'checkbox';
                const multiple = type === 'checkbox_multiple';
                control = `<div class="form-usage-options">${options.map((option) => `<label><input type="${inputType}" name="${name}${multiple ? '[]' : ''}" value="${escapeHtml(option)}" data-field-key="${name}" data-field-type="${type}" ${required && type === 'radio' ? 'required' : ''}><span>${escapeHtml(option)}</span></label>`).join('')}</div>`;
            }
        } else if (type === 'textarea') {
            control = `<textarea id="form-field-${name}" name="${name}" data-field-key="${name}" data-field-type="textarea" placeholder="${placeholder}" ${required ? 'required' : ''}></textarea>`;
        } else {
            const inputType = type === 'number' ? 'number' : 'text';
            const step = type === 'number' ? ' step="any" inputmode="decimal"' : (type === 'date' ? ' inputmode="numeric" placeholder="TT.MM.JJJJ"' : ` placeholder="${placeholder}"`);
            control = `<input id="form-field-${name}" type="${inputType}" name="${name}" data-field-key="${name}" data-field-type="${escapeHtml(type)}"${step}${required ? ' required' : ''}>`;
        }

        return `<div class="form-usage-field${item.width === 'half' ? ' is-half' : ''}">
            <label class="form-usage-label"${type !== 'radio' && type !== 'checkbox_single' && type !== 'checkbox_multiple' ? ` for="form-field-${name}"` : ''}>${label}${requiredMark}</label>
            ${control}
            ${item.help_text ? `<small>${escapeHtml(item.help_text)}</small>` : ''}
            <span class="form-usage-field-error" data-field-error="${name}"></span>
        </div>`;
    }

    async function generatePdf(event) {
        event.preventDefault();
        const template = selectedTemplate();
        if (!template || !form.reportValidity()) return;

        const values = {};
        const fields = new Map();
        form.querySelectorAll('[data-field-key]').forEach((control) => {
            const key = control.dataset.fieldKey;
            if (!fields.has(key)) fields.set(key, []);
            fields.get(key).push(control);
        });
        for (const [key, controls] of fields) {
            const type = controls[0].dataset.fieldType;
            if (type === 'checkbox_multiple') {
                const selected = controls.filter((control) => control.checked).map((control) => control.value);
                if (selected.length) values[key] = selected;
                const definition = findField(template.schema_json, key);
                if (definition?.required && selected.length === 0) {
                    status.textContent = `Bitte wähle mindestens eine Option für „${definition.label || key}“.`;
                    return;
                }
            } else if (type === 'checkbox_single') {
                const selected = controls.find((control) => control.checked);
                if (selected) values[key] = selected.value;
                const definition = findField(template.schema_json, key);
                if (definition?.required && !selected) {
                    status.textContent = `Bitte bestätige „${definition.label || key}“.`;
                    return;
                }
            } else if (type === 'radio') {
                const selected = controls.find((control) => control.checked);
                if (selected) values[key] = selected.value;
            } else {
                values[key] = controls[0].value;
            }
        }

        generateButton.disabled = true;
        status.textContent = 'PDF wird erstellt …';
        try {
            const response = await fetch(config.pdf_url || '/form-use/pdf', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/pdf, application/json',
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': config.csrf_token || ''
                },
                body: JSON.stringify({
                    template_id: template.id,
                    version_id: template.version_id,
                    client_name: clientNameInput.value.trim(),
                    values
                })
            });
            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.message || 'PDF konnte nicht erstellt werden.');
            }
            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = `${template.template_key || 'formular'}-ausgefuellt-v${template.version_no}.pdf`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(objectUrl);
            status.textContent = 'PDF wurde erstellt.';
            window.adminShowNotification?.('success', 'Ausgefülltes Formular als PDF erstellt.');
        } catch (error) {
            status.textContent = error.message || 'PDF konnte nicht erstellt werden.';
            window.adminShowNotification?.('error', status.textContent);
        } finally {
            generateButton.disabled = false;
        }
    }

    function selectedTemplate() {
        return templates.find((template) => String(template.id) === templateSelect.value) || null;
    }

    function updateContextLine() {
        const template = selectedTemplate();
        if (!template) return;
        const letterhead = (Array.isArray(template.schema_json) ? template.schema_json : [])
            .find((item) => item && String(item.type || '').toLowerCase() === 'letterhead');
        const context = preview.querySelector('[data-context-line]');
        if (!letterhead || !context || letterhead.show_context_line === false) return;
        context.textContent = String(letterhead.context_line || '')
            .replace(/\{\{\s*name\s*\}\}/gi, clientNameInput.value.trim() || '[Klient]')
            .replace(/\{\{\s*created_date\s*\}\}/gi, new Intl.DateTimeFormat('de-DE').format(new Date()));
    }

    function findField(items, fieldKey) {
        for (const item of Array.isArray(items) ? items : []) {
            if (!item || typeof item !== 'object') continue;
            if (item.field_key === fieldKey) return item;
            const nested = findField(item.items, fieldKey);
            if (nested) return nested;
        }
        return null;
    }

    function sortMenuArticles(articles, order) {
        return [...(Array.isArray(articles) ? articles : [])].sort((left, right) => {
            if (order === 'alphabetical') return String(left.name || '').localeCompare(String(right.name || ''), 'de');
            if (order === 'plu') return (Number(left.plu) || 0) - (Number(right.plu) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
            if (order === 'price') return (Number(left.base_price) || 0) - (Number(right.base_price) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
            return (Number(left.sort_order) || 0) - (Number(right.sort_order) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
        });
    }

    function formatMenuPrice(value) {
        const price = Number(value);
        return Number.isFinite(price) ? `${price.toFixed(2).replace('.', ',')} EUR` : '';
    }

    function safeMediaUrl(value) {
        const url = String(value || '').trim();
        return /^\/storage\/media\/[A-Za-z0-9._/-]+$/.test(url) && !url.includes('..') ? url : '';
    }

    function clamp(value, min, max, fallback) {
        const number = Number(value);
        return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
    }
})();