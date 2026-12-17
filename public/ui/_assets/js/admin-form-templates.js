/**
 * admin-form-templates.js
 * Template management UI logic
 */

class AdminSessionTemplatesUI {
  static AUTO_CONTEXT_LINE_TEMPLATE = 'Klient: {{name}} | Erstellt am: {{created_date}}';

  constructor() {
    this.config = window.__ADMIN_TEMPLATES_CONFIG || {};
    this.currentPage = 1;
    this.perPage = 20;
    this.currentDetailTemplateId = null;
    this.currentVersions = [];
    this.searchQuery = '';
    this.lastFocusedBeforeModal = null;
    this.editorIdCounter = 0;
    this.editorMode = 'visual';
    this.suspendDraftSave = false;
    this.catalogs = { articles: [], menus: [] };
    this.selectedEditorNode = { kind: 'letterhead' };
    this.activeSectionId = null;
    this.editorState = this.createEmptyEditorState();
    this.filters = {
      active_only: false,
      my_templates: false,
      sort: 'name_asc'
    };

    this.elements = this.cacheElements();
    this.bindEvents();
    this.loadEditorCatalogs();
    this.loadTemplates();
    this.initializeFromConfig();
  }

  cacheElements() {
    return {
      searchInput: document.getElementById('searchInput'),
      filterPanel: document.getElementById('filterPanel'),
      btnToggleFilters: document.getElementById('btnToggleFilters'),
      filterActive: document.getElementById('filterActive'),
      filterMyTemplates: document.getElementById('filterMyTemplates'),
      sortSelect: document.getElementById('sortSelect'),
      btnResetFilters: document.getElementById('btnResetFilters'),

      templatesList: document.getElementById('templatesList'),
      deepLinkNotice: document.getElementById('templateDeepLinkNotice'),
      paginationContainer: document.getElementById('paginationContainer'),
      paginationText: document.getElementById('paginationText'),
      btnPrevPage: document.getElementById('btnPrevPage'),
      btnNextPage: document.getElementById('btnNextPage'),

      btnCreateTemplate: document.getElementById('btnCreateTemplate'),

      templateModal: document.getElementById('templateModal'),
      templateModalTitle: document.getElementById('templateModalTitle'),
      templateForm: document.getElementById('templateForm'),
      fieldTemplateKey: document.getElementById('fieldTemplateKey'),
      fieldName: document.getElementById('fieldName'),
      fieldDescription: document.getElementById('fieldDescription'),
      fieldIsActive: document.getElementById('fieldIsActive'),
      btnCloseTemplateModal: document.getElementById('btnCloseTemplateModal'),
      btnCancelTemplate: document.getElementById('btnCancelTemplate'),

      detailModal: document.getElementById('detailModal'),
      detailModalTitle: document.getElementById('detailModalTitle'),
      btnCloseDetailModal: document.getElementById('btnCloseDetailModal'),
      detailKey: document.getElementById('detailKey'),
      detailName: document.getElementById('detailName'),
      detailStatus: document.getElementById('detailStatus'),
      detailCurrentVersion: document.getElementById('detailCurrentVersion'),
      detailCreatedAt: document.getElementById('detailCreatedAt'),
      detailUpdatedAt: document.getElementById('detailUpdatedAt'),
      detailDescription: document.getElementById('detailDescription'),

      metadataForm: document.getElementById('metadataForm'),
      editName: document.getElementById('editName'),
      editDescription: document.getElementById('editDescription'),
      editIsActive: document.getElementById('editIsActive'),
      btnCancelMetadata: document.getElementById('btnCancelMetadata'),

      versionsList: document.getElementById('versionsList'),
      btnPublishVersion: document.getElementById('btnPublishVersion'),

      publishModal: document.getElementById('publishModal'),
      publishForm: document.getElementById('publishForm'),
      schemaJsonInput: document.getElementById('schemaJsonInput'),
      validateBeforePublish: document.getElementById('validateBeforePublish'),
      btnClosePublishModal: document.getElementById('btnClosePublishModal'),
      btnCancelPublish: document.getElementById('btnCancelPublish'),
      btnValidateSchema: document.getElementById('btnValidateSchema'),

      btnEditorModeVisual: document.getElementById('btnEditorModeVisual'),
      btnEditorModeJson: document.getElementById('btnEditorModeJson'),
      btnAddSection: document.getElementById('btnAddSection'),
      btnSelectLetterhead: document.getElementById('btnSelectLetterhead'),
      btnDeleteActiveSection: document.getElementById('btnDeleteActiveSection'),
      btnSyncFromJson: document.getElementById('btnSyncFromJson'),
      btnFormatJson: document.getElementById('btnFormatJson'),
      visualView: document.getElementById('templateEditorVisualView'),
      jsonView: document.getElementById('templateEditorJsonView'),
      letterheadPreview: document.getElementById('templateEditorLetterheadPreview'),
      sectionsRoot: document.getElementById('templateEditorSections'),
      inspectorRoot: document.getElementById('templateEditorInspector'),
      paletteButtons: Array.from(document.querySelectorAll('.template-editor-palette-btn')),

    };
  }

  bindEvents() {
    this.elements.searchInput?.addEventListener('input', (e) => {
      clearTimeout(this.searchTimeout);
      this.searchTimeout = setTimeout(() => {
        this.searchQuery = e.target.value;
        this.currentPage = 1;
        this.loadTemplates();
      }, 300);
    });

    this.elements.btnToggleFilters?.addEventListener('click', () => {
      const isHidden = this.elements.filterPanel.hidden;
      this.elements.filterPanel.hidden = !isHidden;
      this.elements.btnToggleFilters.setAttribute('aria-expanded', !isHidden);
    });

    this.elements.filterActive?.addEventListener('change', (e) => {
      this.filters.active_only = e.target.checked;
      this.currentPage = 1;
      this.loadTemplates();
    });

    this.elements.filterMyTemplates?.addEventListener('change', (e) => {
      this.filters.my_templates = e.target.checked;
      this.currentPage = 1;
      this.loadTemplates();
    });

    this.elements.sortSelect?.addEventListener('change', (e) => {
      this.filters.sort = e.target.value;
      this.currentPage = 1;
      this.loadTemplates();
    });

    this.elements.btnResetFilters?.addEventListener('click', () => {
      this.filters = { active_only: false, my_templates: false, sort: 'name_asc' };
      this.searchQuery = '';
      this.currentPage = 1;
      this.elements.filterActive.checked = false;
      this.elements.filterMyTemplates.checked = false;
      this.elements.sortSelect.value = 'name_asc';
      this.elements.searchInput.value = '';
      this.loadTemplates();
    });

    this.elements.btnPrevPage?.addEventListener('click', () => {
      if (this.currentPage > 1) {
        this.currentPage--;
        this.loadTemplates();
      }
    });

    this.elements.btnNextPage?.addEventListener('click', () => {
      this.currentPage++;
      this.loadTemplates();
    });

    this.elements.btnCreateTemplate?.addEventListener('click', () => {
      this.openCreateTemplateModal();
    });

    this.elements.templateForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitTemplateForm();
    });

    this.elements.btnCloseTemplateModal?.addEventListener('click', () => {
      this.closeModal(this.elements.templateModal);
    });

    this.elements.btnCancelTemplate?.addEventListener('click', () => {
      this.closeModal(this.elements.templateModal);
    });

    this.elements.btnCloseDetailModal?.addEventListener('click', () => {
      this.closeModal(this.elements.detailModal);
    });

    this.elements.metadataForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitMetadataForm();
    });

    this.elements.btnCancelMetadata?.addEventListener('click', () => {
      this.switchTab('overview');
    });

    this.elements.btnPublishVersion?.addEventListener('click', () => {
      this.openEditorRoute();
    });

    this.elements.publishForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitPublishForm();
    });

    this.elements.btnValidateSchema?.addEventListener('click', () => {
      this.validateSchemaJson();
    });

    this.elements.btnClosePublishModal?.addEventListener('click', () => {
      this.closeModal(this.elements.publishModal);
    });

    this.elements.btnCancelPublish?.addEventListener('click', () => {
      this.closeModal(this.elements.publishModal);
    });

    [this.elements.templateModal, this.elements.detailModal, this.elements.publishModal].forEach((modal) => {
      modal?.addEventListener('click', (e) => {
        if (e.target === modal) {
          this.closeModal(modal);
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (e.target.classList.contains('modal-tab-btn')) {
        this.switchTab(e.target.getAttribute('data-tab'));
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeAllModals();
      }
    });

    this.elements.btnEditorModeVisual?.addEventListener('click', () => {
      this.setEditorMode('visual');
    });

    this.elements.btnEditorModeJson?.addEventListener('click', () => {
      this.setEditorMode('json');
    });

    this.elements.btnAddSection?.addEventListener('click', () => {
      this.addSection();
    });

    this.elements.btnSelectLetterhead?.addEventListener('click', () => {
      this.selectLetterhead();
    });

    this.elements.btnDeleteActiveSection?.addEventListener('click', () => {
      this.deleteActiveSection();
    });

    this.elements.btnSyncFromJson?.addEventListener('click', () => {
      this.loadEditorFromJson();
    });

    this.elements.btnFormatJson?.addEventListener('click', () => {
      this.formatSchemaJson();
    });

    this.elements.paletteButtons.forEach((button) => {
      button.addEventListener('click', () => {
        this.addFieldToActiveSection(button.getAttribute('data-field-type'));
      });
    });

    this.elements.sectionsRoot?.addEventListener('click', (e) => {
      const actionEl = e.target.closest('[data-editor-action]');
      if (actionEl) {
        e.preventDefault();
        this.handleEditorAction(actionEl);
        return;
      }

      const fieldCard = e.target.closest('[data-field-id]');
      if (fieldCard) {
        this.selectField(fieldCard.getAttribute('data-section-id'), fieldCard.getAttribute('data-field-id'));
        return;
      }

      const sectionCard = e.target.closest('[data-section-id]');
      if (sectionCard) {
        this.selectSection(sectionCard.getAttribute('data-section-id'));
      }
    });

    this.elements.sectionsRoot?.addEventListener('dragstart', (event) => {
      const handle = event.target.closest('[data-default-item-drag]');
      if (!handle || !event.dataTransfer) return;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', JSON.stringify({
        sectionId: handle.getAttribute('data-section-id'),
        fieldId: handle.getAttribute('data-field-id'),
        index: Number(handle.getAttribute('data-default-item-index'))
      }));
      handle.closest('[data-default-item-row]')?.classList.add('is-dragging');
    });

    this.elements.sectionsRoot?.addEventListener('dragover', (event) => {
      const row = event.target.closest('[data-default-item-row]');
      if (!row) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });

    this.elements.sectionsRoot?.addEventListener('drop', (event) => {
      const row = event.target.closest('[data-default-item-row]');
      if (!row || !event.dataTransfer) return;
      event.preventDefault();
      try {
        const source = JSON.parse(event.dataTransfer.getData('text/plain') || '{}');
        if (source.sectionId === row.getAttribute('data-section-id') && source.fieldId === row.getAttribute('data-field-id')) {
          this.moveDefaultItem(source.sectionId, source.fieldId, Number(source.index), Number(row.getAttribute('data-default-item-index')));
        }
      } catch (_error) {
        return;
      }
    });

    this.elements.sectionsRoot?.addEventListener('dragend', () => {
      this.elements.sectionsRoot.querySelectorAll('.is-dragging').forEach((row) => row.classList.remove('is-dragging'));
    });

    this.elements.letterheadPreview?.addEventListener('click', () => {
      this.selectLetterhead();
    });

    this.elements.visualView?.addEventListener('click', (event) => {
      if (event.target.closest('.template-editor-signature-preview')) {
        this.selectLetterhead('letterhead-signature');
      }
    });

    this.elements.inspectorRoot?.addEventListener('input', (e) => {
      this.handleInspectorInput(e.target);
    });

    this.elements.inspectorRoot?.addEventListener('change', (e) => {
      this.handleInspectorInput(e.target);
    });

    this.elements.schemaJsonInput?.addEventListener('input', () => {
      if (this.editorMode === 'json') this.saveEditorDraft();
    });
  }

  async loadEditorCatalogs() {
    const catalogs = [
      { key: 'media', url: '/images/data?is_active=1', collection: 'media' }
    ];

    await Promise.all(catalogs.map(async (catalog) => {
      try {
        const response = await fetch(catalog.url, { headers: { Accept: 'application/json' } });
        if (!response.ok) return;
        const payload = await response.json();
        this.catalogs[catalog.key] = payload.data?.[catalog.collection]
          || payload[catalog.collection]
          || (Array.isArray(payload.data) ? payload.data : []);
      } catch (_error) {
        this.catalogs[catalog.key] = [];
      }
    }));

    if (this.selectedEditorNode.kind === 'field' || this.selectedEditorNode.kind === 'letterhead') this.renderInspector();
  }

  async loadTemplates() {
    this.elements.templatesList.innerHTML = '<div class="templates-loading"><span class="spinner"></span> Lade Formulare...</div>';

    try {
      const params = new URLSearchParams({
        page: this.currentPage,
        per_page: this.perPage,
        q: this.searchQuery,
        active_only: this.filters.active_only ? '1' : '0',
        ...(this.filters.sort && { sort: this.filters.sort })
      });

      const response = await fetch(`/form-templates/data?${params}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = this.unwrapApiPayload(await response.json());
      this.renderTemplatesList(payload.data || []);
      this.updatePagination(payload.pagination || {});
    } catch (error) {
      console.error('Error loading templates:', error);
      this.elements.templatesList.innerHTML = '<div class="templates-loading"><strong>Fehler beim Laden der Formulare</strong></div>';
      this.showNotification('Fehler beim Laden der Formulare', 'error');
    }
  }

  async initializeFromConfig() {
    const templateId = Number(this.config.initial_template_id || 0);
    if (templateId <= 0) {
      return;
    }

    const initialTab = ['overview', 'metadata', 'versions'].includes(this.config.initial_tab)
      ? this.config.initial_tab
      : 'overview';
    const initialVersionNo = this.config.initial_editor_version_no ? String(this.config.initial_editor_version_no) : null;

    if (this.config.open_editor_on_load) {
      await this.openEditorForTemplate(templateId, initialVersionNo);
      return;
    }

    await this.openDetailModal(String(templateId), initialTab);
  }

  renderTemplatesList(templates) {
    if (!Array.isArray(templates)) {
      this.elements.templatesList.innerHTML = '<div class="templates-loading"><strong>Ungültige Serverantwort</strong></div>';
      this.showNotification('Unerwartetes Antwortformat beim Laden der Formulare', 'error');
      return;
    }

    if (templates.length === 0) {
      this.elements.templatesList.innerHTML = '<div class="templates-loading">Keine Formulare gefunden.</div>';
      return;
    }

    const html = templates.map((template) => this.renderTemplateCard(template)).join('');
    this.elements.templatesList.innerHTML = html;

    document.querySelectorAll('.btn-edit-template').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openDetailModal(btn.getAttribute('data-id'));
      });
    });

    document.querySelectorAll('.btn-delete-template').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (confirm('Formular wirklich soft-löschen? Dies kann nicht rückgängig gemacht werden.')) {
          this.deleteTemplate(btn.getAttribute('data-id'));
        }
      });
    });

    document.querySelectorAll('.btn-toggle-active').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.toggleTemplateActive(btn.getAttribute('data-id'), btn.getAttribute('data-active') !== '1');
      });
    });
  }

  renderTemplateCard(template) {
    const isActive = template.is_active ? '1' : '0';
    const statusClass = template.is_active ? 'is-active' : 'is-inactive';
    const statusText = template.is_active ? 'Aktiv' : 'Inaktiv';
    const toggleButtonText = template.is_active ? 'Deaktivieren' : 'Aktivieren';
    const toggleButtonClass = template.is_active ? 'btn-secondary' : 'btn-primary';
    const currentVersion = Number(template.current_version || 0);
    const currentVersionText = currentVersion > 0 ? currentVersion : '-';

    return `
      <div class="template-card">
        <div class="template-card-header">
          <h3 class="template-card-title">${this.escapeHtml(template.name)}</h3>
          <span class="template-card-status ${statusClass}">${statusText}</span>
        </div>
        <p class="template-card-description">${this.escapeHtml(template.description)}</p>
        <div class="template-card-meta">
          <div class="template-card-meta-item">
            <span class="template-card-meta-label">Version:</span>
            <span class="template-card-meta-value">${currentVersionText}</span>
          </div>
          <div class="template-card-meta-item">
            <span class="template-card-meta-label">Erstellt:</span>
            <span>${this.formatDate(template.created_at)}</span>
          </div>
        </div>
        <div class="template-card-actions">
          <button type="button" class="btn btn-secondary btn-sm btn-edit-template" data-id="${template.id}">
            Bearbeiten
          </button>
          <button type="button" class="btn ${toggleButtonClass} btn-sm btn-toggle-active" data-id="${template.id}" data-active="${isActive}">
            ${toggleButtonText}
          </button>
          <button type="button" class="btn btn-danger btn-sm btn-delete-template" data-id="${template.id}">
            Löschen
          </button>
        </div>
      </div>
    `;
  }

  updatePagination(pagination) {
    const total = pagination.total || 0;
    const currentPage = pagination.page || 1;
    const perPage = pagination.per_page || this.perPage;
    const totalPages = Math.ceil(total / perPage);

    if (total <= perPage) {
      this.elements.paginationContainer.hidden = true;
      return;
    }

    this.elements.paginationContainer.hidden = false;
    this.elements.paginationText.textContent = `Seite ${currentPage} von ${totalPages}`;
    this.elements.btnPrevPage.disabled = currentPage <= 1;
    this.elements.btnNextPage.disabled = currentPage >= totalPages;
  }

  openCreateTemplateModal() {
    this.elements.templateModalTitle.textContent = 'Neues Formular';
    this.elements.templateForm.reset();
    this.elements.templateForm.removeAttribute('data-edit-id');
    this.elements.fieldTemplateKey.disabled = false;
    this.clearFormErrors();
    this.openModal(this.elements.templateModal);
  }

  async openDetailModal(templateId, initialTab = 'overview') {
    this.currentDetailTemplateId = templateId;
    this.clearDeepLinkNotice();
    try {
      const response = await fetch(`/form-templates/data/${templateId}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        const error = new Error(response.status === 404
          ? 'Die verlinkte Vorlage wurde nicht gefunden.'
          : 'Die verlinkte Vorlage konnte nicht geladen werden.');
        error.status = response.status;
        throw error;
      }

      const payload = this.unwrapApiPayload(await response.json());
      const template = payload.template || payload.data || null;

      if (!template || typeof template !== 'object') {
        throw new Error('Ungültige Serverantwort');
      }

      this.elements.detailKey.textContent = template.template_key;
      this.elements.detailName.textContent = template.name;
      this.elements.detailStatus.textContent = template.is_active ? 'Aktiv' : 'Inaktiv';
      this.elements.detailCurrentVersion.textContent = Number(template.current_version || 0) > 0
        ? String(template.current_version)
        : '-';
      this.elements.detailCreatedAt.textContent = this.formatDate(template.created_at);
      this.elements.detailUpdatedAt.textContent = this.formatDate(template.updated_at);
      this.elements.detailDescription.textContent = template.description;

      this.elements.editName.value = template.name;
      this.elements.editDescription.value = template.description;
      this.elements.editIsActive.checked = !!template.is_active;

      await this.loadVersions(templateId);

      this.clearFormErrors();
      this.switchTab(initialTab);
      this.openModal(this.elements.detailModal);
    } catch (error) {
      console.error('Error loading template detail:', error);
      this.showDeepLinkNotice(error.message || 'Die verlinkte Vorlage konnte nicht geladen werden.');
      this.currentDetailTemplateId = null;
      window.history.replaceState({}, '', '/form-templates');
    }
  }

  clearDeepLinkNotice() {
    if (!this.elements.deepLinkNotice) return;
    this.elements.deepLinkNotice.hidden = true;
    this.elements.deepLinkNotice.innerHTML = '';
  }

  showDeepLinkNotice(message) {
    if (!this.elements.deepLinkNotice) {
      this.showNotification(message, 'error');
      return;
    }
    this.elements.deepLinkNotice.innerHTML = `<strong>Vorlage nicht geöffnet</strong><p>${this.escapeHtml(message)}</p>`;
    this.elements.deepLinkNotice.hidden = false;
    this.elements.deepLinkNotice.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  async loadVersions(templateId) {
    try {
      const response = await fetch(`/form-templates/data/${templateId}/versions`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = this.unwrapApiPayload(await response.json());
      const versions = payload.versions || payload.data || [];

      if (!Array.isArray(versions)) {
        throw new Error('Ungültige Serverantwort');
      }

      this.currentVersions = versions;

      const html = versions.map((version, idx) => {
        const creatorName = String(version.created_by_name || '').trim();
        const creatorText = creatorName !== ''
          ? creatorName
          : (version.created_by_user_id ? `User ${version.created_by_user_id}` : 'Unbekannt');

        return `
        <div class="version-item ${idx === 0 ? 'is-current' : ''}">
          <div class="version-header">
            <span class="version-number">Version ${version.version_no}</span>
            ${idx === 0 ? '<span class="version-badge">In Verwendung</span>' : ''}
          </div>
          <div class="version-meta">
            <span>Veröffentlicht: ${this.formatDate(version.published_at)}</span>
            <span>Erstellt von: ${this.escapeHtml(creatorText)}</span>
          </div>
          <div class="version-actions">
            <a class="btn btn-secondary btn-sm" href="/form-templates/${templateId}/editor/${encodeURIComponent(String(version.version_no))}">
              Im Editor öffnen
            </a>
            <a class="btn btn-secondary btn-sm" href="/form-templates/data/${templateId}/versions/${version.id}/pdf" target="_blank" rel="noopener">
              PDF exportieren
            </a>
          </div>
        </div>
      `;
      }).join('');

      this.elements.versionsList.innerHTML = html || '<div class="loading-state">Keine Versionen vorhanden.</div>';
    } catch (error) {
      console.error('Error loading versions:', error);
      this.elements.versionsList.innerHTML = '<div class="loading-state">Fehler beim Laden der Versionen.</div>';
    }
  }

  async showVersionSchema(versionId) {
    if (!this.currentDetailTemplateId || !versionId) {
      return;
    }

    try {
      const response = await fetch(`/form-templates/data/${this.currentDetailTemplateId}/versions/${versionId}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = this.unwrapApiPayload(await response.json());
      const version = payload.version || payload.data || null;
      const schema = Array.isArray(version?.schema_json) ? version.schema_json : [];
      this.elements.schemaJsonInput.value = JSON.stringify(schema, null, 2);
      this.loadEditorFromJson();
      this.setEditorMode('json');
      this.openModal(this.elements.publishModal);
    } catch (error) {
      console.error('Error loading schema version:', error);
      this.showNotification('Fehler beim Laden des Schemas', 'error');
    }
  }

  async openPublishModal(preferredVersionId = null) {
    this.suspendDraftSave = true;
    this.clearFormErrors();
    this.resetEditorState();

    const versionIdToLoad = preferredVersionId || this.currentVersions[0]?.id || null;
    let loadedVersion = false;

    if (versionIdToLoad) {
      try {
        await this.loadSchemaForVersion(versionIdToLoad);
        loadedVersion = true;
      } catch (error) {
        console.warn('Unable to load latest version schema, falling back to default editor state.', error);
      }
    }

    this.syncJsonFromEditor();
    this.setEditorMode('visual');
    if (!loadedVersion) {
      this.restoreEditorDraft();
    }
    this.suspendDraftSave = false;
    this.saveEditorDraft();
    this.openModal(this.elements.publishModal);
  }

  openEditorRoute() {
    if (!this.currentDetailTemplateId) {
      return;
    }

    window.location.href = `/form-templates/${this.currentDetailTemplateId}/editor`;
  }

  async openEditorForTemplate(templateId, versionNo = null) {
    this.currentDetailTemplateId = String(templateId);
    this.clearDeepLinkNotice();

    try {
      const response = await fetch(`/form-templates/data/${templateId}`, {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        const error = new Error(response.status === 404
          ? 'Die verlinkte Vorlage wurde nicht gefunden.'
          : 'Der Vorlageneditor konnte nicht geladen werden.');
        error.status = response.status;
        throw error;
      }

      const payload = this.unwrapApiPayload(await response.json());
      const template = payload.template || payload.data || null;
      if (!template || typeof template !== 'object') {
        throw new Error('Ungültige Serverantwort');
      }

      this.currentDetailTemplateId = String(template.id || templateId);
      await this.loadVersions(this.currentDetailTemplateId);

      let versionId = null;
      if (versionNo) {
        const exactVersion = this.currentVersions.find((version) => String(version.version_no) === String(versionNo));
        if (!exactVersion) {
          throw new Error(`Version ${versionNo} wurde für diese Vorlage nicht gefunden.`);
        }
        versionId = exactVersion.id;
      }

      await this.openPublishModal(versionId);
    } catch (error) {
      console.error('Error opening editor route:', error);
      this.showDeepLinkNotice(error.message || 'Der Vorlageneditor konnte nicht geladen werden.');
      this.currentDetailTemplateId = null;
      window.history.replaceState({}, '', '/form-templates');
    }
  }

  async loadSchemaForVersion(versionId) {
    const response = await fetch(`/form-templates/data/${this.currentDetailTemplateId}/versions/${versionId}?_=${Date.now()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const payload = this.unwrapApiPayload(await response.json());
    const version = payload.version || payload.data || null;
    const schema = Array.isArray(version?.schema_json) ? version.schema_json : [];
    this.applySchemaToEditor(schema);
  }

  async submitTemplateForm() {
    const isEdit = this.elements.templateForm.getAttribute('data-edit-id');
    const payload = {
      template_key: this.elements.fieldTemplateKey.value,
      name: this.elements.fieldName.value,
      description: this.elements.fieldDescription.value,
      is_active: this.elements.fieldIsActive.checked ? '1' : '0'
    };

    try {
      const method = isEdit ? 'PATCH' : 'POST';
      const url = isEdit
        ? `/form-templates/data/${isEdit}`
        : '/form-templates/data';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const error = await response.json();
        this.displayFormErrors(error.errors || {});
        throw new Error(error.message || 'Fehler beim Speichern');
      }

      this.showNotification(isEdit ? 'Formular aktualisiert' : 'Formular erstellt', 'success');
      this.closeModal(this.elements.templateModal);
      this.currentPage = 1;
      this.loadTemplates();
    } catch (error) {
      console.error('Error submitting template:', error);
      this.showNotification(error.message || 'Fehler beim Speichern des Formulars', 'error');
    }
  }

  async submitMetadataForm() {
    if (!this.currentDetailTemplateId) {
      return;
    }

    const payload = {
      name: this.elements.editName.value,
      description: this.elements.editDescription.value,
      is_active: this.elements.editIsActive.checked ? '1' : '0'
    };

    try {
      const response = await fetch(`/form-templates/data/${this.currentDetailTemplateId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const error = await response.json();
        this.displayFormErrors(error.errors || {}, 'editErrorName');
        throw new Error(error.message || 'Fehler beim Speichern');
      }

      this.showNotification('Formular aktualisiert', 'success');
      this.openDetailModal(this.currentDetailTemplateId);
    } catch (error) {
      console.error('Error updating metadata:', error);
      this.showNotification(error.message || 'Fehler beim Speichern', 'error');
    }
  }

  async submitPublishForm() {
    if (!this.currentDetailTemplateId) {
      return;
    }

    if (this.editorMode === 'visual') {
      this.syncJsonFromEditor();
    } else if (!this.loadEditorFromJson()) {
      return;
    }

    if (this.elements.validateBeforePublish.checked && !this.validateSchemaJson()) {
      return;
    }

    try {
      const schema = JSON.parse(this.elements.schemaJsonInput.value);
      const response = await fetch(`/form-templates/data/${this.currentDetailTemplateId}/versions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({ schema_json: schema })
      });

      if (!response.ok) {
        const error = await response.json();
        this.displayFormErrors(error.errors || {});
        throw new Error(error.message || 'Fehler beim Veröffentlichen');
      }

      this.clearEditorDraft();
      this.showNotification('Neue Version veröffentlicht', 'success');
      this.closeModal(this.elements.publishModal);
      await this.loadVersions(this.currentDetailTemplateId);
    } catch (error) {
      console.error('Error publishing version:', error);
      this.showNotification(error.message || 'Fehler beim Veröffentlichen', 'error');
    }
  }

  async deleteTemplate(templateId) {
    try {
      const response = await fetch(`/form-templates/data/${templateId}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      this.showNotification('Formular gelöscht', 'success');
      this.loadTemplates();
    } catch (error) {
      console.error('Error deleting template:', error);
      this.showNotification('Fehler beim Löschen des Formulars', 'error');
    }
  }

  async toggleTemplateActive(templateId, makeActive) {
    try {
      const response = await fetch(`/form-templates/data/${templateId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({ is_active: makeActive ? '1' : '0' })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      this.showNotification(makeActive ? 'Formular aktiviert' : 'Formular deaktiviert', 'success');
      this.loadTemplates();
    } catch (error) {
      console.error('Error toggling active status:', error);
      this.showNotification('Fehler beim Aktualisieren des Status', 'error');
    }
  }

  validateSchemaJson() {
    if (this.editorMode === 'visual') {
      this.syncJsonFromEditor();
    }

    const input = this.elements.schemaJsonInput.value.trim();

    if (!input) {
      const message = 'Schema-JSON ist erforderlich';
      this.setFieldError('errorSchemaJson', message);
      this.showNotification(message, 'error');
      return false;
    }

    try {
      const schema = JSON.parse(input);

      if (!Array.isArray(schema)) {
        throw new Error('Schema muss ein Array sein');
      }

      if (schema.length === 0) {
        throw new Error('Schema muss mindestens ein Element enthalten');
      }

      if (!this.schemaContainsValidField(schema)) {
        throw new Error('Schema muss mindestens ein Feld mit field_key und type enthalten');
      }

      this.clearFieldError('errorSchemaJson');
      this.showNotification('Schema ist gültig', 'success');
      return true;
    } catch (error) {
      this.setFieldError('errorSchemaJson', error.message);
      this.showNotification(error.message, 'error');
      return false;
    }
  }

  schemaContainsValidField(items) {
    if (!Array.isArray(items)) {
      return false;
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        continue;
      }

      const fieldKey = String(item.field_key || '').trim();
      const type = String(item.type || '').trim();
      if (fieldKey !== '' && type !== '' && !['section', 'group', 'letterhead', 'page_break'].includes(type)) {
        return true;
      }

      if (Array.isArray(item.items) && this.schemaContainsValidField(item.items)) {
        return true;
      }
    }

    return false;
  }

  createEmptyEditorState() {
    const firstSection = this.createSection('Sektion 1');

    return {
      letterhead: {
        practice_name: 'Restaurant Dionysos',
        form_title: 'Formularname',
        subtitle: '',
        context_line: AdminSessionTemplatesUI.AUTO_CONTEXT_LINE_TEMPLATE,
        contract_header_enabled: false,
        contract_provider_name: 'Henz Software Solutions',
        contract_provider_owner: 'Inhaber Christoph Henz',
        contract_provider_address: 'Güterberg 30a\n63739 Aschaffenburg',
        contract_provider_role: 'Auftragnehmer',
        contract_client_name_field: 'contractor_name',
        contract_client_owner_field: 'contractor_owner',
        contract_client_address_field: 'contractor_address',
        contract_client_role: 'Auftraggeber',
        alignment: 'left',
        show_practice_name: true,
        show_form_title: true,
        show_subtitle: true,
        show_context_line: true,
        signature_enabled: false,
        signature_left_label: 'Auftraggeber',
        signature_right_label: 'Auftragnehmer',
        signature_show_place_date: true,
        page_numbers_enabled: false,
        watermark_enabled: false,
        watermark_url: '',
        watermark_opacity: 0.12,
        watermark_width: 60
      },
      sections: [firstSection]
    };
  }

  resetEditorState() {
    this.editorState = this.createEmptyEditorState();
    this.activeSectionId = this.editorState.sections[0]?.id || null;
    this.selectedEditorNode = { kind: 'letterhead' };
    this.renderEditor();
  }

  createSection(label) {
    return {
      id: this.generateEditorId('section'),
      type: 'section',
      label: label ?? 'Sektion',
      description: '',
      optional: false,
      enabled_by_default: false,
      visibility_field_key: '',
      visibility_operator: 'equals',
      visibility_value: '',
      items: []
    };
  }

  createField(type) {
    const defaults = {
      text: { label: 'Textfeld', placeholder: 'Antwort eingeben' },
      textarea: { label: 'Mehrzeilige Antwort', placeholder: 'Antwort eingeben' },
      number: { label: 'Zahlenfeld', placeholder: '0' },
      date: { label: 'Datumsfeld', placeholder: '' },
      radio: { label: 'Radio-Auswahl', options: ['Option 1', 'Option 2'] },
      checkbox_single: { label: 'Checkbox', options: ['Ja, bestätigen'] },
      checkbox_multiple: { label: 'Mehrfachauswahl', options: ['Option 1', 'Option 2', 'Option 3'] },
      static_text: { label: 'Hinweistext', content: 'Hinweistext' },
      payment_data: { label: 'Zahlungsdaten' },
      page_break: { label: 'Seitenumbruch' },
      repeater: { label: 'Wiederholbare Liste', item_label: 'Eintrag', min_items: 0, max_items: 0, default_items: [], items: [{ field_key: 'description', type: 'text', label: 'Bezeichnung' }] },
      menu_list: { label: 'Menü einblenden', selected_items: [], menu_sort_order: 'menu', show_menu_title: true }
    };
    const fallback = defaults[type] || defaults.text;

    return {
      id: this.generateEditorId('field'),
      field_key: `${type}_${this.editorIdCounter}`.replace(/[^a-z0-9_]+/gi, '_').toLowerCase(),
      label: fallback.label,
      type,
      required: false,
      optional: false,
      enabled_by_default: false,
      toggle_label: '',
      width: 'full',
      flow: 'block',
      inline_width: 25,
      alignment: 'left',
      hide_label: false,
      help_text: '',
      placeholder: fallback.placeholder || '',
      default_value: '',
      min: '',
      max: '',
      decimals: '',
      options: Array.isArray(fallback.options) ? [...fallback.options] : [],
      content: fallback.content || '',
      font_size: 14,
      alignment: 'left',
      bold: ['text', 'textarea', 'number', 'date', 'repeater'].includes(type),
      underline: false,
      italic: false,
      selected_items: Array.isArray(fallback.selected_items) ? [...fallback.selected_items] : [],
      menu_sort_order: 'menu',
      show_menu_title: true,
      item_label: fallback.item_label || 'Eintrag',
      min_items: Number(fallback.min_items) || 0,
      max_items: Number(fallback.max_items) || 0,
      default_items: Array.isArray(fallback.default_items) ? fallback.default_items.map((item) => ({ ...item })) : [],
      list_style: 'cards',
      hide_item_labels: false,
      visibility_field_key: '',
      visibility_operator: 'equals',
      visibility_value: '',
      items: Array.isArray(fallback.items) ? fallback.items.map((item) => ({ ...item })) : []
    };
  }

  generateEditorId(prefix) {
    this.editorIdCounter += 1;
    return `${prefix}-${this.editorIdCounter}`;
  }

  setEditorMode(mode) {
    const nextMode = mode === 'json' ? 'json' : 'visual';
    const previousMode = this.editorMode;

    if (previousMode === 'json' && nextMode === 'visual') {
      const parsed = this.parseSchemaJsonForEditor();
      if (!parsed) {
        return false;
      }
      this.applySchemaToEditor(parsed, { render: false });
    }

    this.editorMode = nextMode;
    const isVisual = nextMode === 'visual';

    this.elements.visualView.hidden = !isVisual;
    this.elements.jsonView.hidden = isVisual;
    this.elements.btnEditorModeVisual.classList.toggle('is-active', isVisual);
    this.elements.btnEditorModeJson.classList.toggle('is-active', !isVisual);
    this.elements.btnEditorModeVisual.setAttribute('aria-selected', isVisual ? 'true' : 'false');
    this.elements.btnEditorModeJson.setAttribute('aria-selected', !isVisual ? 'true' : 'false');
    this.elements.visualView.closest('.template-editor-shell')?.classList.toggle('is-json-mode', !isVisual);
    if (this.elements.btnAddSection) {
      this.elements.btnAddSection.hidden = !isVisual;
    }

    if (!isVisual && previousMode !== 'json') {
      this.syncJsonFromEditor();
    }

    this.saveEditorDraft();
    return true;
  }

  parseSchemaJsonForEditor() {
    try {
      const schema = JSON.parse(this.elements.schemaJsonInput.value || '[]');
      if (!Array.isArray(schema)) {
        throw new Error('Schema muss ein Array sein');
      }
      this.clearFieldError('errorSchemaJson');
      return schema;
    } catch (error) {
      this.setFieldError('errorSchemaJson', `JSON-Fehler: ${error.message}`);
      this.showNotification('JSON kann nicht übernommen werden', 'error');
      return null;
    }
  }

  renderEditor(options = {}) {
    this.renderLetterheadPreview();
    this.renderSections();
    this.renderInspector();
    this.updateEditorActionState();
    this.syncJsonFromEditor();
    this.saveEditorDraft();

    if (options.focusSnapshot) {
      this.restoreInspectorFocus(options.focusSnapshot);
    }
  }

  createInspectorFocusSnapshot(target) {
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) {
      return null;
    }

    return {
      scope: target.getAttribute('data-inspector-scope') || '',
      prop: target.getAttribute('data-inspector-prop') || '',
      value: target.value,
      selectionStart: 'selectionStart' in target ? target.selectionStart : null,
      selectionEnd: 'selectionEnd' in target ? target.selectionEnd : null,
      openGroups: Array.from(this.elements.inspectorRoot?.querySelectorAll('details[data-inspector-group][open]') || [])
        .map((group) => group.getAttribute('data-inspector-group'))
    };
  }

  restoreInspectorFocus(snapshot) {
    if (!snapshot || !snapshot.scope || !snapshot.prop) {
      return;
    }

    this.elements.inspectorRoot?.querySelectorAll('details[data-inspector-group]').forEach((group) => {
      group.open = Array.isArray(snapshot.openGroups) && snapshot.openGroups.includes(group.getAttribute('data-inspector-group'));
    });
    const selector = `[data-inspector-scope="${snapshot.scope}"][data-inspector-prop="${snapshot.prop}"]`;
    const input = this.elements.inspectorRoot?.querySelector(selector);
    if (!(input instanceof HTMLElement)) {
      return;
    }

    input.focus();

    if ((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) && snapshot.selectionStart !== null && snapshot.selectionEnd !== null) {
      input.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
    }
  }

  renderLetterheadPreview() {
    const letterhead = this.editorState.letterhead;
    const page = this.elements.visualView.querySelector('.template-editor-page');
    page.querySelector('.template-editor-watermark')?.remove();
    const watermarkUrl = this.safeMediaUrl(letterhead.watermark_url);
    if (letterhead.watermark_enabled && watermarkUrl) {
      const watermark = document.createElement('img');
      watermark.className = 'template-editor-watermark';
      watermark.src = watermarkUrl;
      watermark.alt = '';
      watermark.style.opacity = String(Math.max(0.02, Math.min(0.35, Number(letterhead.watermark_opacity) || 0.12)));
      watermark.style.width = `${Math.max(20, Math.min(100, Number(letterhead.watermark_width) || 60))}%`;
      page.prepend(watermark);
    }
    this.elements.letterheadPreview.classList.toggle('is-selected', this.selectedEditorNode.kind === 'letterhead');
    this.elements.letterheadPreview.setAttribute('role', 'button');
    this.elements.letterheadPreview.setAttribute('tabindex', '0');
    this.elements.letterheadPreview.setAttribute('aria-label', 'Briefkopf bearbeiten');
    if (letterhead.contract_header_enabled) {
      this.elements.letterheadPreview.innerHTML = `
        <div class="template-letterhead-title" style="text-align:center;">${this.escapeHtml(letterhead.form_title || 'Vertrag')}</div>
        <div style="text-align:center;margin:0.5rem 0 0.75rem;">zwischen</div>
        <div style="text-align:left;">
          <strong>${this.escapeHtml(letterhead.contract_provider_name || 'Auftragnehmer')}</strong><br>
          ${this.escapeHtml(letterhead.contract_provider_owner || '')}<br>
          ${this.escapeHtml(letterhead.contract_provider_address || '').replace(/\n/g, '<br>')}<br>
          <strong style="display:block;text-align:left;margin-top:0.5rem;">– nachfolgend „${this.escapeHtml(letterhead.contract_provider_role || 'Auftragnehmer')}“ –</strong>
        </div>
        <div style="text-align:center;margin:0.75rem 0;">und</div>
        <div style="margin-left:48%;text-align:right;">
          <strong>{{Companyname}} <span style="font-weight:400;">(sofern vorhanden)</span></strong><br>
          Inhaber {{name}}<br>
          {{Street}}{{number}}<br>
          {{PLZ}}{{city}}<br>
          <strong style="display:block;text-align:right;margin-top:0.5rem;">– nachfolgend „${this.escapeHtml(letterhead.contract_client_role || 'Auftraggeber')}“ –</strong>
        </div>
        <div style="text-align:center;margin-top:0.75rem;">wird folgender Vertrag geschlossen:</div>
      `;
      this.elements.letterheadPreview.style.textAlign = 'left';
      return;
    }

    this.elements.letterheadPreview.innerHTML = `
      <div class="template-letterhead-topline">Dokumentenoptionen</div>
      <div class="template-letterhead-practice">${letterhead.show_practice_name ? this.escapeHtml(letterhead.practice_name) : ''}</div>
      <div class="template-letterhead-title">${letterhead.show_form_title ? this.escapeHtml(letterhead.form_title) : ''}</div>
      <div class="template-letterhead-subtitle">${letterhead.show_subtitle ? this.escapeHtml(letterhead.subtitle) : ''}</div>
      <div class="template-letterhead-context">${letterhead.show_context_line ? this.escapeHtml(letterhead.context_line) : ''}</div>
    `;
    this.elements.letterheadPreview.style.textAlign = letterhead.alignment || 'left';
  }

  renderSections() {
    const sectionsHtml = this.editorState.sections.map((section, sectionIndex) => {
      const isSectionSelected = this.selectedEditorNode.kind === 'section' && this.selectedEditorNode.sectionId === section.id;
      const sectionHasInline = section.items.some((field) => field.flow === 'inline');
      const itemsHtml = section.items.length > 0
        ? section.items.map((field, fieldIndex) => this.renderFieldCard(section, field, sectionIndex, fieldIndex, sectionHasInline)).join('')
        : '<div class="template-editor-empty">Diese Sektion ist noch leer. Links einen Feldtyp hinzufügen.</div>';

      return `
        <section class="template-section-card ${this.activeSectionId === section.id ? 'is-active' : ''} ${isSectionSelected ? 'is-selected' : ''}" data-section-id="${section.id}">
          <div class="template-section-header">
            <div>
              <div class="template-section-kicker">Sektion ${sectionIndex + 1}</div>
              ${String(section.label || '').trim() ? `<h4 class="template-section-title">${this.escapeHtml(section.label)}</h4>` : ''}
              <p class="template-section-description">${this.escapeHtml(section.description || 'Felder werden standardmäßig untereinander erzeugt und können danach in ihrer Position angepasst werden.')}</p>
            </div>
            <div class="template-section-actions">
              <button type="button" class="template-editor-action-btn" data-editor-action="select-section" data-section-id="${section.id}">Bearbeiten</button>
              <button type="button" class="template-editor-action-btn" data-editor-action="move-section-up" data-section-id="${section.id}" ${sectionIndex === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="template-editor-action-btn" data-editor-action="move-section-down" data-section-id="${section.id}" ${sectionIndex === this.editorState.sections.length - 1 ? 'disabled' : ''}>↓</button>
              <button type="button" class="template-editor-action-btn is-danger" data-editor-action="delete-section" data-section-id="${section.id}" ${this.editorState.sections.length === 1 ? 'disabled' : ''}>Löschen</button>
            </div>
          </div>
          <div class="template-section-items">
            ${itemsHtml}
          </div>
        </section>
      `;
    }).join('');

    this.elements.sectionsRoot.innerHTML = sectionsHtml;
    this.renderSignaturePreview();
  }

  renderSignaturePreview() {
    const page = this.elements.visualView.querySelector('.template-editor-page');
    page?.querySelector('.template-editor-signature-preview')?.remove();
    const letterhead = this.editorState.letterhead;
    if (!page || !letterhead.signature_enabled) return;

    const placeDate = letterhead.signature_show_place_date
      ? '<div class="template-signature-place">Ort, Datum</div>'
      : '';
    const signature = document.createElement('section');
    signature.className = `template-editor-signature-preview${this.selectedEditorNode.kind === 'letterhead' ? ' is-selected' : ''}`;
    signature.setAttribute('role', 'button');
    signature.setAttribute('tabindex', '0');
    signature.setAttribute('aria-label', 'Unterschriftsektion bearbeiten');
    signature.innerHTML = `
      <div class="template-signature-column">
        <div class="template-signature-line"></div>
        ${placeDate}
        <strong>${this.escapeHtml(letterhead.signature_left_label || 'Auftraggeber')}</strong>
      </div>
      <div class="template-signature-column">
        <div class="template-signature-line"></div>
        ${placeDate}
        <strong>${this.escapeHtml(letterhead.signature_right_label || 'Auftragnehmer')}</strong>
      </div>
    `;
    page.appendChild(signature);
  }

  renderFieldCard(section, field, sectionIndex, fieldIndex, sectionHasInline = false) {
    const isSelected = this.selectedEditorNode.kind === 'field'
      && this.selectedEditorNode.sectionId === section.id
      && this.selectedEditorNode.fieldId === field.id;
    const meta = [field.required ? 'Pflichtfeld' : 'Optional', field.flow === 'inline' ? `Textfluss ${field.inline_width || 25}%` : (field.width === 'half' ? 'Halbe Breite' : 'Volle Breite')];
    if (this.fieldTypeSupportsOptions(field.type)) {
      meta.push(`${field.options.length} Optionen`);
    }
    if (field.type === 'repeater') {
      meta.push(`${Array.isArray(field.items) ? field.items.length : 0} Unterfelder`);
    }

    const isFlowInline = field.flow === 'inline' || (sectionHasInline && field.type === 'static_text');
    return `
      <article class="template-field-card ${field.width === 'half' && field.flow !== 'inline' ? 'is-half' : ''} ${isFlowInline ? 'is-flow-inline' : ''} ${isSelected ? 'is-selected' : ''}" style="${isFlowInline ? 'display:inline;margin:0;text-align:' + this.escapeHtml(field.alignment || 'left') + ';' : ''}" data-section-id="${section.id}" data-field-id="${field.id}" title="${isFlowInline ? 'Klicken, um das Fließtextelement zu bearbeiten' : ''}">
        <div class="template-field-toolbar">
          <span class="template-field-tag">${this.escapeHtml(this.fieldTypeLabel(field.type))}</span>
          <div class="template-field-actions">
            <button type="button" class="template-editor-action-btn" data-editor-action="select-field" data-section-id="${section.id}" data-field-id="${field.id}">Bearbeiten</button>
            <button type="button" class="template-editor-action-btn" data-editor-action="move-field-up" data-section-id="${section.id}" data-field-id="${field.id}" ${fieldIndex === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="template-editor-action-btn" data-editor-action="move-field-down" data-section-id="${section.id}" data-field-id="${field.id}" ${fieldIndex === section.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="template-editor-action-btn" data-editor-action="duplicate-field" data-section-id="${section.id}" data-field-id="${field.id}">Duplizieren</button>
            <button type="button" class="template-editor-action-btn is-danger" data-editor-action="delete-field" data-section-id="${section.id}" data-field-id="${field.id}">Löschen</button>
          </div>
        </div>
        <div class="template-field-preview">
          ${this.renderFieldPreview(field, section.id)}
        </div>
        <div class="template-field-meta">${meta.map((item) => `<span>${this.escapeHtml(item)}</span>`).join('')}</div>
      </article>
    `;
  }

  renderFieldPreview(field, sectionId = '') {
    const label = this.escapeHtml(field.label || 'Unbenanntes Feld');
    const requiredMark = field.required ? ' <span class="template-required-mark">*</span>' : '';
    const helpText = field.help_text ? `<div class="template-field-help">${this.escapeHtml(field.help_text)}</div>` : '';

    const valueStyle = `${field.bold !== false ? 'font-weight:700;' : ''}${field.underline ? 'text-decoration:underline;' : ''}`;
    if (field.type === 'textarea') {
      const inline = field.flow === 'inline';
      return `
        ${inline ? '' : `<label class="template-preview-label">${label}${requiredMark}</label>`}
        <div class="template-preview-control template-preview-control--textarea" style="${valueStyle}">${this.escapeHtml(String(field.default_value || field.placeholder || 'Mehrzeilige Eingabe'))}</div>
        ${helpText}
      `;
    }

    if (field.type === 'repeater') {
      const childLabels = (Array.isArray(field.items) ? field.items : []).map((item) => `<span>${this.escapeHtml(item.label || item.field_key || 'Unterfeld')}</span>`).join('');
      const primaryKey = String(Array.isArray(field.items) && field.items[0] ? field.items[0].field_key || '' : '').trim();
      const defaultItems = Array.isArray(field.default_items) ? field.default_items : [];
      const rowStyle = `${field.bold !== false ? 'font-weight:700;' : ''}${field.underline ? 'text-decoration:underline;' : ''}`;
      const rows = defaultItems.map((item, index) => {
        const value = item && typeof item === 'object' && !Array.isArray(item) ? String(item[primaryKey] ?? '') : '';
        const rowLabel = field.hide_item_labels ? '' : `<strong>${this.escapeHtml(`${field.item_label || 'Eintrag'} ${index + 1}`)}: </strong>`;
        const attributes = `data-default-item-row data-section-id="${this.escapeHtml(sectionId)}" data-field-id="${this.escapeHtml(field.id || '')}" data-default-item-index="${index}"`;
        const handle = `<button type="button" class="template-default-item-handle" draggable="true" data-default-item-drag data-section-id="${this.escapeHtml(sectionId)}" data-field-id="${this.escapeHtml(field.id || '')}" data-default-item-index="${index}" aria-label="Eintrag verschieben" title="Eintrag verschieben">&#8942;&#8942;</button>`;
        return field.list_style === 'bullets'
          ? `<li class="template-default-item-row" ${attributes} style="${rowStyle}">${handle}${rowLabel}${this.escapeHtml(value || '-')}</li>`
          : `<div class="template-default-item-row" ${attributes} style="${rowStyle}">${handle}<span>${rowLabel}${this.escapeHtml(value || '-')}</span></div>`;
      }).join('');
      const listBody = field.list_style === 'bullets'
        ? `<ul class="template-default-item-list is-bullets">${rows}</ul>`
        : `<div class="template-default-item-list">${rows}</div>`;
      const empty = defaultItems.length === 0 ? '<p>Keine vorgefertigten Einträge. Beim Ausfüllen können neue Einträge ergänzt werden.</p>' : listBody;
      return `<div class="template-content-block-preview"><strong>${this.escapeHtml(field.label || 'Wiederholbare Liste')}</strong><div class="template-field-meta">${childLabels || '<span>Keine Unterfelder</span>'}</div>${empty}</div>`;
    }

    if (field.type === 'payment_data') {
      const paymentSettings = this.config.payment_settings || {};
      const accountName = String(paymentSettings.bank_data_name || '[Kontoinhaber aus Einstellungen]');
      const iban = String(paymentSettings.bank_data_iban || '[IBAN aus Einstellungen]');
      const bic = String(paymentSettings.bank_data_bic || '[BIC aus Einstellungen]');
      return `<div class="template-payment-data-preview"><strong>Zahlungsdaten:</strong><div>${this.escapeHtml(accountName)}</div><div>IBAN: ${this.escapeHtml(iban)}</div><div>BIC: ${this.escapeHtml(bic)}</div></div>`;
    }

    if (field.type === 'page_break') {
      return '<div class="template-content-block-preview" style="border-top:2px dashed var(--border);border-bottom:2px dashed var(--border);padding:1rem 0;text-align:center;"><strong>Seitenumbruch</strong><p>Das nächste Element beginnt auf einer neuen PDF-Seite.</p></div>';
    }

    if (field.type === 'static_text') {
      const style = [
        `font-size:${Math.max(8, Math.min(120, Number(field.font_size) || 14))}px`,
        `text-align:${['left', 'center', 'right'].includes(field.alignment) ? field.alignment : 'left'}`,
        field.bold ? 'font-weight:700' : '',
        field.italic ? 'font-style:italic' : '',
        field.underline ? 'text-decoration:underline' : ''
      ].filter(Boolean).join(';');
      const inline = field.flow === 'inline';
      return `<${inline ? 'span' : 'div'} class="template-static-text-preview" style="${style}">${this.escapeHtml(field.content || label).replace(/\n/g, inline ? ' ' : '<br>')}</${inline ? 'span' : 'div'}>`;
    }

    if (field.type === 'article_list' || field.type === 'menu_list') {
      if (field.type === 'menu_list') return this.renderMenuListPreview(field);
      const items = Array.isArray(field.selected_items) ? field.selected_items : [];
      const names = items.map((item) => typeof item === 'object' ? item.name : item).filter(Boolean);
      return `<div class="template-content-block-preview"><strong>${this.escapeHtml(field.label || this.fieldTypeLabel(field.type))}</strong>${names.length ? `<ul>${names.map((name) => `<li>${this.escapeHtml(String(name))}</li>`).join('')}</ul>` : '<p>Noch keine Einträge ausgewählt.</p>'}</div>`;
    }

    if (field.type === 'radio' || field.type === 'checkbox_multiple' || field.type === 'checkbox_single') {
      const inputType = field.type === 'radio' ? 'radio' : 'checkbox';
      const options = (field.options || []).map((option) => `
        <label class="template-choice-row">
          <span class="template-choice-indicator template-choice-indicator--${inputType}"></span>
          <span>${this.escapeHtml(option)}</span>
        </label>
      `).join('');

      return `
        <label class="template-preview-label">${label}${requiredMark}</label>
        <div class="template-choice-group">${options}</div>
        ${helpText}
      `;
    }

    return `
      ${field.flow === 'inline' || field.hide_label ? '' : `<label class="template-preview-label">${label}${requiredMark}</label>`}
      <${field.flow === 'inline' ? 'span' : 'div'} class="template-preview-control" style="${valueStyle}">${this.escapeHtml(String(['text', 'textarea'].includes(field.type) ? (field.default_value || field.placeholder) : (field.type === 'number' && field.default_value !== '' ? String(field.default_value).replace('.', ',') : field.placeholder)) || this.fieldTypeLabel(field.type))}</${field.flow === 'inline' ? 'span' : 'div'}>
      ${helpText}
    `;
  }

  renderInspector() {
    if (this.selectedEditorNode.kind === 'letterhead') {
      const letterhead = this.editorState.letterhead;
      this.elements.inspectorRoot.innerHTML = `
        <div class="template-inspector-section">
          <div class="template-inspector-kicker">Dokumentenoptionen</div>
          ${this.renderInspectorGroup('letterhead-general', 'Allgemein', `
            ${this.renderInspectorInput('practice_name', 'Restaurantname', letterhead.practice_name)}
            ${this.renderInspectorInput('form_title', 'Formulartitel', letterhead.form_title)}
            ${this.renderInspectorTextarea('subtitle', 'Unterzeile', letterhead.subtitle, 3)}
            ${this.renderInspectorTextarea('context_line', 'Dynamische Kontextzeile', letterhead.context_line, 2)}
            <div class="template-inspector-hint">Platzhalter: {{name}}, {{created_date}}</div>
          `, true)}
          ${this.renderInspectorGroup('letterhead-layout', 'Darstellung', `
            <label class="template-inspector-label"><span>Ausrichtung</span><select class="form-input" data-inspector-scope="letterhead" data-inspector-prop="alignment"><option value="left" ${letterhead.alignment === 'left' ? 'selected' : ''}>Links</option><option value="center" ${letterhead.alignment === 'center' ? 'selected' : ''}>Zentriert</option><option value="right" ${letterhead.alignment === 'right' ? 'selected' : ''}>Rechts</option></select></label>
            ${this.renderInspectorCheckbox('show_practice_name', 'Absender anzeigen', letterhead.show_practice_name)}
            ${this.renderInspectorCheckbox('show_form_title', 'Titel anzeigen', letterhead.show_form_title)}
            ${this.renderInspectorCheckbox('show_subtitle', 'Unterzeile anzeigen', letterhead.show_subtitle)}
            ${this.renderInspectorCheckbox('show_context_line', 'Kontextzeile anzeigen', letterhead.show_context_line)}
          `)}
          ${this.renderInspectorGroup('letterhead-contract', 'Vertragssektionen', `
            ${this.renderInspectorCheckbox('contract_header_enabled', 'Vertragskopf mit Vertragsparteien verwenden', letterhead.contract_header_enabled)}
            ${letterhead.contract_header_enabled ? `
              ${this.renderInspectorInput('contract_client_name_field', 'Auftraggeber – Feldschlüssel Name', letterhead.contract_client_name_field)}
              ${this.renderInspectorInput('contract_client_owner_field', 'Auftraggeber – Feldschlüssel Inhaber/Vertreter', letterhead.contract_client_owner_field)}
              ${this.renderInspectorInput('contract_client_address_field', 'Auftraggeber – Feldschlüssel Anschrift', letterhead.contract_client_address_field)}
              ${this.renderInspectorInput('contract_client_role', 'Bezeichnung Auftraggeber', letterhead.contract_client_role)}
              ${this.renderInspectorInput('contract_provider_name', 'Auftragnehmer – Name', letterhead.contract_provider_name)}
              ${this.renderInspectorInput('contract_provider_owner', 'Auftragnehmer – Inhaber/Vertreter', letterhead.contract_provider_owner)}
              ${this.renderInspectorTextarea('contract_provider_address', 'Auftragnehmer – Anschrift', letterhead.contract_provider_address, 3)}
              ${this.renderInspectorInput('contract_provider_role', 'Bezeichnung Auftragnehmer', letterhead.contract_provider_role)}
              <div class="template-inspector-hint">Die Auftraggeberdaten stammen aus den genannten Formularfeldern. Fehlen diese, werden Name und Anschrift des Klienten verwendet.</div>
            ` : ''}
          `, letterhead.contract_header_enabled)}
          ${this.renderInspectorGroup('letterhead-signature', 'Unterschriftsektion', `
            ${this.renderInspectorCheckbox('signature_enabled', 'Unterschriftsektion am Dokumentende anzeigen', letterhead.signature_enabled)}
            ${letterhead.signature_enabled ? `
              ${this.renderInspectorInput('signature_left_label', 'Beschriftung links', letterhead.signature_left_label || 'Auftraggeber')}
              ${this.renderInspectorInput('signature_right_label', 'Beschriftung rechts', letterhead.signature_right_label || 'Auftragnehmer')}
              ${this.renderInspectorCheckbox('signature_show_place_date', 'Ort und Datum je Unterschrift anzeigen', letterhead.signature_show_place_date)}
            ` : ''}
          `, letterhead.signature_enabled)}
          ${this.renderInspectorGroup('letterhead-pagination', 'Seitenzahlen', `
            ${this.renderInspectorCheckbox('page_numbers_enabled', 'Seitenzahlen in der Fußzeile anzeigen (1 / 9)', letterhead.page_numbers_enabled)}
          `, letterhead.page_numbers_enabled)}
          ${this.renderInspectorGroup('letterhead-watermark', 'Logo & Wasserzeichen', `
            ${this.renderInspectorCheckbox('watermark_enabled', 'Wasserzeichen aktivieren', letterhead.watermark_enabled)}
            ${this.renderInspectorInput('watermark_url', 'Logo-URL', letterhead.watermark_url)}
            ${this.renderWatermarkMediaSelection(letterhead.watermark_url)}
            <div class="template-inspector-hint">Medienpfad, z. B. /storage/media/2026/01/logo.png</div>
            ${this.renderInspectorNumber('watermark_opacity', 'Deckkraft (0,02-0,35)', letterhead.watermark_opacity, 0.02, 0.35, 0.01)}
            ${this.renderInspectorNumber('watermark_width', 'Breite in %', letterhead.watermark_width, 20, 100, 1)}
          `, letterhead.watermark_enabled)}
        </div>
      `;
      return;
    }

    if (this.selectedEditorNode.kind === 'section') {
      const section = this.findSection(this.selectedEditorNode.sectionId);
      if (!section) {
        return;
      }

      this.elements.inspectorRoot.innerHTML = `
        <div class="template-inspector-section">
          <div class="template-inspector-kicker">Sektion</div>
          ${this.renderInspectorGroup('section-general', 'Allgemein', `
            ${this.renderInspectorInput('label', 'Titel', section.label, 'section')}
            ${this.renderInspectorTextarea('description', 'Beschreibung', section.description, 4, 'section')}
          `, true)}
          ${this.renderInspectorGroup('section-behavior', 'Verhalten', `
            ${this.renderInspectorCheckbox('optional', 'Beim Ausfüllen optional einblendbar', section.optional, 'section')}
            ${section.optional ? this.renderInspectorCheckbox('enabled_by_default', 'Standardmäßig eingeblendet', section.enabled_by_default, 'section') : ''}
          `)}
          ${this.renderInspectorGroup('section-visibility', 'Sichtbarkeit', this.renderVisibilityInspector('section', section))}
        </div>
      `;
      return;
    }

    if (this.selectedEditorNode.kind === 'field') {
      const field = this.findField(this.selectedEditorNode.sectionId, this.selectedEditorNode.fieldId);
      if (!field) {
        return;
      }
      const isDisplayOnly = ['static_text', 'payment_data', 'page_break', 'article_list', 'menu_list'].includes(field.type);

      const fieldTypeOptions = ['text', 'textarea', 'number', 'date', 'radio', 'checkbox_single', 'checkbox_multiple', 'repeater', 'static_text', 'payment_data', 'page_break']
        .map((type) => `<option value="${type}" ${field.type === type ? 'selected' : ''}>${this.escapeHtml(this.fieldTypeLabel(type))}</option>`)
        .join('');

      const contentControls = `
        ${field.type === 'text' ? this.renderInspectorInput('default_value', 'Vorausgefüllter Text', field.default_value || '', 'field') : ''}
        ${field.type === 'textarea' ? this.renderInspectorTextarea('default_value', 'Vorausgefüllter Text', field.default_value || '', 6, 'field') : ''}
        ${field.type === 'number' ? `
          ${this.renderInspectorInput('default_value', 'Vorausgefüllte Zahl (Komma als Dezimaltrenner)', String(field.default_value ?? '').replace('.', ','), 'field')}
          ${this.renderInspectorInput('min', 'Mindestwert', String(field.min ?? ''), 'field')}
          ${this.renderInspectorInput('max', 'Maximalwert', String(field.max ?? ''), 'field')}
          ${this.renderInspectorInput('decimals', 'Maximale Nachkommastellen (leer = beliebig)', String(field.decimals ?? ''), 'field')}
        ` : ''}
        ${field.type === 'static_text' ? this.renderInspectorTextarea('content', 'Anzuzeigender Text', field.content || '', 5, 'field') : ''}
        ${this.fieldTypeSupportsOptions(field.type) ? this.renderInspectorTextarea('options', 'Optionen (eine pro Zeile)', (field.options || []).join('\n'), 6, 'field') : ''}
        ${field.type === 'repeater' ? `
          <label class="template-inspector-label"><span>Listendarstellung</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="list_style"><option value="cards" ${field.list_style !== 'bullets' ? 'selected' : ''}>Karten / Einträge</option><option value="bullets" ${field.list_style === 'bullets' ? 'selected' : ''}>Einfache Punktliste</option></select></label>
          ${field.list_style === 'bullets' ? this.renderInspectorCheckbox('hide_item_labels', 'Eintragsbezeichnungen und Feldlabels ausblenden', field.hide_item_labels, 'field') : ''}
          ${this.renderInspectorInput('item_label', 'Bezeichnung je Eintrag', field.item_label || 'Eintrag', 'field')}
          ${this.renderInspectorNumber('min_items', 'Mindestanzahl', field.min_items || 0, 0, 100, 1, 'field')}
          ${this.renderInspectorNumber('max_items', 'Maximalanzahl (0 = unbegrenzt)', field.max_items || 0, 0, 100, 1, 'field')}
          ${this.renderInspectorTextarea('default_items_text', 'Vorgefertigte Listeneinträge', this.defaultItemsToText(field), 8, 'field')}
          <div class="template-inspector-hint">Eine Zeile wird ein Eintrag. Beim Ausfüllen können alle Einträge geändert, ergänzt oder entfernt werden.</div>
          ${this.renderInspectorTextarea('items', 'Unterfelder als JSON-Schema', JSON.stringify(Array.isArray(field.items) ? field.items : [], null, 2), 12, 'field')}
          <div class="template-inspector-hint">Jedes Unterfeld benötigt field_key und type. Sektionen und weitere Listen sind erlaubt.</div>
        ` : ''}
        ${isDisplayOnly && field.type !== 'static_text' ? '<div class="template-inspector-hint">Für diesen Elementtyp gibt es keine weiteren Inhalte.</div>' : ''}
      `;
      const typographyControls = `
        ${field.type === 'static_text' ? this.renderInspectorNumber('font_size', 'Schriftgröße (px)', field.font_size || 14, 8, 120, 1, 'field') : ''}
        <label class="template-inspector-label"><span>Horizontale Ausrichtung</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="alignment"><option value="left" ${field.alignment !== 'center' && field.alignment !== 'right' ? 'selected' : ''}>Links</option><option value="center" ${field.alignment === 'center' ? 'selected' : ''}>Zentriert</option><option value="right" ${field.alignment === 'right' ? 'selected' : ''}>Rechts</option></select></label>
        ${['text', 'textarea', 'number', 'date', 'static_text', 'repeater'].includes(field.type) ? this.renderInspectorCheckbox('bold', field.type === 'repeater' ? 'Listeninhalt fett anzeigen' : 'Fett', field.bold, 'field') : ''}
        ${['text', 'textarea', 'number', 'date', 'static_text', 'repeater'].includes(field.type) ? this.renderInspectorCheckbox('underline', field.type === 'repeater' ? 'Listeninhalt unterstreichen' : 'Unterstrichen', field.underline, 'field') : ''}
        ${field.type === 'static_text' ? this.renderInspectorCheckbox('italic', 'Kursiv', field.italic, 'field') : ''}
      `;
      const layoutControls = `
        <label class="template-inspector-label"><span>Darstellung</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="flow"><option value="block" ${field.flow !== 'inline' ? 'selected' : ''}>Neue Zeile / Block</option><option value="inline" ${field.flow === 'inline' ? 'selected' : ''}>Im Textfluss</option></select></label>
        ${field.flow === 'inline' ? this.renderInspectorNumber('inline_width', 'Breite im Textfluss (%)', field.inline_width || 25, 5, 100, 1, 'field') : `
          <label class="template-inspector-label"><span>Layoutbreite</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="width"><option value="full" ${field.width === 'full' ? 'selected' : ''}>Volle Breite</option><option value="half" ${field.width === 'half' ? 'selected' : ''}>Halbe Breite</option></select></label>
        `}
        ${isDisplayOnly ? '' : this.renderInspectorCheckbox('hide_label', 'Feldbezeichnung ausblenden', field.hide_label, 'field')}
      `;
      const behaviorControls = `
        ${this.renderInspectorCheckbox('optional', 'Beim Ausfüllen optional einblendbar', field.optional, 'field')}
        ${field.optional ? this.renderInspectorCheckbox('enabled_by_default', 'Standardmäßig eingeblendet', field.enabled_by_default, 'field') : ''}
        ${field.optional ? this.renderInspectorInput('toggle_label', 'Kontrollkästchen-Beschriftung', field.toggle_label || field.label || 'Option hinzufügen', 'field') : ''}
        ${isDisplayOnly ? '' : this.renderInspectorInput('placeholder', 'Platzhalter', field.placeholder || '', 'field')}
        ${isDisplayOnly ? '' : this.renderInspectorTextarea('help_text', 'Hilfetext', field.help_text || '', 3, 'field')}
        ${isDisplayOnly ? '' : `<label class="template-inspector-checkbox"><input type="checkbox" data-inspector-scope="field" data-inspector-prop="required" ${field.required ? 'checked' : ''}><span>Pflichtfeld</span></label>`}
      `;

      this.elements.inspectorRoot.innerHTML = `
        <div class="template-inspector-section">
          <div class="template-inspector-kicker">Feld</div>
          ${this.renderInspectorGroup('field-general', 'Allgemein', `
            ${this.renderInspectorInput('field_key', 'Feldschlüssel', field.field_key, 'field')}
            ${this.renderInspectorInput('label', 'Label', field.label, 'field')}
            <label class="template-inspector-label"><span>Typ</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="type">${fieldTypeOptions}</select></label>
          `, true)}
          ${this.renderInspectorGroup('field-content', 'Inhalt', contentControls, field.type === 'repeater' || this.fieldTypeSupportsOptions(field.type))}
          ${this.renderInspectorGroup('field-typography', 'Schrift & Darstellung', typographyControls)}
          ${this.renderInspectorGroup('field-layout', 'Layout', layoutControls)}
          ${this.renderInspectorGroup('field-behavior', 'Verhalten & Validierung', behaviorControls)}
          ${this.renderInspectorGroup('field-visibility', 'Sichtbarkeit', this.renderVisibilityInspector('field', field))}
        </div>
      `;
      return;
    }

    this.elements.inspectorRoot.innerHTML = '<div class="template-inspector-hint">Wähle links ein Element aus.</div>';
  }

  renderInspectorGroup(key, title, content, open = false) {
    return `
      <details class="template-inspector-group" data-inspector-group="${this.escapeHtml(key)}" ${open ? 'open' : ''}>
        <summary>${this.escapeHtml(title)}</summary>
        <div class="template-inspector-group-content">${content}</div>
      </details>
    `;
  }

  renderInspectorInput(prop, label, value, scope = 'letterhead') {
    return `
      <label class="template-inspector-label">
        <span>${this.escapeHtml(label)}</span>
        <input type="text" class="form-input" value="${this.escapeHtml(value || '')}" data-inspector-scope="${scope}" data-inspector-prop="${prop}">
      </label>
    `;
  }

  renderInspectorTextarea(prop, label, value, rows, scope = 'letterhead') {
    return `
      <label class="template-inspector-label">
        <span>${this.escapeHtml(label)}</span>
        <textarea class="form-input" rows="${rows}" data-inspector-scope="${scope}" data-inspector-prop="${prop}">${this.escapeHtml(value || '')}</textarea>
      </label>
    `;
  }

  defaultItemsToText(field) {
    const primaryKey = String(Array.isArray(field.items) && field.items[0] ? field.items[0].field_key || '' : '').trim();
    if (!primaryKey) return '';
    return (Array.isArray(field.default_items) ? field.default_items : [])
      .map((item) => item && typeof item === 'object' && !Array.isArray(item) ? String(item[primaryKey] ?? '') : '')
      .filter((value) => value !== '')
      .join('\n');
  }

  renderVisibilityInspector(scope, node) {
    const operator = ['equals', 'not_equals', 'contains', 'not_empty', 'empty', 'checked', 'unchecked', 'optional_enabled', 'optional_disabled'].includes(node.visibility_operator)
      ? node.visibility_operator
      : 'equals';
    return `
      ${this.renderInspectorInput('visibility_field_key', 'Steuerfeld (Feldschlüssel)', node.visibility_field_key || '', scope)}
      <label class="template-inspector-label"><span>Anzeige, wenn</span><select class="form-input" data-inspector-scope="${scope}" data-inspector-prop="visibility_operator">
        <option value="equals" ${operator === 'equals' ? 'selected' : ''}>Wert ist gleich</option>
        <option value="not_equals" ${operator === 'not_equals' ? 'selected' : ''}>Wert ist nicht gleich</option>
        <option value="contains" ${operator === 'contains' ? 'selected' : ''}>Wert enthält</option>
        <option value="not_empty" ${operator === 'not_empty' ? 'selected' : ''}>Wert ist gesetzt</option>
        <option value="empty" ${operator === 'empty' ? 'selected' : ''}>Wert ist leer</option>
        <option value="checked" ${operator === 'checked' ? 'selected' : ''}>Kontrollkästchen ist gewählt</option>
        <option value="unchecked" ${operator === 'unchecked' ? 'selected' : ''}>Kontrollkästchen ist nicht gewählt</option>
        <option value="optional_enabled" ${operator === 'optional_enabled' ? 'selected' : ''}>Optionales Element ist eingeblendet</option>
        <option value="optional_disabled" ${operator === 'optional_disabled' ? 'selected' : ''}>Optionales Element ist ausgeblendet</option>
      </select></label>
      ${!['not_empty', 'empty', 'checked', 'unchecked', 'optional_enabled', 'optional_disabled'].includes(operator)
        ? this.renderInspectorInput('visibility_value', 'Vergleichswert', node.visibility_value || '', scope)
        : ''}
      <div class="template-inspector-hint">Beispiel: „Sonstige Leistungen“ als Steuerfeld und „Sonstige“ als Vergleichswert blendet das Folgefeld ein.</div>
    `;
  }

  renderInspectorReadonly(prop, label, value, scope = 'letterhead') {
    return `
      <label class="template-inspector-label">
        <span>${this.escapeHtml(label)}</span>
        <input type="text" class="form-input" value="${this.escapeHtml(value || '')}" data-inspector-scope="${scope}" data-inspector-prop="${prop}" readonly aria-readonly="true">
      </label>
      <div class="template-inspector-hint">Diese Zeile wird beim Ausfuellen automatisch mit Vorname, Nachname und Erstellungsdatum gesetzt.</div>
    `;
  }

  renderInspectorCheckbox(prop, label, checked, scope = 'letterhead') {
    return `<label class="template-inspector-checkbox"><input type="checkbox" data-inspector-scope="${scope}" data-inspector-prop="${prop}" ${checked ? 'checked' : ''}><span>${this.escapeHtml(label)}</span></label>`;
  }

  renderInspectorNumber(prop, label, value, min, max, step, scope = 'letterhead') {
    return `<label class="template-inspector-label"><span>${this.escapeHtml(label)}</span><input type="number" class="form-input" min="${min}" max="${max}" step="${step}" value="${this.escapeHtml(value)}" data-inspector-scope="${scope}" data-inspector-prop="${prop}"></label>`;
  }

  renderCatalogSelection(field) {
    const key = field.type === 'article_list' ? 'articles' : 'menus';
    const options = this.catalogs[key];
    const selected = Array.isArray(field.selected_items) ? field.selected_items.map((item) => String(typeof item === 'object' ? item.id : item)) : [];
    if (options.length === 0) return '<div class="template-inspector-hint">Keine Einträge verfügbar. Katalogrechte oder aktive Einträge prüfen.</div>';
    const sortControl = field.type === 'menu_list'
      ? `<label class="template-inspector-label"><span>Menüartikel sortieren</span><select class="form-input" data-inspector-scope="field" data-inspector-prop="menu_sort_order"><option value="menu" ${field.menu_sort_order === 'menu' ? 'selected' : ''}>Menüreihenfolge</option><option value="alphabetical" ${field.menu_sort_order === 'alphabetical' ? 'selected' : ''}>Alphabetisch</option><option value="plu" ${field.menu_sort_order === 'plu' ? 'selected' : ''}>PLU</option><option value="price" ${field.menu_sort_order === 'price' ? 'selected' : ''}>Preis</option></select></label>${this.renderInspectorCheckbox('show_menu_title', 'Menütitel anzeigen', field.show_menu_title !== false, 'field')}`
      : '';
    return `${sortControl}<div class="template-catalog-selection"><strong>${field.type === 'article_list' ? 'Artikel auswählen' : 'Menüs auswählen'}</strong>${options.map((item) => `<label><input type="checkbox" data-inspector-scope="field" data-inspector-prop="selected_items" value="${Number(item.id)}" ${selected.includes(String(item.id)) ? 'checked' : ''}><span>${this.escapeHtml(String(item.name || ''))}</span></label>`).join('')}</div>`;
  }

  renderMenuListPreview(field) {
    const menus = Array.isArray(field.selected_items) ? field.selected_items : [];
    const order = field.menu_sort_order || 'menu';
    const menusHtml = menus.map((menu) => {
      const articles = this.sortMenuArticles(Array.isArray(menu.articles) ? menu.articles : [], order);
      const rows = articles.map((article, index) => `<li><span class="template-menu-preview-number">${index + 1}.</span><strong class="template-menu-preview-name">${this.escapeHtml(article.name || '')}</strong><small class="template-menu-preview-description">${this.escapeHtml(article.description || '')}</small><strong class="template-menu-preview-price">${this.escapeHtml(this.formatMenuPrice(article.base_price))}</strong></li>`).join('');
      const title = field.show_menu_title !== false ? `<strong>${this.escapeHtml(menu.name || 'Menü')}</strong>` : '';
      return `<div class="template-menu-preview">${title}${menu.description ? `<p>${this.escapeHtml(menu.description)}</p>` : ''}<ol>${rows || '<li>Keine Artikel zugeordnet.</li>'}</ol></div>`;
    }).join('');
    return `<div class="template-content-block-preview"><strong>${this.escapeHtml(field.label || 'Menü')}</strong>${menusHtml || '<p>Noch keine Menüs ausgewählt.</p>'}</div>`;
  }

  async loadSelectedMenuSnapshots(field, menus) {
    const loadId = (Number(field.menuLoadId) || 0) + 1;
    field.menuLoadId = loadId;

    try {
      const snapshots = await Promise.all(menus.map(async (menu) => {
        const response = await fetch(`/menus/data/${Number(menu.id)}`, { headers: { Accept: 'application/json' } });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || `Menü „${menu.name}“ konnte nicht geladen werden.`);
        const data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
        const detail = data.menu || data;
        const sectionByMenuArticle = new Map();
        (Array.isArray(detail.sections) ? detail.sections : []).forEach((section, sectionIndex) => {
          (Array.isArray(section.articles) ? section.articles : []).forEach((assignment, articleIndex) => {
            const menuArticle = assignment.menu_article || {};
            if (menuArticle.id) sectionByMenuArticle.set(Number(menuArticle.id), {
              section_name: String(section.name || ''),
              sort_order: sectionIndex * 100000 + articleIndex
            });
          });
        });

        const menuArticles = Array.isArray(detail.menu_articles) ? detail.menu_articles : [];
        const source = menuArticles.length ? menuArticles : (Array.isArray(detail.sections) ? detail.sections.flatMap((section) => section.articles || []).map((assignment) => assignment.menu_article || {}) : []);
        const articles = source.map((menuArticle, index) => {
          const article = menuArticle.article || {};
          const section = sectionByMenuArticle.get(Number(menuArticle.id)) || {};
          return {
            id: Number(article.id || menuArticle.article_id || 0),
            name: String(article.name || ''),
            description: String(article.description || ''),
            plu: article.plu !== undefined ? article.plu : null,
            base_price: article.base_price !== undefined ? Number(article.base_price) : null,
            section_name: section.section_name || '',
            sort_order: section.sort_order !== undefined ? section.sort_order : index
          };
        }).filter((article) => article.name !== '');

        return {
          id: Number(detail.id || menu.id),
          name: String(detail.name || menu.name || ''),
          description: String(detail.description || ''),
          articles
        };
      }));

      const current = this.findField(this.selectedEditorNode.sectionId, this.selectedEditorNode.fieldId);
      if (current !== field || field.menuLoadId !== loadId) return;
      field.selected_items = snapshots;
      this.renderSections();
      this.syncJsonFromEditor();
    } catch (error) {
      this.showNotification(error.message || 'Menüartikel konnten nicht geladen werden.', 'error');
    }
  }

  sortMenuArticles(articles, order) {
    return [...articles].sort((left, right) => {
      if (order === 'alphabetical') return String(left.name || '').localeCompare(String(right.name || ''), 'de');
      if (order === 'plu') return (Number(left.plu) || 0) - (Number(right.plu) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
      if (order === 'price') return (Number(left.base_price) || 0) - (Number(right.base_price) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
      return (Number(left.sort_order) || 0) - (Number(right.sort_order) || 0) || String(left.name || '').localeCompare(String(right.name || ''), 'de');
    });
  }

  formatMenuPrice(value) {
    const price = Number(value);
    return Number.isFinite(price) ? `${price.toFixed(2).replace('.', ',')} EUR` : '';
  }

  renderWatermarkMediaSelection(value) {
    const assets = this.catalogs.media.filter((asset) => ['image/png', 'image/jpeg'].includes(String(asset.mime_type || '').toLowerCase()));
    if (assets.length === 0) return '<div class="template-inspector-hint">Keine PNG-/JPEG-Logos verfügbar oder keine Medienrechte vorhanden.</div>';
    const options = assets.map((asset) => {
      const path = String(asset.filename || '').replace(/^\/+/, '');
      const url = path ? `/storage/media/${path}` : '';
      const name = String(asset.original_filename || asset.alt_text || path || 'Medium');
      return `<option value="${this.escapeHtml(url)}" ${String(value || '') === url ? 'selected' : ''}>${this.escapeHtml(name)}</option>`;
    }).join('');
    return `<label class="template-inspector-label"><span>Logo aus Medienbibliothek</span><select class="form-input" data-inspector-scope="letterhead" data-inspector-prop="watermark_url"><option value="">Auswählen ...</option>${options}</select></label>`;
  }

  safeMediaUrl(value) {
    const url = String(value || '').trim();
    if (/^\/storage\/media\/[A-Za-z0-9._/-]+$/.test(url) && !url.includes('..')) return url;
    return '';
  }

  handleInspectorInput(target) {
    if (!(target instanceof HTMLElement)) {
      return;
    }

    const focusSnapshot = this.createInspectorFocusSnapshot(target);

    const scope = target.getAttribute('data-inspector-scope');
    const prop = target.getAttribute('data-inspector-prop');
    if (!scope || !prop) {
      return;
    }

    const value = target instanceof HTMLInputElement && target.type === 'checkbox'
      ? target.checked
      : target.value;

    if (scope === 'letterhead') {
      this.editorState.letterhead[prop] = ['watermark_opacity', 'watermark_width'].includes(prop) ? Number(value) : value;
      this.renderEditor({ focusSnapshot });
      return;
    }

    if (scope === 'section' && this.selectedEditorNode.sectionId) {
      const section = this.findSection(this.selectedEditorNode.sectionId);
      if (section) {
        section[prop] = value;
        this.renderEditor({ focusSnapshot });
      }
      return;
    }

    if (scope === 'field' && this.selectedEditorNode.sectionId && this.selectedEditorNode.fieldId) {
      const field = this.findField(this.selectedEditorNode.sectionId, this.selectedEditorNode.fieldId);
      if (!field) {
        return;
      }

      if (prop === 'default_items_text') {
        const primaryKey = String(Array.isArray(field.items) && field.items[0] ? field.items[0].field_key || '' : '').trim();
        field.default_items = primaryKey === '' ? [] : String(value || '')
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean)
          .map((item) => ({ [primaryKey]: item }));
        this.syncJsonFromEditor();
        this.saveEditorDraft();
        return;
      }

      if (prop === 'options') {
        field.options = String(value || '')
          .split('\n')
          .map((item) => item.trim())
          .filter(Boolean);
      } else if (prop === 'selected_items') {
        const selectedIds = Array.from(this.elements.inspectorRoot.querySelectorAll('[data-inspector-prop="selected_items"]:checked')).map((input) => Number(input.value));
        const catalog = field.type === 'article_list' ? this.catalogs.articles : this.catalogs.menus;
        if (field.type === 'menu_list') {
          this.loadSelectedMenuSnapshots(field, catalog.filter((item) => selectedIds.includes(Number(item.id))));
          return;
        }
        field.selected_items = catalog.filter((item) => selectedIds.includes(Number(item.id)));
        this.renderSections();
        this.syncJsonFromEditor();
        return;
      } else if (prop === 'menu_sort_order') {
        field.menu_sort_order = ['menu', 'alphabetical', 'plu', 'price'].includes(value) ? value : 'menu';
        this.renderSections();
        this.syncJsonFromEditor();
        return;
      } else if (prop === 'items') {
        try {
          const parsed = JSON.parse(String(value || '[]'));
          if (!Array.isArray(parsed)) throw new Error('Der Wert muss ein Array sein.');
          field.items = parsed;
        } catch (_error) {
          return;
        }
      } else if (prop === 'min_items' || prop === 'max_items') {
        field[prop] = Math.max(0, Math.min(100, Number(value) || 0));
      } else if (prop === 'font_size') {
        field[prop] = Math.max(8, Math.min(120, Number(value) || 14));
      } else {
        field[prop] = value;
      }

      if (prop === 'type' && !this.fieldTypeSupportsOptions(field.type)) {
        field.options = [];
      }
      if (prop === 'type' && ['static_text', 'payment_data', 'page_break', 'article_list', 'menu_list'].includes(field.type)) {
        field.required = false;
      }
      if (prop === 'type' && field.type === 'payment_data') {
        field.flow = 'block';
        field.width = 'full';
      }

      if (prop === 'type' && this.fieldTypeSupportsOptions(field.type) && field.options.length === 0) {
        field.options = field.type === 'checkbox_single' ? ['Ja, bestätigen'] : ['Option 1', 'Option 2'];
      }

      this.renderEditor({ focusSnapshot });
    }
  }

  moveDefaultItem(sectionId, fieldId, sourceIndex, targetIndex) {
    const field = this.findField(sectionId, fieldId);
    if (!field || !Array.isArray(field.default_items)) return;
    if (!Number.isInteger(sourceIndex) || !Number.isInteger(targetIndex) || sourceIndex === targetIndex) return;
    if (sourceIndex < 0 || sourceIndex >= field.default_items.length || targetIndex < 0 || targetIndex >= field.default_items.length) return;
    const moved = field.default_items.splice(sourceIndex, 1)[0];
    field.default_items.splice(targetIndex, 0, moved);
    this.renderEditor();
  }

  addSection() {
    const section = this.createSection(`Sektion ${this.editorState.sections.length + 1}`);
    this.editorState.sections.push(section);
    this.activeSectionId = section.id;
    this.selectedEditorNode = { kind: 'section', sectionId: section.id };
    this.renderEditor();
  }

  selectLetterhead(openGroup = '') {
    this.selectedEditorNode = { kind: 'letterhead' };
    this.renderEditor();
    if (openGroup !== '') {
      const group = this.elements.inspectorRoot?.querySelector(`[data-inspector-group="${openGroup}"]`);
      if (group) {
        group.open = true;
        group.querySelector('summary')?.focus();
        group.scrollIntoView?.({ block: 'nearest' });
      }
    }
  }

  deleteActiveSection() {
    if (!this.activeSectionId) {
      this.showNotification('Keine aktive Sektion ausgewählt.', 'warning');
      return;
    }

    this.deleteSection(this.activeSectionId);
  }

  addFieldToActiveSection(type) {
    if (!this.activeSectionId) {
      this.activeSectionId = this.editorState.sections[0]?.id || null;
    }

    const section = this.findSection(this.activeSectionId);
    if (!section) {
      this.showNotification('Lege zuerst eine Sektion an.', 'warning');
      return;
    }

    const field = this.createField(type);
    section.items.push(field);
    this.selectedEditorNode = { kind: 'field', sectionId: section.id, fieldId: field.id };
    this.renderEditor();
  }

  handleEditorAction(actionEl) {
    const action = actionEl.getAttribute('data-editor-action');
    const sectionId = actionEl.getAttribute('data-section-id');
    const fieldId = actionEl.getAttribute('data-field-id');

    if (action === 'select-section' && sectionId) {
      this.selectSection(sectionId);
      return;
    }

    if (action === 'select-field' && sectionId && fieldId) {
      this.selectField(sectionId, fieldId);
      return;
    }

    if (action === 'move-section-up' && sectionId) {
      this.moveSection(sectionId, -1);
      return;
    }

    if (action === 'move-section-down' && sectionId) {
      this.moveSection(sectionId, 1);
      return;
    }

    if (action === 'delete-section' && sectionId) {
      this.deleteSection(sectionId);
      return;
    }

    if (!sectionId || !fieldId) {
      return;
    }

    if (action === 'move-field-up') {
      this.moveField(sectionId, fieldId, -1);
      return;
    }

    if (action === 'move-field-down') {
      this.moveField(sectionId, fieldId, 1);
      return;
    }

    if (action === 'duplicate-field') {
      this.duplicateField(sectionId, fieldId);
      return;
    }

    if (action === 'delete-field') {
      this.deleteField(sectionId, fieldId);
    }
  }

  selectSection(sectionId) {
    this.activeSectionId = sectionId;
    this.selectedEditorNode = { kind: 'section', sectionId };
    this.renderEditor();
  }

  selectField(sectionId, fieldId) {
    this.activeSectionId = sectionId;
    this.selectedEditorNode = { kind: 'field', sectionId, fieldId };
    this.renderEditor();
  }

  moveSection(sectionId, direction) {
    const index = this.editorState.sections.findIndex((section) => section.id === sectionId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= this.editorState.sections.length) {
      return;
    }

    const [section] = this.editorState.sections.splice(index, 1);
    this.editorState.sections.splice(targetIndex, 0, section);
    this.renderEditor();
  }

  deleteSection(sectionId) {
    if (this.editorState.sections.length === 1) {
      this.showNotification('Mindestens eine Sektion muss bestehen bleiben.', 'warning');
      return;
    }

    this.editorState.sections = this.editorState.sections.filter((section) => section.id !== sectionId);
    this.activeSectionId = this.editorState.sections[0]?.id || null;
    this.selectedEditorNode = this.activeSectionId
      ? { kind: 'section', sectionId: this.activeSectionId }
      : { kind: 'letterhead' };
    this.renderEditor();
  }

  updateEditorActionState() {
    if (this.elements.btnDeleteActiveSection) {
      this.elements.btnDeleteActiveSection.disabled = this.editorState.sections.length <= 1 || !this.activeSectionId;
    }
  }

  moveField(sectionId, fieldId, direction) {
    const section = this.findSection(sectionId);
    if (!section) {
      return;
    }

    const index = section.items.findIndex((field) => field.id === fieldId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= section.items.length) {
      return;
    }

    const [field] = section.items.splice(index, 1);
    section.items.splice(targetIndex, 0, field);
    this.renderEditor();
  }

  duplicateField(sectionId, fieldId) {
    const section = this.findSection(sectionId);
    const field = this.findField(sectionId, fieldId);
    if (!section || !field) {
      return;
    }

    const clone = {
      ...field,
      id: this.generateEditorId('field'),
      field_key: `${field.field_key}_copy`,
      options: Array.isArray(field.options) ? [...field.options] : [],
      items: Array.isArray(field.items) ? JSON.parse(JSON.stringify(field.items)) : []
    };

    const index = section.items.findIndex((item) => item.id === fieldId);
    section.items.splice(index + 1, 0, clone);
    this.selectedEditorNode = { kind: 'field', sectionId, fieldId: clone.id };
    this.renderEditor();
  }

  deleteField(sectionId, fieldId) {
    const section = this.findSection(sectionId);
    if (!section) {
      return;
    }

    section.items = section.items.filter((field) => field.id !== fieldId);
    this.selectedEditorNode = { kind: 'section', sectionId };
    this.renderEditor();
  }

  findSection(sectionId) {
    return this.editorState.sections.find((section) => section.id === sectionId) || null;
  }

  findField(sectionId, fieldId) {
    const section = this.findSection(sectionId);
    if (!section) {
      return null;
    }

    return section.items.find((field) => field.id === fieldId) || null;
  }

  fieldTypeLabel(type) {
    const labels = {
      text: 'Textfeld',
      textarea: 'Mehrzeiliges Textfeld',
      number: 'Zahlenfeld',
      date: 'Datum',
      radio: 'Radio',
      checkbox_single: 'Checkbox (einzeln)',
      checkbox_multiple: 'Checkbox (mehrfach)',
      static_text: 'Reiner Text',
      payment_data: 'Zahlungsdaten',
      repeater: 'Wiederholbare Liste',
      article_list: 'Artikel anzeigen (Bestand)',
      menu_list: 'Menü anzeigen (Bestand)',
      page_break: 'Seitenumbruch'
    };

    return labels[type] || type;
  }

  fieldTypeSupportsOptions(type) {
    return ['radio', 'checkbox_single', 'checkbox_multiple'].includes(type);
  }

  syncJsonFromEditor() {
    const schema = this.buildSchemaFromEditor();
    this.elements.schemaJsonInput.value = JSON.stringify(schema, null, 2);
  }

  editorDraftStorageKey() {
    return this.currentDetailTemplateId
      ? `form-template-draft:${this.currentDetailTemplateId}`
      : null;
  }

  saveEditorDraft() {
    const storageKey = this.editorDraftStorageKey();
    if (this.suspendDraftSave || !storageKey || !this.elements.schemaJsonInput) return;

    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({
        schema_json: this.elements.schemaJsonInput.value,
        editor_mode: this.editorMode
      }));
    } catch (_error) {
      // Keep the editor usable when browser storage is unavailable.
    }
  }

  restoreEditorDraft() {
    const storageKey = this.editorDraftStorageKey();
    if (!storageKey) return;

    let draft;
    try {
      draft = JSON.parse(window.sessionStorage.getItem(storageKey) || 'null');
    } catch (_error) {
      return;
    }

    if (!draft || typeof draft.schema_json !== 'string') return;

    const editorMode = draft.editor_mode === 'json' ? 'json' : 'visual';
    try {
      const schema = JSON.parse(draft.schema_json);
      if (Array.isArray(schema)) this.applySchemaToEditor(schema);
    } catch (_error) {
      // Invalid JSON remains available in the JSON editor for correction.
    }

    this.setEditorMode(editorMode);
    if (editorMode === 'json') {
      this.elements.schemaJsonInput.value = draft.schema_json;
    }
  }

  clearEditorDraft() {
    const storageKey = this.editorDraftStorageKey();
    if (!storageKey) return;

    try {
      window.sessionStorage.removeItem(storageKey);
    } catch (_error) {
      // Draft cleanup is best-effort when browser storage is unavailable.
    }
  }

  buildSchemaFromEditor() {
    const letterhead = {
      type: 'letterhead',
      field_key: 'letterhead',
      label: 'Dokumentenoptionen',
      practice_name: this.editorState.letterhead.practice_name,
      form_title: this.editorState.letterhead.form_title,
      subtitle: this.editorState.letterhead.subtitle,
      context_line: this.editorState.letterhead.context_line,
      contract_header_enabled: !!this.editorState.letterhead.contract_header_enabled,
      contract_provider_name: this.editorState.letterhead.contract_provider_name,
      contract_provider_owner: this.editorState.letterhead.contract_provider_owner,
      contract_provider_address: this.editorState.letterhead.contract_provider_address,
      contract_provider_role: this.editorState.letterhead.contract_provider_role,
      contract_client_name_field: this.editorState.letterhead.contract_client_name_field,
      contract_client_owner_field: this.editorState.letterhead.contract_client_owner_field,
      contract_client_address_field: this.editorState.letterhead.contract_client_address_field,
      contract_client_role: this.editorState.letterhead.contract_client_role,
      alignment: this.editorState.letterhead.alignment,
      show_practice_name: this.editorState.letterhead.show_practice_name,
      show_form_title: this.editorState.letterhead.show_form_title,
      show_subtitle: this.editorState.letterhead.show_subtitle,
      show_context_line: this.editorState.letterhead.show_context_line,
      signature_enabled: !!this.editorState.letterhead.signature_enabled,
      signature_left_label: String(this.editorState.letterhead.signature_left_label || 'Auftraggeber'),
      signature_right_label: String(this.editorState.letterhead.signature_right_label || 'Auftragnehmer'),
      signature_show_place_date: !!this.editorState.letterhead.signature_show_place_date,
      page_numbers_enabled: !!this.editorState.letterhead.page_numbers_enabled,
      watermark_enabled: this.editorState.letterhead.watermark_enabled,
      watermark_url: this.editorState.letterhead.watermark_url,
      watermark_opacity: Number(this.editorState.letterhead.watermark_opacity),
      watermark_width: Number(this.editorState.letterhead.watermark_width)
    };

    const sections = this.editorState.sections.map((section) => ({
      type: 'section',
      field_key: section.id,
      label: section.label,
      description: section.description,
      layout: 'vertical',
      optional: !!section.optional,
      enabled_by_default: !!section.enabled_by_default,
      visibility_field_key: section.visibility_field_key || '',
      visibility_operator: section.visibility_operator || 'equals',
      visibility_value: section.visibility_value || '',
      items: section.items.map((field, index) => ({
        field_key: field.field_key,
        type: field.type,
        label: field.label,
        required: !!field.required,
        optional: !!field.optional,
        enabled_by_default: !!field.enabled_by_default,
        toggle_label: String(field.toggle_label || field.label || '').trim(),
        width: field.width,
        flow: field.flow === 'inline' ? 'inline' : 'block',
        inline_width: Math.max(5, Math.min(100, Number(field.inline_width) || 25)),
        alignment: ['left', 'center', 'right'].includes(field.alignment) ? field.alignment : 'left',
        hide_label: !!field.hide_label,
        help_text: field.help_text,
        placeholder: field.placeholder,
        min: field.type === 'number' && field.min !== '' ? field.min : undefined,
        max: field.type === 'number' && field.max !== '' ? field.max : undefined,
        decimals: field.type === 'number' && field.decimals !== '' ? field.decimals : undefined,
        default_value: ['text', 'textarea'].includes(field.type)
          ? String(field.default_value || '')
          : (field.type === 'number' && field.default_value !== '' && field.default_value !== null && field.default_value !== undefined ? String(field.default_value) : ''),
        options: this.fieldTypeSupportsOptions(field.type) ? [...(field.options || [])] : [],
        content: field.content || '',
        font_size: Number(field.font_size) || 14,
        alignment: ['left', 'center', 'right'].includes(field.alignment) ? field.alignment : 'left',
        bold: !!field.bold,
        underline: !!field.underline,
        italic: !!field.italic,
        selected_items: Array.isArray(field.selected_items) ? [...field.selected_items] : [],
        menu_sort_order: field.menu_sort_order || 'menu',
        show_menu_title: field.type === 'menu_list' ? field.show_menu_title !== false : false,
        item_label: field.item_label || 'Eintrag',
        min_items: Number(field.min_items) || 0,
        max_items: Number(field.max_items) || 0,
        default_items: field.type === 'repeater' && Array.isArray(field.default_items) ? field.default_items : [],
        list_style: field.list_style === 'bullets' ? 'bullets' : 'cards',
        hide_item_labels: !!field.hide_item_labels,
        visibility_field_key: field.visibility_field_key || '',
        visibility_operator: field.visibility_operator || 'equals',
        visibility_value: field.visibility_value || '',
        items: field.type === 'repeater' && Array.isArray(field.items) ? field.items : [],
        position: index + 1
      }))
    }));

    return [letterhead, ...sections];
  }

  loadEditorFromJson() {
    const schema = this.parseSchemaJsonForEditor();
    if (!schema) {
      return false;
    }

    this.applySchemaToEditor(schema, { render: false });
    this.editorMode = 'json';
    this.setEditorMode('visual');
    this.renderEditor();
    this.showNotification('JSON in visuellen Editor übernommen', 'success');
    return true;
  }

  applySchemaToEditor(schema, options = {}) {
    const normalized = this.normalizeSchema(schema);
    this.editorState = normalized;
    this.activeSectionId = normalized.sections[0]?.id || null;
    this.selectedEditorNode = { kind: 'letterhead' };
    if (options.render !== false) {
      this.renderEditor();
    }
  }

  normalizeSchema(schema) {
    const state = this.createEmptyEditorState();
    state.sections = [];

    const defaultSection = this.createSection('Sektion 1');
    let hasDefaultFields = false;

    schema.forEach((item) => {
      if (!item || typeof item !== 'object') {
        return;
      }

      const normalizedType = String(item.type || '').trim().toLowerCase();
      if (normalizedType === 'letterhead') {
        state.letterhead.practice_name = String(item.practice_name || state.letterhead.practice_name);
        state.letterhead.form_title = String(item.form_title || item.label || state.letterhead.form_title);
        state.letterhead.subtitle = String(item.subtitle || state.letterhead.subtitle);
        state.letterhead.context_line = String(item.context_line ?? state.letterhead.context_line);
        state.letterhead.contract_provider_name = String(item.contract_provider_name ?? state.letterhead.contract_provider_name);
        state.letterhead.contract_provider_owner = String(item.contract_provider_owner ?? state.letterhead.contract_provider_owner);
        state.letterhead.contract_provider_address = String(item.contract_provider_address ?? state.letterhead.contract_provider_address);
        state.letterhead.contract_provider_role = String(item.contract_provider_role ?? state.letterhead.contract_provider_role);
        state.letterhead.contract_client_name_field = String(item.contract_client_name_field ?? state.letterhead.contract_client_name_field);
        state.letterhead.contract_client_owner_field = String(item.contract_client_owner_field ?? state.letterhead.contract_client_owner_field);
        state.letterhead.contract_client_address_field = String(item.contract_client_address_field ?? state.letterhead.contract_client_address_field);
        state.letterhead.contract_client_role = String(item.contract_client_role ?? state.letterhead.contract_client_role);
        if (state.letterhead.contract_provider_role === 'Auftraggeber' && state.letterhead.contract_client_role === 'Auftragnehmer') {
          state.letterhead.contract_provider_role = 'Auftragnehmer';
          state.letterhead.contract_client_role = 'Auftraggeber';
        }
        state.letterhead.alignment = ['left', 'center', 'right'].includes(item.alignment) ? item.alignment : 'left';
        state.letterhead.signature_left_label = String(item.signature_left_label ?? state.letterhead.signature_left_label);
        state.letterhead.signature_right_label = String(item.signature_right_label ?? state.letterhead.signature_right_label);
        ['show_practice_name', 'show_form_title', 'show_subtitle', 'show_context_line', 'contract_header_enabled', 'signature_enabled', 'signature_show_place_date', 'page_numbers_enabled', 'watermark_enabled'].forEach((key) => {
          if (Object.prototype.hasOwnProperty.call(item, key)) state.letterhead[key] = !!item[key];
        });
        state.letterhead.watermark_url = String(item.watermark_url || '');
        state.letterhead.watermark_opacity = Number(item.watermark_opacity) || 0.12;
        state.letterhead.watermark_width = Number(item.watermark_width) || 60;
        return;
      }

      if (normalizedType === 'section' || normalizedType === 'group') {
        const section = this.createSection(String(item.label ?? 'Sektion'));
        section.id = String(item.field_key || section.id);
        section.description = String(item.description || '');
        section.optional = !!item.optional;
        section.enabled_by_default = !!item.enabled_by_default;
        section.visibility_field_key = String(item.visibility_field_key || '');
        section.visibility_operator = String(item.visibility_operator || 'equals');
        section.visibility_value = String(item.visibility_value ?? '');
        const children = Array.isArray(item.items)
          ? item.items
          : (Array.isArray(item.fields) ? item.fields : (Array.isArray(item.children) ? item.children : []));
        section.items = children
          .filter((child) => child && typeof child === 'object' && String(child.type || '').trim() !== '')
          .map((child) => this.normalizeField(child));
        state.sections.push(section);
        return;
      }

      if (String(item.field_key || '').trim() !== '' && normalizedType !== '') {
        defaultSection.items.push(this.normalizeField(item));
        hasDefaultFields = true;
      }
    });

    if (hasDefaultFields) {
      state.sections.unshift(defaultSection);
    }

    if (state.sections.length === 0) {
      state.sections.push(this.createSection('Sektion 1'));
    }

    return state;
  }

  normalizeField(field) {
    return {
      id: this.generateEditorId('field'),
      field_key: String(field.field_key || '').trim() || this.generateEditorId('field_key'),
      label: String(field.label || 'Neues Feld'),
      type: String(field.type || 'text'),
      required: !['static_text', 'payment_data', 'page_break', 'article_list', 'menu_list'].includes(String(field.type || '').toLowerCase()) && !!field.required,
      optional: !!field.optional,
      enabled_by_default: !!field.enabled_by_default,
      toggle_label: String(field.toggle_label || field.label || '').trim(),
      width: String(field.type || '').toLowerCase() === 'payment_data' ? 'full' : (field.width === 'half' ? 'half' : 'full'),
      flow: String(field.type || '').toLowerCase() === 'payment_data' ? 'block' : (field.flow === 'inline' ? 'inline' : 'block'),
      inline_width: Math.max(5, Math.min(100, Number(field.inline_width) || 25)),
      hide_label: !!field.hide_label,
      help_text: String(field.help_text || ''),
      placeholder: String(field.placeholder || ''),
      min: field.min ?? '',
      max: field.max ?? '',
      decimals: field.decimals ?? '',
      default_value: String(field.type || '').toLowerCase() === 'number'
        ? (field.default_value === '' || field.default_value === null || field.default_value === undefined ? '' : String(field.default_value))
        : String(field.default_value ?? ''),
      options: Array.isArray(field.options)
        ? field.options.map((option) => String(option)).filter(Boolean)
        : [],
      content: String(field.content || ''),
      font_size: Number(field.font_size) || 14,
      alignment: ['left', 'center', 'right'].includes(field.alignment) ? field.alignment : 'left',
      bold: Object.prototype.hasOwnProperty.call(field, 'bold') ? !!field.bold : ['text', 'textarea', 'number', 'date', 'repeater'].includes(String(field.type || '').toLowerCase()),
      underline: !!field.underline,
      italic: !!field.italic,
      selected_items: Array.isArray(field.selected_items) ? field.selected_items : [],
      menu_sort_order: ['menu', 'alphabetical', 'plu', 'price'].includes(field.menu_sort_order) ? field.menu_sort_order : 'menu',
      show_menu_title: String(field.type || '').toLowerCase() === 'menu_list' ? field.show_menu_title !== false : false,
      visibility_field_key: String(field.visibility_field_key || ''),
      visibility_operator: String(field.visibility_operator || 'equals'),
      visibility_value: String(field.visibility_value ?? ''),
      item_label: String(field.item_label || 'Eintrag'),
      min_items: Math.max(0, Number(field.min_items) || 0),
      max_items: Math.max(0, Number(field.max_items) || 0),
      default_items: Array.isArray(field.default_items) ? field.default_items : [],
      list_style: field.list_style === 'bullets' ? 'bullets' : 'cards',
      hide_item_labels: !!field.hide_item_labels,
      items: Array.isArray(field.items) ? field.items : []
    };
  }

  formatSchemaJson() {
    try {
      const parsed = JSON.parse(this.elements.schemaJsonInput.value || '[]');
      this.elements.schemaJsonInput.value = JSON.stringify(parsed, null, 2);
      this.clearFieldError('errorSchemaJson');
    } catch (error) {
      this.setFieldError('errorSchemaJson', `JSON-Fehler: ${error.message}`);
    }
  }

  switchTab(tabName, syncUrl = true) {
    document.querySelectorAll('.modal-tab-btn').forEach((btn) => {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-selected', 'false');
    });

    document.querySelectorAll('.modal-tab-content').forEach((content) => {
      content.classList.remove('is-active');
    });

    const btn = document.querySelector(`[data-tab="${tabName}"]`);
    const content = document.querySelector(`.modal-tab-content[data-tab="${tabName}"]`);

    if (btn) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');
    }

    if (content) {
      content.classList.add('is-active');
    }

    if (syncUrl && this.currentDetailTemplateId) {
      const targetPath = this.getTemplateTabPath(this.currentDetailTemplateId, tabName);
      if (window.location.pathname !== targetPath) {
        window.history.replaceState({}, '', targetPath);
      }
    }
  }

  getTemplateTabPath(templateId, tabName) {
    if (!templateId) {
      return '/form-templates';
    }

    if (tabName === 'metadata') {
      return `/form-templates/${templateId}/settings`;
    }

    if (tabName === 'versions') {
      return `/form-templates/${templateId}/versions`;
    }

    return `/form-templates/${templateId}`;
  }

  openModal(modal) {
    this.lastFocusedBeforeModal = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

    [this.elements.templateModal, this.elements.detailModal, this.elements.publishModal].forEach((otherModal) => {
      if (otherModal && otherModal !== modal) {
        otherModal.classList.remove('is-open');
        otherModal.hidden = true;
        otherModal.setAttribute('aria-hidden', 'true');
      }
    });

    modal.hidden = false;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    window.requestAnimationFrame(() => {
      const focusTarget = modal.querySelector('button, input, textarea, select, [href], [tabindex]:not([tabindex="-1"])');
      if (focusTarget instanceof HTMLElement) {
        focusTarget.focus();
      }
    });
  }

  closeModal(modal) {
    if (modal.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    modal.classList.remove('is-open');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');

    const hasOpenModal = [this.elements.templateModal, this.elements.detailModal, this.elements.publishModal]
      .some((activeModal) => activeModal && activeModal.classList.contains('is-open'));

    document.body.style.overflow = hasOpenModal ? 'hidden' : '';

    if (!hasOpenModal && this.lastFocusedBeforeModal instanceof HTMLElement) {
      window.requestAnimationFrame(() => {
        this.lastFocusedBeforeModal.focus();
        this.lastFocusedBeforeModal = null;
      });
    }
  }

  closeAllModals() {
    [this.elements.templateModal, this.elements.detailModal, this.elements.publishModal].forEach((modal) => {
      if (modal) {
        this.closeModal(modal);
      }
    });
  }

  displayFormErrors(errors, prefix = '') {
    const errorIdMap = {
      template_key: prefix === 'edit' ? 'errorEditTemplateKey' : 'errorTemplateKey',
      name: prefix === 'edit' ? 'errorEditName' : 'errorName',
      description: prefix === 'edit' ? 'errorEditDescription' : 'errorDescription',
      schema_json: 'errorSchemaJson',
      payload: 'errorSchemaJson'
    };

    Object.entries(errors).forEach(([field, messages]) => {
      const errorId = errorIdMap[field] || `error${field.charAt(0).toUpperCase() + field.slice(1)}`;
      this.setFieldError(errorId, Array.isArray(messages) ? messages[0] : messages);
    });
  }

  setFieldError(errorId, message) {
    const errorEl = document.getElementById(errorId);
    if (errorEl) {
      errorEl.textContent = message;
    }
  }

  clearFieldError(errorId) {
    const errorEl = document.getElementById(errorId);
    if (errorEl) {
      errorEl.textContent = '';
    }
  }

  clearFormErrors() {
    document.querySelectorAll('.form-error').forEach((el) => {
      el.textContent = '';
    });
  }

  unwrapApiPayload(responseBody) {
    if (!responseBody || typeof responseBody !== 'object') {
      return {};
    }

    const payload = responseBody.data;
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      return payload;
    }

    return responseBody;
  }

  showNotification(message, type = 'info') {
    if (typeof window.adminShowNotification === 'function') {
      window.adminShowNotification(type, message);
    }
  }

  formatDate(dateString) {
    if (!dateString) {
      return '-';
    }

    const date = new Date(dateString);
    return date.toLocaleDateString('de-DE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  }

  escapeHtml(text) {
    text = String(text || '');
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, (match) => map[match]);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.adminTemplatesUI = new AdminSessionTemplatesUI();
});