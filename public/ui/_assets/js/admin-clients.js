(function () {
    'use strict';

    var cfg = window.__ADMIN_CLIENTS_CONFIG || {};
    var root = document.getElementById('adminClientsRoot');
    if (!root) return;

    var canView = !!cfg.can_view_clients;
    var canManage = !!cfg.can_manage_clients;
    var canUseFormTemplates = !!cfg.can_use_form_templates_for_clients;
    var canViewProjects = !!cfg.can_view_projects;
    var viewMode = normalizeViewMode(cfg.view_mode);

    function allowedDetailTabs() {
        var tabs = ['info', 'forms'];
        if (canUseFormTemplates) {
            tabs.push('new-form');
            tabs.push('export');
        }

        return tabs;
    }

    var state = {
        sort: cfg.default_sort || 'last_name',
        direction: cfg.default_direction || 'asc',
        page: parsePositiveInt(cfg.default_page, 1),
        perPage: resolveDefaultPerPage(),
        search: '',
        total: 0,
        totalPages: 1,
        clients: [],
        loadingList: false,
        selectedClientId: parsePositiveInt(cfg.initial_client_id, 0) || null,
        selectedClient: null,
        focusedTicketId: null,
        loadingDetail: false,
        loadingRecords: false,
        formRecords: [],
        bookings: [],
        invoiceBookings: [],
        projects: [],
        loadingProjects: false,
        projectDetails: {},
        templates: [],
        templatesLoaded: false,
        selectedTemplateId: null,
        detailTab: 'info',
        infoSubtab: cfg.initial_packages_open ? 'packages' : (cfg.initial_invoices_open ? 'invoices' : 'overview'),
        loadingHistory: false,
        historyItems: [],
        loadingTickets: false,
        tickets: [],
        loadingTicketIndex: false,
        ticketIndexRows: [],
        loadingContracts: false,
        contracts: [],
        loadingPackages: false,
        packages: [],
        loadingInvoices: false,
        emailValidation: { value: '', status: 'idle', message: '' },
        formDraft: {},
        formErrors: {},
        formTouched: {},
        contractTemplateId: null,
        contractTemplateValues: {},
    };

    hydrateFromUrl();

    if (viewMode === 'list') {
        fetchList();
    } else if (viewMode === 'tickets') {
        fetchTicketsIndex();
    } else {
        if (!state.selectedClientId) {
            window.location.href = '/clients';
            return;
        }
        loadRecordView();
    }

    window.addEventListener('popstate', function () {
        hydrateFromUrl();
        if (viewMode === 'list') {
            fetchList();
        } else if (viewMode === 'tickets') {
            fetchTicketsIndex();
        } else {
            if (!state.selectedClientId) {
                window.location.href = '/clients';
                return;
            }
            loadRecordView();
        }
    });

    function hydrateFromUrl() {
        var qs = new URLSearchParams(window.location.search || '');
        state.search = trim(qs.get('q'));

        var sort = trim(qs.get('sort'));
        if (sort !== '') state.sort = sort;

        var direction = trim(qs.get('direction'));
        if (direction === 'asc' || direction === 'desc') state.direction = direction;

        var page = trim(qs.get('page'));
        if (/^\d+$/.test(page)) state.page = Math.max(1, parseInt(page, 10));

        var tab = trim(qs.get('tab'));
        if (tab !== '' && inArray(tab, allowedDetailTabs())) {
            state.detailTab = tab;
        }

        if (!canUseFormTemplates && inArray(state.detailTab, ['new-form', 'export'])) {
            state.detailTab = 'info';
        }

        state.focusedTicketId = null;
        var infoSection = trim(qs.get('info_section'));
        if (infoSection !== '') {
            if (infoSection === 'history') {
                state.infoSubtab = 'appointments';
            } else
            if (infoSection.indexOf('tickets/') === 0) {
                state.infoSubtab = 'tickets';
                state.focusedTicketId = parsePositiveInt(infoSection.slice(8), 0) || null;
            } else if (inArray(infoSection, ['overview', 'projects', 'invoices', 'packages', 'contracts', 'appointments', 'tickets'])) {
                state.infoSubtab = infoSection;
            }
        }

        var queryTicketId = parsePositiveInt(qs.get('ticket_id'), 0);
        if (queryTicketId > 0) {
            state.infoSubtab = 'tickets';
            state.focusedTicketId = queryTicketId;
        }

        var path = window.location.pathname || '/clients';
        var detailMatch = path.match(/^\/clients\/(\d+)$/);
        state.selectedClientId = detailMatch ? parseInt(detailMatch[1], 10) : null;
    }

    function listQueryString() {
        var qs = new URLSearchParams();
        qs.set('sort', state.sort);
        qs.set('direction', state.direction);
        qs.set('page', String(state.page));
        qs.set('per_page', String(state.perPage));
        if (state.search !== '') qs.set('q', state.search);
        return qs.toString();
    }

    function writeRecordUrl(push) {
        if (!state.selectedClientId) return;
        var qs = new URLSearchParams();
        if (state.detailTab !== 'info') qs.set('tab', state.detailTab);
        if (state.detailTab === 'info' && state.infoSubtab !== 'overview') qs.set('info_section', state.infoSubtab);
        var nextUrl = '/clients/' + state.selectedClientId + (qs.toString() ? ('?' + qs.toString()) : '');
        if (push) window.history.pushState(null, '', nextUrl);
        else window.history.replaceState(null, '', nextUrl);
    }

    function resolveDefaultPerPage() {
        var isMobile = window.matchMedia('(max-width: 1023px)').matches;
        var mobileDefault = parsePositiveInt(cfg.default_per_page_mobile, 10);
        var desktopDefault = parsePositiveInt(cfg.default_per_page_desktop, 20);
        return isMobile ? mobileDefault : desktopDefault;
    }

    function render() {
        if (!canView) {
            root.innerHTML = '<div class="admin-clients-empty">Keine Berechtigung für die Clientansicht.</div>';
            return;
        }

        if (viewMode === 'list') root.innerHTML = renderListView();
        else if (viewMode === 'tickets') root.innerHTML = renderTicketsIndexView();
        else root.innerHTML = renderRecordView();

        bindEvents();
    }

    function renderTicketsIndexView() {
        var rows = '';
        if (state.loadingTicketIndex) {
            rows = '<tr><td colspan="9" class="admin-clients-empty">Lade Tickets...</td></tr>';
        } else if (!Array.isArray(state.ticketIndexRows) || state.ticketIndexRows.length === 0) {
            rows = '<tr><td colspan="9" class="admin-clients-empty">Keine Tickets gefunden.</td></tr>';
        } else {
            rows = state.ticketIndexRows.map(function (item) {
                var ticketId = parsePositiveInt(item && item.id, 0);
                var clientId = parsePositiveInt(item && item.client_id, 0);
                var link = clientId > 0 && ticketId > 0
                    ? ('/clients/' + clientId + '?info_section=tickets/' + ticketId)
                    : '';
                var openLinkHtml = link !== ''
                    ? ('<a class="admin-clients-page-btn" href="' + escapeHtml(link) + '">Ticket öffnen</a>')
                    : '<span class="admin-clients-muted">Kein Klient</span>';
                var editButtonHtml = canManage && ticketId > 0
                    ? ('<button type="button" class="admin-clients-page-btn" data-edit-ticket="' + escapeHtml(String(ticketId)) + '">Bearbeiten</button>')
                    : '';

                return '' +
                    '<tr>' +
                    '  <td>#' + escapeHtml(String(ticketId > 0 ? ticketId : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.client_name ? item.client_name : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.ticket_type ? item.ticket_type : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.category ? item.category : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.priority ? item.priority : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.status ? item.status : '-')) + '</td>' +
                    '  <td>' + escapeHtml(String(item && item.subject ? item.subject : '-')) + '</td>' +
                    '  <td><div class="admin-clients-inline-actions">' + editButtonHtml + '</div></td>' +
                    '  <td><div class="admin-clients-inline-actions">' + openLinkHtml + '</div></td>' +
                    '</tr>';
            }).join('');
        }

        return '' +
            '<div class="admin-clients-toolbar">' +
            '  <form class="admin-clients-search" data-search-form>' +
            '    <input class="admin-clients-search-input" name="q" type="search" value="' + escapeHtml(state.search) + '" placeholder="Ticket nach Betreff, Typ oder Klient suchen" />' +
            '    <button type="submit" class="admin-clients-page-btn">Suchen</button>' +
            '  </form>' +
            '  <div class="admin-clients-toolbar-right">' +
            '    <div class="admin-clients-meta">Gesamt: ' + state.total + '</div>' +
            '  </div>' +
            '</div>' +
            '<section class="admin-clients-pane admin-clients-pane--list-only">' +
            '  <div class="admin-clients-pane-head">Ticket-Liste</div>' +
            '  <div class="admin-clients-table-wrap">' +
            '    <table class="admin-clients-table">' +
            '      <thead><tr>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="id">ID ' + sortIndicator('id') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="client_name">Klient ' + sortIndicator('client_name') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="ticket_type">Typ ' + sortIndicator('ticket_type') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="category">Kategorie ' + sortIndicator('category') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="priority">Priorität ' + sortIndicator('priority') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="status">Status ' + sortIndicator('status') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="subject">Betreff ' + sortIndicator('subject') + '</button></th>' +
            '        <th>Bearbeiten</th>' +
            '        <th>Aktion</th>' +
            '      </tr></thead>' +
            '      <tbody>' + rows + '</tbody>' +
            '    </table>' +
            '  </div>' +
            '  <div class="admin-clients-pagination">' +
            '    <div class="admin-clients-pagination-info">Seite ' + state.page + ' / ' + state.totalPages + '</div>' +
            '    <div class="admin-clients-pagination-controls">' +
            '      <button type="button" class="admin-clients-page-btn" data-page-prev ' + (state.page <= 1 ? 'disabled' : '') + '>Zurück</button>' +
            '      <button type="button" class="admin-clients-page-btn" data-page-next ' + (state.page >= state.totalPages ? 'disabled' : '') + '>Weiter</button>' +
            '    </div>' +
            '  </div>' +
            '</section>';
    }

    function renderListView() {
        var rows = '';
        if (state.loadingList) {
            rows = '<tr><td colspan="4" class="admin-clients-empty">Lade Clients...</td></tr>';
        } else if (state.clients.length === 0) {
            rows = '<tr><td colspan="4" class="admin-clients-empty">Keine Clients gefunden.</td></tr>';
        } else {
            rows = state.clients.map(function (item) {
                var addressText = String(item.address || '').trim();
                var address = addressText !== ''
                    ? escapeHtml(addressText).replace(/(?:\r\n|\r|\n)/g, '<br>')
                    : '-';
                var phone = escapeHtml(item.phone || '-');
                return '' +
                    '<tr class="admin-clients-row admin-clients-row--primary" data-row-id="' + item.id + '">' +
                    '  <td>' + escapeHtml(item.name || '') + '</td>' +
                    '  <td>' + escapeHtml(item.email || '') + '</td>' +
                    '  <td>' + escapeHtml(item.phone || '') + '</td>' +
                    '  <td class="admin-clients-desktop-only">' + escapeHtml(item.address || '') + '</td>' +
                    '</tr>' +
                    '<tr class="admin-clients-row admin-clients-row--mobile-meta" data-row-id="' + item.id + '">' +
                    '  <td class="admin-clients-address-cell">' + address + '</td>' +
                    '  <td class="admin-clients-desktop-only"></td>' +
                    '  <td class="admin-clients-desktop-only"></td>' +
                    '</tr>';
            }).join('');
        }

        return '' +
            '<div class="admin-clients-toolbar">' +
            '  <form class="admin-clients-search" data-search-form>' +
            '    <input class="admin-clients-search-input" name="q" type="search" value="' + escapeHtml(state.search) + '" placeholder="Client nach Name oder E-Mail suchen" />' +
            '    <button type="submit" class="admin-clients-page-btn">Suchen</button>' +
            '  </form>' +
            '  <div class="admin-clients-toolbar-right">' +
            (canManage ? '    <button type="button" class="admin-clients-page-btn admin-clients-create-btn" data-create-client>Client anlegen</button>' : '') +
            '    <div class="admin-clients-meta">Gesamt: ' + state.total + '</div>' +
            '  </div>' +
            '</div>' +
            '<section class="admin-clients-pane admin-clients-pane--list-only">' +
            '  <div class="admin-clients-pane-head">Client-Liste</div>' +
            '  <div class="admin-clients-table-wrap">' +
            '    <table class="admin-clients-table">' +
            '      <thead><tr>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="name">Name ' + sortIndicator('name') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="email">E-Mail ' + sortIndicator('email') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="phone">Telefon ' + sortIndicator('phone') + '</button></th>' +
            '        <th><button type="button" class="admin-clients-sort" data-sort="address">Adresse ' + sortIndicator('address') + '</button></th>' +
            '      </tr></thead>' +
            '      <tbody>' + rows + '</tbody>' +
            '    </table>' +
            '  </div>' +
            '  <div class="admin-clients-pagination">' +
            '    <div class="admin-clients-pagination-info">Seite ' + state.page + ' / ' + state.totalPages + '</div>' +
            '    <div class="admin-clients-pagination-controls">' +
            '      <button type="button" class="admin-clients-page-btn" data-page-prev ' + (state.page <= 1 ? 'disabled' : '') + '>Zurück</button>' +
            '      <button type="button" class="admin-clients-page-btn" data-page-next ' + (state.page >= state.totalPages ? 'disabled' : '') + '>Weiter</button>' +
            '    </div>' +
            '  </div>' +
            '</section>';
    }

    function renderRecordView() {
        if (state.loadingDetail) {
            return '<section class="admin-clients-pane admin-clients-pane--detail-only"><div class="admin-clients-empty">Lade Klientenakte...</div></section>';
        }

        if (!state.selectedClient) {
            return '<section class="admin-clients-pane admin-clients-pane--detail-only"><div class="admin-clients-empty">Klientenakte konnte nicht geladen werden.</div></section>';
        }

        var c = state.selectedClient;
        return '' +
            '<section class="admin-clients-pane admin-clients-pane--detail-only">' +
            '  <div class="admin-clients-pane-head admin-clients-pane-head--record">' +
            '    <a class="admin-clients-back" href="/clients">Zur Listenansicht</a>' +
            '    <span>Klientenakte: ' + escapeHtml(c.name || '') + ' <span class="admin-clients-id">#' + escapeHtml(String(c.id || '')) + '</span></span>' +
            '  </div>' +
            '  <div class="admin-clients-detail-content">' + renderInfoTab(c) + '</div>' +
            '</section>';
    }

    function renderInfoTab(c) {
        return '' +
            '<section class="admin-clients-card">' +
            '  <h3 class="admin-clients-card-title">Klienteninformationen</h3>' +
            '  <div class="admin-clients-detail-grid">' +
            detailField('Unternehmen', '<input id="clientCompanyName" class="admin-clients-input" type="text" value="' + escapeHtml(c.company_name || '') + '" ' + (canManage ? '' : 'disabled') + ' />') +
            detailField('Name', '<input id="clientName" class="admin-clients-input" type="text" value="' + escapeHtml(c.name) + '" ' + (canManage ? '' : 'disabled') + ' />') +
            detailField('E-Mail', '<input id="clientEmail" class="admin-clients-input" type="email" value="' + escapeHtml(c.email || '') + '" ' + (canManage ? '' : 'disabled') + ' />') +
            detailField('Telefon', '<input id="clientPhone" class="admin-clients-input" type="text" value="' + escapeHtml(c.phone || '') + '" ' + (canManage ? '' : 'disabled') + ' />') +
            detailField('Adresse', '<textarea id="clientAddress" class="admin-clients-textarea" ' + (canManage ? '' : 'disabled') + '>' + escapeHtml(c.address || '') + '</textarea>') +
            '  </div>' +
            (canManage ? '  <div class="admin-clients-actions"><button type="button" class="admin-clients-page-btn" data-save-client>Speichern</button></div>' : '') +
            '</section>' +
            '<section class="admin-clients-card">' +
            '  <div class="admin-clients-subtabs" role="tablist" aria-label="Zusaetzliche Klienteninformationen">' +
            infoTabButton('overview', 'Übersicht') +
            infoTabButton('projects', 'Projekte') +
            infoTabButton('appointments', 'Termine') +
            infoTabButton('tickets', 'Tickets') +
            infoTabButton('invoices', 'Rechnungen') +
            infoTabButton('contracts', 'Verträge') +
            '  </div>' +
            '  <div class="admin-clients-subtab-content">' + renderInfoSubtab(c) + '</div>' +
            '</section>';
    }

    function renderInfoSubtab(client) {
        if (state.infoSubtab === 'projects') return renderProjectsSection();
        if (state.infoSubtab === 'appointments') return renderAppointmentsSection();
        if (state.infoSubtab === 'tickets') return renderTicketsSection();
        if (state.infoSubtab === 'invoices') return renderInvoicesSection();
        if (state.infoSubtab === 'contracts') return renderContractsSection();
        return renderInfoOverviewSection(client);
    }

    function renderInfoOverviewSection(client) {
        return '' +
            '<div class="admin-clients-overview-grid">' +
            overviewMetric('Projekte', String(state.projects.length), 'Alle Projekte des Clients inkl. Unterstruktur.') +
            overviewMetric('Termine', String(state.historyItems.length), 'Alle Termine des Clients mit Direktlink zur Detailansicht.') +
            overviewMetric('Tickets', String(state.tickets.length), 'Support- und Service-Tickets des Clients.') +
            overviewMetric('Rechnungen', String(countInvoices()), 'Buchungen mit Rechnungsbezug inklusive PDF-Status.') +
            overviewMetric('Testprotokolle', String(countTestProtocols()), 'Abgeschlossene oder laufende Testprotokolle aus Projektphasen.') +
            '</div>' +
            '<div class="admin-clients-detail-grid admin-clients-detail-grid--compact">' +
            detailField('Zeitzone', escapeHtml(client.timezone || '-')) +
            detailField('Angelegt', escapeHtml(formatDateTime(client.created_at))) +
            detailField('Zuletzt aktualisiert', escapeHtml(formatDateTime(client.updated_at))) +
            '</div>';
    }

    function renderProjectsSection() {
        if (state.loadingProjects) {
            return '<div class="admin-clients-empty">Lade Projektstruktur...</div>';
        }

        if (!Array.isArray(state.projects) || state.projects.length === 0) {
            return '<div class="admin-clients-empty">Keine Projekte vorhanden.</div>';
        }

        return '<div class="admin-clients-project-shell">' + state.projects.map(function (project) {
            var projectId = parsePositiveInt(project && project.id, 0);
            var details = projectId > 0 ? state.projectDetails[projectId] : null;
            var phases = details && Array.isArray(details.phases) ? details.phases : [];
            var members = details && Array.isArray(details.members) ? details.members : [];
            var contracts = details && Array.isArray(details.contracts) ? details.contracts : [];
            var testProtocols = details && Array.isArray(details.testProtocols) ? details.testProtocols : [];
            var files = details && Array.isArray(details.files) ? details.files : [];
            var notes = details && Array.isArray(details.notes) ? details.notes : [];
            var invoices = Array.isArray(project && project.invoices) ? project.invoices : [];
            var loadingHint = details && details.loading ? '<div class="admin-clients-project-empty">Projektdetails werden geladen...</div>' : '';

            return '' +
                '<article class="admin-clients-project-card">' +
                '  <header class="admin-clients-project-head">' +
                '    <h4 class="admin-clients-project-name">' + escapeHtml(String(project && project.name ? project.name : 'Projekt')) + '</h4>' +
                '    <div class="admin-clients-inline-actions">' +
                '      <span class="admin-clients-project-status">Status: ' + escapeHtml(String(project && project.status ? project.status : '-')) + '</span>' +
                (canViewProjects && projectId > 0
                    ? '      <a class="admin-clients-page-btn" href="/projects/' + projectId + '">Projekt ansehen</a>'
                    : '') +
                '    </div>' +
                '  </header>' +
                '  <div class="admin-clients-project-meta">' +
                renderProjectBadge('Contracts', contracts.length) +
                renderProjectBadge('Invoices', invoices.length) +
                renderProjectBadge('Phases', phases.length) +
                // renderProjectBadge('TestProtocols', testProtocols.length) +
                renderProjectBadge('Members', members.length) +
                // renderProjectBadge('Files', files.length) +
                // renderProjectBadge('Notes', notes.length) +
                '  </div>' +
                '  <div class="admin-clients-project-details">' +
                renderProjectNode('Contracts', contracts.map(function (item) {
                    var contractId = parsePositiveInt(item && item.id, 0);
                    var title = trim(String(item && item.title ? item.title : ''));
                    var start = trim(String(item && item.start_date ? item.start_date : ''));
                    var end = trim(String(item && item.end_date ? item.end_date : ''));
                    var label = title !== '' ? title : ('Vertrag #' + (contractId > 0 ? contractId : '-'));
                    var range = (start !== '' || end !== '') ? (' · Laufzeit: ' + (start !== '' ? start : '-') + ' bis ' + (end !== '' ? end : '-')) : '';
                    return label + (contractId > 0 ? (' · ID: #' + contractId) : '') + range;
                })) +
                renderProjectNode('Invoices', invoices.map(function (item) {
                    var invoiceNo = item && item.invoice_number ? String(item.invoice_number) : String(item && item.id ? item.id : '-');
                    return '#' + invoiceNo + ' · ' + String(item && item.status ? item.status : '-') + ' · ' + formatCurrency(item && item.total_amount, item && item.currency_code ? item.currency_code : 'EUR');
                })) +
                renderProjectNode('Phases', phases.map(function (item) {
                    return String(item && item.phase_name ? item.phase_name : '-') + ' · ' + String(item && item.status ? item.status : '-') + ' · ' + formatPhaseProgress(item);
                })) +
                // renderProjectNode('TestProtocols', testProtocols.map(function (item) {
                //     return String(item.template_name || item.template_key || 'Protokoll') + ' · ' + String(item.status || '-') + ' · Phase: ' + String(item.phase_name || '-');
                // })) +
                renderProjectNode('Members', members.map(function (item) {
                    var user = item && item.user ? item.user : {};
                    var fullName = trim(String(user.first_name || '') + ' ' + String(user.last_name || ''));
                    return (fullName !== '' ? fullName : String(user.email || '-')) + ' · Rolle: ' + String(item && item.role ? item.role : '-');
                })) +
                // renderProjectNode('Files', files.map(function (item) {
                //     var base = String(item && item.original_filename ? item.original_filename : 'Anhang');
                //     if (item && item.download_url) {
                //         return '<a class="admin-clients-link" href="' + escapeHtml(String(item.download_url)) + '">' + escapeHtml(base) + '</a>';
                //     }
                //     return escapeHtml(base);
                // }), true) +
                // renderProjectNode('Notes', notes.map(function (item) {
                //     return String(item || '');
                // })) +
                loadingHint +
                '  </div>' +
                '</article>';
        }).join('') + '</div>';
    }

    function renderProjectBadge(key, value) {
        return '' +
            '<div class="admin-clients-project-badge">' +
            '  <span class="admin-clients-project-badge-key">' + escapeHtml(String(key || '')) + '</span>' +
            '  <span class="admin-clients-project-badge-value">' + escapeHtml(String(value || 0)) + '</span>' +
            '</div>';
    }

    function renderProjectNode(label, values, alreadyEscaped) {
        var items = Array.isArray(values) ? values : [];
        var body = '';
        if (items.length === 0) {
            body = '<div class="admin-clients-project-empty">Keine Einträge vorhanden.</div>';
        } else {
            body = '<ul class="admin-clients-project-list">' + items.map(function (value) {
                var content = alreadyEscaped ? String(value || '') : escapeHtml(String(value || '-'));
                return '<li class="admin-clients-project-item">' + content + '</li>';
            }).join('') + '</ul>';
        }

        return '' +
            '<details class="admin-clients-project-node">' +
            '  <summary>' + escapeHtml(String(label || '')) + '</summary>' +
            body +
            '</details>';
    }

    function renderAppointmentsSection() {
        if (state.loadingHistory) {
            return '<div class="admin-clients-empty">Lade Termine...</div>';
        }

        if (state.historyItems.length === 0) {
            return '<div class="admin-clients-empty">Keine Termine vorhanden.</div>';
        }

        return '<div class="admin-clients-stack">' + state.historyItems.map(function (item) {
            var linkUrl = item.appointment_url || item.booking_url || '';
            var appointmentAt = formatDateTime(item.appointment_date || item.happened_at);
            var serviceName = trim(String(item.service_name || ''));
            var status = trim(String(item.status || ''));
            var duration = parsePositiveInt(item.duration_minutes, 0);

            var title = trim(String(item.title || ''));
            if (title === '') {
                title = serviceName !== '' ? ('Termin: ' + serviceName) : 'Termin';
            }

            var description = trim(String(item.description || ''));
            if (description === '') {
                var parts = [];
                parts.push('Zeit: ' + appointmentAt);
                if (status !== '') parts.push('Status: ' + status);
                if (duration > 0) parts.push('Dauer: ' + duration + ' min');
                description = parts.join(' | ');
            }

            var link = linkUrl
                ? '<a class="admin-clients-link" href="' + escapeHtml(String(linkUrl)) + '">Termin öffnen</a>'
                : '';
            return '' +
                '<article class="admin-clients-entry-card">' +
                '  <div class="admin-clients-entry-head">' +
                '    <strong>' + escapeHtml(title) + '</strong>' +
                '    <span class="admin-clients-entry-time">' + escapeHtml(appointmentAt) + '</span>' +
                '  </div>' +
                '  <p class="admin-clients-entry-copy">' + escapeHtml(description) + '</p>' +
                (link ? '  <div class="admin-clients-entry-actions">' + link + '</div>' : '') +
                '</article>';
        }).join('') + '</div>';
    }

    function renderTicketsSection() {
        if (state.loadingTickets) {
            return '<div class="admin-clients-empty">Lade Tickets...</div>';
        }

        if (!Array.isArray(state.tickets) || state.tickets.length === 0) {
            return '<div class="admin-clients-empty">Keine Tickets vorhanden.</div>';
        }

        return '' +
            '<div class="admin-clients-table-wrap">' +
            '  <table class="admin-clients-table">' +
            '    <thead><tr><th>ID</th><th>Typ</th><th>Kategorie</th><th>Priorität</th><th>Status</th><th>Betreff</th><th>Erstellt</th><th>Bearbeiten</th></tr></thead>' +
            '    <tbody>' + state.tickets.map(function (item) {
                var id = parsePositiveInt(item && item.id, 0);
                var type = String(item && item.ticket_type ? item.ticket_type : '-');
                var category = String(item && item.category ? item.category : '-');
                var priority = String(item && item.priority ? item.priority : '-');
                var status = String(item && item.status ? item.status : '-');
                var subject = String(item && item.subject ? item.subject : '-');
                var message = String(item && item.message ? item.message : '');
                var rowClass = state.focusedTicketId && id === state.focusedTicketId ? ' class="admin-clients-row--highlight"' : '';
                var messageMeta = message !== ''
                    ? ('<div class="admin-clients-table-meta">' + escapeHtml(message) + '</div>')
                    : '';

                return '' +
                    '<tr' + rowClass + '>' +
                    '  <td>#' + escapeHtml(String(id > 0 ? id : '-')) + '</td>' +
                    '  <td>' + escapeHtml(type) + '</td>' +
                    '  <td>' + escapeHtml(category) + '</td>' +
                    '  <td>' + escapeHtml(priority) + '</td>' +
                    '  <td>' + escapeHtml(status) + '</td>' +
                    '  <td>' + escapeHtml(subject) + messageMeta + '</td>' +
                    '  <td>' + escapeHtml(formatDateTime(item && item.created_at ? item.created_at : '')) + '</td>' +
                    '  <td>' + (canManage && id > 0 ? '<button type="button" class="admin-clients-page-btn" data-edit-ticket="' + escapeHtml(String(id)) + '">Bearbeiten</button>' : '<span class="admin-clients-muted">-</span>') + '</td>' +
                    '</tr>';
            }).join('') + '</tbody>' +
            '  </table>' +
            '</div>';
    }

    function renderInvoicesSection() {
        if (state.loadingInvoices) {
            return '<div class="admin-clients-empty">Lade Rechnungen...</div>';
        }

        var rows = state.invoiceBookings;
        var createButton = canManage
            ? '<div class="admin-clients-actions" style="margin-bottom:0.75rem;"><button type="button" class="admin-clients-page-btn" data-create-invoice>Rechnung erstellen</button></div>'
            : '';

        if (rows.length === 0) {
            return createButton + '<div class="admin-clients-empty">Keine Rechnungen vorhanden.</div>';
        }

        return createButton +
            '<div class="admin-clients-table-wrap">' +
            '  <table class="admin-clients-table">' +
            '    <thead><tr><th>Rechnung</th><th>Termin</th><th>Status</th><th>Betrag</th><th>Fällig</th><th>PDF</th></tr></thead>' +
            '    <tbody>' + rows.map(function (item) {
                var invoice = item.invoice || {};
                var pdfViewUrl = invoice.pdf_url || '';
                var pdfDownloadUrl = invoice.pdf_download_url || invoice.pdf_url || '';
                var pdfHtml = pdfViewUrl
                    ? '<button type="button" class="admin-clients-page-btn" data-open-invoice-pdf="1" data-pdf-url="' + escapeHtml(String(pdfViewUrl)) + '" data-pdf-download-url="' + escapeHtml(String(pdfDownloadUrl)) + '" data-invoice-label="' + escapeHtml(String(invoice.invoice_number || invoice.id || '-')) + '">PDF ansehen</button>'
                    : '<span class="admin-clients-muted">Nicht verfuegbar</span>';
                return '' +
                    '<tr>' +
                    '  <td>#' + escapeHtml(String(invoice.invoice_number || invoice.id || '-')) + '<div class="admin-clients-table-meta">' + escapeHtml(String(item.project_name || '-')) + '</div></td>' +
                    '  <td>' + escapeHtml(formatDateTime(item.booking_scheduled_at)) + '</td>' +
                    '  <td>' + escapeHtml(String(invoice.status || '-')) + '</td>' +
                    '  <td>' + escapeHtml(formatCurrency(invoice.total_amount, invoice.currency_code || 'EUR')) + '</td>' +
                    '  <td>' + escapeHtml(formatDate(invoice.due_date)) + '</td>' +
                    '  <td>' + pdfHtml + '</td>' +
                    '</tr>';
            }).join('') + '</tbody>' +
            '  </table>' +
            '</div>';
    }

    function renderContractsSection() {
        if (state.loadingContracts) {
            return '<div class="admin-clients-empty">Lade Verträge...</div>';
        }

        var actions = canManage
            ? '<div class="admin-clients-actions" style="margin-bottom:0.75rem; display:flex; gap:0.5rem; flex-wrap:wrap;">' +
                '<button type="button" class="admin-clients-page-btn" data-create-contract>Vertrag erstellen</button>' +
                '<button type="button" class="admin-clients-page-btn" data-upload-contract>Vertrag hochladen</button>' +
              '</div>'
            : '';

        if (state.contracts.length === 0) {
            return actions + '<div class="admin-clients-empty">Keine Verträge vorhanden.</div>';
        }

        return actions + '<div class="admin-clients-stack">' + state.contracts.map(function (item) {
            var contractId = parsePositiveInt(item && item.id, 0);
            var contractType = String(item && item.contract_type ? item.contract_type : 'legacy');
            var title = String(item && item.title ? item.title : ('Vertrag #' + contractId));
            var projectName = String(item && item.project_name ? item.project_name : '-');
            var isActive = !(item && Object.prototype.hasOwnProperty.call(item, 'is_active')) || !!item.is_active;
            var fileName = String(item && item.file_name ? item.file_name : '');
            var downloadUrl = trim(String(item && item.download_url ? item.download_url : ''));
            if (downloadUrl === '' && state.selectedClientId && contractId > 0 && cfg.api && cfg.api.contract_download) {
                downloadUrl = apiUrl(cfg.api.contract_download, {
                    id: state.selectedClientId,
                    contract_id: contractId,
                });
            }
            var previewUrl = trim(String(item && item.preview_url ? item.preview_url : ''));
            if (previewUrl === '' && downloadUrl !== '') {
                previewUrl = withInlineDisposition(downloadUrl);
            }
            var dateRange = formatDate(item && item.start_date ? item.start_date : '') + ' bis ' + formatDate(item && item.end_date ? item.end_date : '');
            var metaBadges = '' +
                metaPill('Projekt', projectName) +
                metaPill('Laufzeit', dateRange) +
                metaPill('Typ', contractType === 'upload' ? 'Upload' : (contractType === 'template' ? 'Vorlage' : 'Baukasten')) +
                metaPill('Status', isActive ? 'Aktiv' : 'Inaktiv');

            var actionButtons = '';
            if (contractType !== 'upload') {
                actionButtons += '<button type="button" class="admin-clients-page-btn" data-view-contract="' + contractId + '">Text ansehen</button>';
            }
            if (previewUrl !== '') {
                actionButtons += '<button type="button" class="admin-clients-page-btn" data-preview-contract-pdf="' + contractId + '" data-preview-url="' + escapeHtml(previewUrl) + '" data-pdf-download-url="' + escapeHtml(downloadUrl || previewUrl) + '" data-contract-label="' + escapeHtml(title) + '">PDF ansehen</button>';
            }
            if (downloadUrl !== '') {
                actionButtons += '<button type="button" class="admin-clients-page-btn" data-download-contract="' + contractId + '" data-download-url="' + escapeHtml(downloadUrl) + '">Download</button>';
            }
            if (canManage) {
                actionButtons += '<button type="button" class="admin-clients-page-btn" data-toggle-contract="' + contractId + '" data-next-active="' + (isActive ? '0' : '1') + '">' + (isActive ? 'Deaktivieren' : 'Aktivieren') + '</button>';
            }

            return '' +
                '<article class="admin-clients-entry-card">' +
                '  <div class="admin-clients-entry-head">' +
                '    <strong>' + escapeHtml(title) + '</strong>' +
                '    <span class="admin-clients-entry-time">' + escapeHtml(formatDateTime(item && item.created_at ? item.created_at : '')) + '</span>' +
                '  </div>' +
                '  <div class="admin-clients-meta-grid">' + metaBadges + '</div>' +
                (fileName !== '' ? ('<p class="admin-clients-entry-copy">Datei: ' + escapeHtml(fileName) + '</p>') : '') +
                (item && item.text_preview ? '<p class="admin-clients-entry-copy">' + escapeHtml(String(item.text_preview)) + '</p>' : '') +
                (actionButtons !== '' ? '<div class="admin-clients-inline-actions" style="margin-top:0.5rem;">' + actionButtons + '</div>' : '') +
                '</article>';
        }).join('') + '</div>';
    }

    function renderTemplateForm(template) {
        if (!template) {
            return '<div class="admin-clients-empty">Kein Template ausgewaehlt.</div>';
        }

        var schema = Array.isArray(template.schemaJson) ? template.schemaJson : [];
        if (schema.length === 0) {
            return '<div class="admin-clients-empty">Das ausgewaehlte Template enthaelt keine Felder.</div>';
        }

        var letterhead = null;
        var bodyParts = [];
        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;
            var type = String(item.type || '').toLowerCase();
            if (type === 'letterhead') {
                letterhead = item;
                continue;
            }
            if (type === 'section' || type === 'group') {
                bodyParts.push(renderTemplateSection(item));
                continue;
            }
            if (String(item.field_key || '').trim() !== '' && type !== '') {
                bodyParts.push('<div class="admin-clients-template-fields">' + renderTemplateField(item) + '</div>');
            }
        }

        if (bodyParts.length === 0) {
            return '<div class="admin-clients-empty">Das ausgewaehlte Template enthaelt keine ausfuellbaren Felder.</div>';
        }

        var header = '';
        if (letterhead) {
            var contextLine = resolveTemplateContextLine(state.selectedClient, null);
            header = '' +
                '<header class="admin-clients-template-letterhead">' +
                (letterhead.practice_name ? '<div class="admin-clients-template-practice">' + escapeHtml(String(letterhead.practice_name)) + '</div>' : '') +
                (letterhead.form_title ? '<h4 class="admin-clients-template-title">' + escapeHtml(String(letterhead.form_title)) + '</h4>' : '') +
                (letterhead.subtitle ? '<p class="admin-clients-template-subtitle">' + escapeHtml(String(letterhead.subtitle)) + '</p>' : '') +
                (contextLine ? '<p class="admin-clients-template-context">' + escapeHtml(contextLine) + '</p>' : '') +
                '</header>';
        }

        return '' +
            '<div class="admin-clients-template-shell" data-template-form>' +
            header +
            bodyParts.join('') +
            '</div>';
    }

    function renderTemplateSection(section) {
        if (!schemaItemIsVisible(section, state.formDraft)) return '';
        var sectionKey = trim(String(section.field_key || ''));
        var optional = !!section.optional && sectionKey !== '';
        if (optional && !Object.prototype.hasOwnProperty.call(state.formDraft, sectionKey)) {
            state.formDraft[sectionKey] = !!section.enabled_by_default;
        }
        var enabled = !optional || !!state.formDraft[sectionKey];
        var items = Array.isArray(section.items) ? section.items : [];
        var pageBreaks = items.filter(function (item) {
            return String(item && item.type || '').toLowerCase() === 'page_break';
        });
        var contentItems = items.filter(function (item) {
            return String(item && item.type || '').toLowerCase() !== 'page_break';
        });
        var contentSection = { items: contentItems };
        var hasInline = sectionContainsInlineFlow(contentSection);
        var fieldsHtml = enabled ? contentItems.map(function (item) {
            return renderTemplateSchemaItem(item, hasInline && String(item.type || '').toLowerCase() === 'static_text');
        }).join('') : '';

        return '' +
            '<section class="admin-clients-template-section">' +
            (section.label ? '<h4 class="admin-clients-template-section-title">' + escapeHtml(String(section.label)) + '</h4>' : '') +
            (section.description ? '<p class="admin-clients-template-section-desc">' + escapeHtml(String(section.description)) + '</p>' : '') +
            (optional ? '<label class="admin-clients-choice-row"><input type="checkbox" data-form-field="' + escapeHtml(sectionKey) + '" data-field-type="boolean" ' + (enabled ? 'checked' : '') + ' /><span>' + escapeHtml(String(section.label || 'Sektion')) + ' hinzufügen</span></label>' : '') +
            '<div class="admin-clients-template-fields" data-template-flow="' + (hasInline ? 'inline' : 'block') + '"' + (enabled ? '' : ' hidden') + '>' + fieldsHtml + '</div>' +
            '</section>' +
            (enabled ? pageBreaks.map(function (item) { return renderTemplateSchemaItem(item, false); }).join('') : '');
    }

    function renderTemplateSchemaItem(field, forceInline) {
        if (!field || typeof field !== 'object' || !schemaItemIsVisible(field, state.formDraft)) return '';
        var type = String(field.type || '').toLowerCase();
        if (type === 'section' || type === 'group') return renderTemplateSection(field);
        if (type === 'repeater') return renderTemplateRepeater(field);
        if (type === 'payment_data') return renderPaymentDataBlock();
        if (type === 'static_text') {
            var staticKey = trim(String(field.field_key || ''));
            var staticActivationKey = staticKey + '__enabled';
            if (field.optional && !Object.prototype.hasOwnProperty.call(state.formDraft, staticActivationKey)) state.formDraft[staticActivationKey] = !!field.enabled_by_default;
            var staticEnabled = !field.optional || !!state.formDraft[staticActivationKey];
            var staticToggleLabel = trim(String(field.toggle_label || field.content || field.label || 'Inhalt'));
            var staticToggle = field.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(staticToggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-form-field="' + escapeHtml(staticActivationKey) + '" data-form-path="' + escapeHtml(JSON.stringify([staticActivationKey])) + '" data-field-type="boolean" ' + (staticEnabled ? 'checked' : '') + ' /><span>' + escapeHtml(staticToggleLabel) + '</span></label></div>' : '';
            var staticInline = !!forceInline || String(field.flow || 'block') === 'inline';
            var staticWidth = Math.max(5, Math.min(100, parseInt(String(field.inline_width || 25), 10) || 25));
            var alignment = ['left', 'center', 'right'].indexOf(String(field.alignment || 'left')) >= 0 ? String(field.alignment || 'left') : 'left';
            var staticStyle = 'text-align:' + alignment + ';' + (staticInline ? (forceInline ? 'display:inline;margin:0;' : 'display:inline-block;width:' + staticWidth + '%;') + 'vertical-align:baseline;' : '');
            var tag = staticInline ? 'span' : 'div';
            return staticToggle + (staticEnabled ? '<' + tag + ' class="admin-clients-template-field admin-clients-field--full" style="' + staticStyle + '"><span class="admin-clients-template-section-desc" style="margin:0;">' +
                escapeHtml(interpolateContractTemplateText(String(field.content || field.label || ''), state.formDraft)).replace(/\n/g, staticInline ? ' ' : '<br>') +
                '</span></' + tag + '>' : '');
        }
        return renderTemplateField(field, forceInline);
    }

    function renderPaymentDataBlock() {
        var settings = cfg.payment_settings && typeof cfg.payment_settings === 'object' ? cfg.payment_settings : {};
        var accountName = trim(String(settings.bank_data_name || ''));
        var iban = trim(String(settings.bank_data_iban || ''));
        var bic = trim(String(settings.bank_data_bic || ''));
        if (accountName === '' && iban === '' && bic === '') return '';
        return '<section class="admin-clients-template-payment-data">' +
            '<strong>Zahlungsdaten:</strong>' +
            (accountName !== '' ? '<div>' + escapeHtml(accountName) + '</div>' : '') +
            (iban !== '' ? '<div>IBAN: ' + escapeHtml(iban) + '</div>' : '') +
            (bic !== '' ? '<div>BIC: ' + escapeHtml(bic) + '</div>' : '') +
            '</section>';
    }

    function setObjectPath(target, path, value) {
        if (!target || typeof target !== 'object' || !Array.isArray(path) || path.length === 0) return;
        var current = target;
        for (var i = 0; i < path.length - 1; i += 1) {
            var part = path[i];
            var next = path[i + 1];
            if (!current[part] || typeof current[part] !== 'object') current[part] = typeof next === 'number' ? [] : {};
            current = current[part];
        }
        current[path[path.length - 1]] = value;
    }

    function sectionContainsInlineFlow(section) {
        return Array.isArray(section.items) && section.items.some(function (item) {
            if (!item || typeof item !== 'object') return false;
            if (String(item.flow || 'block') === 'inline') return true;
            return (item.type === 'section' || item.type === 'group') && sectionContainsInlineFlow(item);
        });
    }

    function renderTemplateRepeater(field) {
        var fieldKey = trim(String(field.field_key || ''));
        if (fieldKey === '') return '';
        var activationKey = fieldKey + '__enabled';
        if (field.optional && !Object.prototype.hasOwnProperty.call(state.formDraft, activationKey)) state.formDraft[activationKey] = !!field.enabled_by_default;
        var enabled = !field.optional || !!state.formDraft[activationKey];
        var rows = Array.isArray(state.formDraft[fieldKey]) ? state.formDraft[fieldKey] : cloneTemplateDefaultItems(field.default_items);
        var minItems = Math.max(0, parseInt(String(field.min_items || 0), 10) || 0);
        while (rows.length < minItems) rows.push({});
        state.formDraft[fieldKey] = rows;
        var itemLabel = trim(String(field.item_label || 'Eintrag')) || 'Eintrag';
        var bulletList = String(field.list_style || 'cards') === 'bullets';
        var hideItemLabels = !!field.hide_item_labels;
        var body = rows.map(function (row, index) {
            var fields = (Array.isArray(field.items) ? field.items : []).map(function (child) {
                var childDefinition = Object.assign({}, child);
                if (!Object.prototype.hasOwnProperty.call(childDefinition, 'bold')) childDefinition.bold = field.bold !== false;
                if (!Object.prototype.hasOwnProperty.call(childDefinition, 'underline')) childDefinition.underline = !!field.underline;
                return renderTemplateField(childDefinition, false, row, [fieldKey, index]);
            }).join('');
            var dragHandle = '<button type="button" class="admin-clients-repeater-drag-handle" draggable="true" data-template-repeater-drag="' + escapeHtml(fieldKey) + '" data-template-row-index="' + index + '" aria-label="Eintrag verschieben" title="Eintrag verschieben">&#8942;&#8942;</button>';
            var remove = '<button type="button" class="admin-clients-page-btn" data-template-repeater-remove="' + escapeHtml(fieldKey) + '" data-template-row-index="' + index + '">Entfernen</button>';
            var rowAttributes = ' data-template-repeater-row="' + escapeHtml(fieldKey) + '" data-template-row-index="' + index + '"';
            if (bulletList) return '<li' + rowAttributes + ' style="color:inherit;">' + dragHandle + (!hideItemLabels ? '<strong>' + escapeHtml(itemLabel + ' ' + (index + 1)) + ': </strong>' : '') + fields + ' ' + remove + '</li>';
            return '<div class="admin-clients-template-section"' + rowAttributes + '>' + '<div class="admin-clients-inline-actions">' + dragHandle + (!hideItemLabels ? '<strong>' + escapeHtml(itemLabel + ' ' + (index + 1)) + '</strong>' : '') + remove + '</div>' + fields + '</div>';
        }).join('');
        var toggleLabel = trim(String(field.toggle_label || field.label || 'Liste'));
        var activation = field.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(toggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-form-field="' + escapeHtml(activationKey) + '" data-form-path="' + escapeHtml(JSON.stringify([activationKey])) + '" data-field-type="boolean" ' + (enabled ? 'checked' : '') + ' /><span>' + escapeHtml(toggleLabel) + '</span></label></div>' : '';
        return activation + '<section class="admin-clients-template-section admin-clients-template-repeater' + (bulletList ? ' is-bullets' : '') + '"' + (enabled ? '' : ' hidden') + '>' +
            '<div class="admin-clients-inline-actions"><strong>' + escapeHtml(String(field.label || 'Liste')) + '</strong><button type="button" class="admin-clients-page-btn" data-template-repeater-add="' + escapeHtml(fieldKey) + '">Hinzufügen</button></div>' +
            (bulletList ? '<ul style="margin:0;padding-left:1.4rem;">' + body + '</ul>' : body) + '</section>';
    }

    function renderTemplateField(field, forceInline, nestedSource, nestedPath) {
        var valueSource = nestedSource && typeof nestedSource === 'object' ? nestedSource : state.formDraft;
        if (!schemaItemIsVisible(field, valueSource)) return '';
        var fieldKey = String(field.field_key || '').trim();
        var fieldType = String(field.type || 'text').toLowerCase();
        if (fieldType === 'page_break') return '<div class="admin-clients-template-page-break" data-template-page-break style="border-top:2px dashed var(--border);border-bottom:2px dashed var(--border);padding:0.75rem;text-align:center;"><strong>Seitenumbruch</strong></div>';
        if (fieldKey === '') return '';

        var required = !!field.required;
        var label = escapeHtml(String(field.label || fieldKey));
        var help = trim(field.help_text || '');
        var widthClass = field.width === 'half' ? ' admin-clients-template-field--half' : '';
        if (!Object.prototype.hasOwnProperty.call(valueSource, fieldKey) && inArray(fieldType, ['text', 'textarea', 'number'])) {
            valueSource[fieldKey] = fieldType === 'number'
                ? (field.default_value === '' || field.default_value === undefined || field.default_value === null ? '' : String(field.default_value))
                : String(field.default_value || '');
        }
        var value = valueSource[fieldKey];
        var fullPath = Array.isArray(nestedPath) ? nestedPath.concat([fieldKey]) : [fieldKey];
        var activationKey = fieldKey + '__enabled';
        var activationPath = Array.isArray(nestedPath) ? nestedPath.concat([activationKey]) : [activationKey];
        if (field.optional && !Object.prototype.hasOwnProperty.call(valueSource, activationKey)) {
            setObjectPath(valueSource, [activationKey], !!field.enabled_by_default);
        }
        var fieldEnabled = !field.optional || !!valueSource[activationKey];
        var dataKey = fullPath.join('.');
        var pathAttribute = ' data-form-path="' + escapeHtml(JSON.stringify(fullPath)) + '"';
        var touched = !!state.formTouched[dataKey];
        var error = touched && state.formErrors[dataKey] ? String(state.formErrors[dataKey]) : '';
        var invalidClass = error ? ' is-invalid' : '';

        var control = '';
        if (fieldType === 'textarea') {
            control = '<textarea class="admin-clients-textarea' + invalidClass + '" id="field_' + escapeHtml(dataKey) + '" data-form-field="' + escapeHtml(fieldKey) + '"' + pathAttribute + ' data-field-type="textarea" placeholder="' + escapeHtml(String(field.placeholder || '')) + '">' + escapeHtml(String(value || '')) + '</textarea>';
        } else if (fieldType === 'number') {
            control = '<input class="admin-clients-input' + invalidClass + '" id="field_' + escapeHtml(dataKey) + '" data-form-field="' + escapeHtml(fieldKey) + '"' + pathAttribute + ' data-field-type="number" type="text" inputmode="decimal" placeholder="' + escapeHtml(String(field.placeholder || '')) + '" value="' + escapeHtml(value !== undefined && value !== null ? String(value).replace('.', ',') : '') + '" />';
        } else if (fieldType === 'date') {
            control = '<input class="admin-clients-input' + invalidClass + '" id="field_' + escapeHtml(dataKey) + '" data-form-field="' + escapeHtml(fieldKey) + '"' + pathAttribute + ' data-field-type="date" type="date" value="' + escapeHtml(toDateInputValue(value)) + '" />';
        } else if (fieldType === 'radio') {
            control = renderOptionGroup(field, fieldKey, 'radio', value, invalidClass, fullPath);
        } else if (fieldType === 'checkbox_single') {
            control = renderOptionGroup(field, fieldKey, 'checkbox_single', value, invalidClass, fullPath);
        } else if (fieldType === 'checkbox_multiple') {
            control = renderOptionGroup(field, fieldKey, 'checkbox_multiple', value, invalidClass, fullPath);
        } else {
            control = '<input class="admin-clients-input' + invalidClass + '" id="field_' + escapeHtml(dataKey) + '" data-form-field="' + escapeHtml(fieldKey) + '"' + pathAttribute + ' data-field-type="text" type="text" placeholder="' + escapeHtml(String(field.placeholder || '')) + '" value="' + escapeHtml(value !== undefined && value !== null ? String(value) : '') + '" />';
        }

        var inline = !!forceInline || String(field.flow || 'block') === 'inline';
        var alignment = ['left', 'center', 'right'].indexOf(String(field.alignment || 'left')) >= 0 ? String(field.alignment || 'left') : 'left';
        var fieldStyle = 'text-align:' + alignment + ';' + (['text', 'textarea', 'number', 'date'].indexOf(fieldType) >= 0 && field.bold !== false ? 'font-weight:700;' : '') + (['text', 'textarea', 'number', 'date'].indexOf(fieldType) >= 0 && field.underline ? 'text-decoration:underline;' : '') + (inline ? 'display:inline;margin:0;line-height:inherit;vertical-align:baseline;' : '');
        if (inline) control = control.replace('class="admin-clients-input', 'class="admin-clients-input admin-clients-input--template-inline');
        var toggleLabel = trim(String(field.toggle_label || field.label || fieldKey || 'Optionales Element'));
        var optionalToggle = field.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(toggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-form-field="' + escapeHtml(activationKey) + '" data-form-path="' + escapeHtml(JSON.stringify(activationPath)) + '" data-field-type="boolean" ' + (fieldEnabled ? 'checked' : '') + ' /><span>' + escapeHtml(toggleLabel) + '</span></label></div>' : '';
        return '' +
            '<div class="admin-clients-template-field' + widthClass + '" style="' + fieldStyle + '">' + optionalToggle +
            (!fieldEnabled ? '' : ((!field.hide_label && trim(String(field.label || '')) !== '' ? '  <label class="admin-clients-label" for="field_' + escapeHtml(dataKey) + '">' + label + (required ? ' *' : '') + '</label>' : '') +
            (inline ? control : '  <div class="admin-clients-template-control">' + control + '</div>') +
            (help ? '  <div class="admin-clients-help">' + escapeHtml(help) + '</div>' : '') +
            '  <div class="admin-clients-field-error" data-field-error="' + escapeHtml(dataKey) + '">' + (error ? escapeHtml(error) : '') + '</div>')) +
            '</div>';
    }

    function renderOptionGroup(field, fieldKey, type, value, invalidClass, fullPath) {
        var pathAttribute = Array.isArray(fullPath) ? ' data-form-path="' + escapeHtml(JSON.stringify(fullPath)) + '"' : '';
        var options = Array.isArray(field.options) ? field.options : [];
        if (options.length === 0) {
            options = type === 'checkbox_single' ? ['Ja, bestätigen'] : ['Option 1'];
        }

        var selectedArray = Array.isArray(value) ? value : [];
        var selectedSingle = value !== undefined && value !== null ? String(value) : '';

        return '<div class="admin-clients-choice-group' + invalidClass + '">' + options.map(function (opt, index) {
            var optionText = String(opt);
            var checked = false;
            var inputType = 'radio';
            var name = 'field_' + fieldKey;

            if (type === 'checkbox_multiple') {
                inputType = 'checkbox';
                checked = selectedArray.indexOf(optionText) !== -1;
            } else if (type === 'checkbox_single') {
                inputType = 'checkbox';
                checked = selectedSingle === optionText;
            } else {
                checked = selectedSingle === optionText;
            }

            return '' +
                '<label class="admin-clients-choice-row">' +
                '  <input type="' + inputType + '" name="' + escapeHtml(name) + '" value="' + escapeHtml(optionText) + '" data-form-field="' + escapeHtml(fieldKey) + '"' + pathAttribute + ' data-field-type="' + escapeHtml(type) + '" ' + (checked ? 'checked' : '') + ' />' +
                '  <span>' + escapeHtml(optionText) + '</span>' +
                '</label>';
        }).join('') + '</div>';
    }

    function tabButton(tabKey, label) {
        var active = state.detailTab === tabKey;
        return '<button type="button" class="admin-clients-tab' + (active ? ' is-active' : '') + '" data-detail-tab="' + tabKey + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' + escapeHtml(label) + '</button>';
    }

    function infoTabButton(tabKey, label) {
        var active = state.infoSubtab === tabKey;
        return '<button type="button" class="admin-clients-subtab' + (active ? ' is-active' : '') + '" data-info-tab="' + tabKey + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' + escapeHtml(label) + '</button>';
    }

    function overviewMetric(label, value, hint) {
        return '' +
            '<article class="admin-clients-metric-card">' +
            '  <span class="admin-clients-metric-label">' + escapeHtml(label) + '</span>' +
            '  <strong class="admin-clients-metric-value">' + escapeHtml(value) + '</strong>' +
            '  <p class="admin-clients-metric-hint">' + escapeHtml(hint) + '</p>' +
            '</article>';
    }

    function metaPill(label, value) {
        return '' +
            '<div class="admin-clients-meta-pill">' +
            '  <span class="admin-clients-meta-pill-label">' + escapeHtml(label) + '</span>' +
            '  <span class="admin-clients-meta-pill-value">' + escapeHtml(value) + '</span>' +
            '</div>';
    }

    function bindEvents() {
        if (viewMode === 'list') {
            var searchForm = root.querySelector('[data-search-form]');
            if (searchForm) {
                searchForm.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var fd = new FormData(searchForm);
                    state.search = trim(fd.get('q'));
                    state.page = 1;
                    fetchList();
                });
            }

            root.querySelectorAll('[data-sort]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var nextSort = String(btn.getAttribute('data-sort') || 'last_name');
                    if (state.sort === nextSort) state.direction = state.direction === 'asc' ? 'desc' : 'asc';
                    else {
                        state.sort = nextSort;
                        state.direction = 'asc';
                    }
                    state.page = 1;
                    fetchList();
                });
            });

            root.querySelectorAll('.admin-clients-row[data-row-id]').forEach(function (row) {
                row.addEventListener('click', function () {
                    var id = parsePositiveInt(row.getAttribute('data-row-id'), 0);
                    if (id <= 0) return;
                    window.location.href = '/clients/' + id;
                });
            });

            var prev = root.querySelector('[data-page-prev]');
            var next = root.querySelector('[data-page-next]');
            if (prev) prev.addEventListener('click', function () { if (state.page > 1) { state.page -= 1; fetchList(); } });
            if (next) next.addEventListener('click', function () { if (state.page < state.totalPages) { state.page += 1; fetchList(); } });

            var createClientBtn = root.querySelector('[data-create-client]');
            if (createClientBtn) createClientBtn.addEventListener('click', openCreateClientModal);
            return;
        }

        if (viewMode === 'tickets') {
            var ticketSearchForm = root.querySelector('[data-search-form]');
            if (ticketSearchForm) {
                ticketSearchForm.addEventListener('submit', function (e) {
                    e.preventDefault();
                    var ticketFd = new FormData(ticketSearchForm);
                    state.search = trim(ticketFd.get('q'));
                    state.page = 1;
                    fetchTicketsIndex();
                });
            }

            root.querySelectorAll('[data-sort]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var nextSort = String(btn.getAttribute('data-sort') || 'created_at');
                    if (state.sort === nextSort) state.direction = state.direction === 'asc' ? 'desc' : 'asc';
                    else {
                        state.sort = nextSort;
                        state.direction = 'asc';
                    }
                    state.page = 1;
                    fetchTicketsIndex();
                });
            });

            var ticketPrev = root.querySelector('[data-page-prev]');
            var ticketNext = root.querySelector('[data-page-next]');
            if (ticketPrev) ticketPrev.addEventListener('click', function () { if (state.page > 1) { state.page -= 1; fetchTicketsIndex(); } });
            if (ticketNext) ticketNext.addEventListener('click', function () { if (state.page < state.totalPages) { state.page += 1; fetchTicketsIndex(); } });

            root.querySelectorAll('[data-edit-ticket]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    var ticketId = parsePositiveInt(btn.getAttribute('data-edit-ticket'), 0);
                    if (ticketId <= 0) return;
                    openTicketEditModal(ticketId);
                });
            });
            return;
        }

        root.querySelectorAll('[data-detail-tab]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var tab = String(btn.getAttribute('data-detail-tab') || 'info');
                if (!inArray(tab, allowedDetailTabs())) return;
                state.detailTab = tab;
                writeRecordUrl(false);
                render();
            });
        });

        root.querySelectorAll('[data-info-tab]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var tab = String(btn.getAttribute('data-info-tab') || 'overview');
                if (!inArray(tab, ['overview', 'projects', 'appointments', 'tickets', 'invoices', 'packages', 'contracts'])) return;
                state.infoSubtab = tab;
                writeRecordUrl(false);
                render();
            });
        });

        var saveBtn = root.querySelector('[data-save-client]');
        if (saveBtn) saveBtn.addEventListener('click', saveClient);

        var createInvoiceBtn = root.querySelector('[data-create-invoice]');
        if (createInvoiceBtn) createInvoiceBtn.addEventListener('click', openCreateInvoiceModal);

        var createContractBtn = root.querySelector('[data-create-contract]');
        if (createContractBtn) createContractBtn.addEventListener('click', openCreateContractModal);

        var uploadContractBtn = root.querySelector('[data-upload-contract]');
        if (uploadContractBtn) uploadContractBtn.addEventListener('click', openUploadContractModal);

        root.querySelectorAll('[data-view-contract]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var contractId = parsePositiveInt(btn.getAttribute('data-view-contract'), 0);
                if (contractId <= 0) return;
                openContractTextModal(contractId);
            });
        });

        root.querySelectorAll('[data-download-contract]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var contractId = parsePositiveInt(btn.getAttribute('data-download-contract'), 0);
                var downloadUrl = trim(String(btn.getAttribute('data-download-url') || ''));
                if (contractId <= 0 || downloadUrl === '') return;
                downloadContractFile(contractId, downloadUrl);
            });
        });

        root.querySelectorAll('[data-preview-contract-pdf]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var previewUrl = trim(String(btn.getAttribute('data-preview-url') || ''));
                var downloadUrl = trim(String(btn.getAttribute('data-pdf-download-url') || previewUrl));
                var contractLabel = trim(String(btn.getAttribute('data-contract-label') || '-'));
                if (previewUrl === '') return;
                openContractPdfPreview(previewUrl, downloadUrl, contractLabel);
            });
        });

        root.querySelectorAll('[data-toggle-contract]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var contractId = parsePositiveInt(btn.getAttribute('data-toggle-contract'), 0);
                var nextActiveRaw = trim(String(btn.getAttribute('data-next-active') || ''));
                if (contractId <= 0) return;
                toggleContractActive(contractId, nextActiveRaw === '1');
            });
        });

        var createRecordBtn = root.querySelector('[data-create-record]');
        if (createRecordBtn) createRecordBtn.addEventListener('click', createFormRecord);

        var exportBtn = root.querySelector('[data-create-export]');
        if (exportBtn) exportBtn.addEventListener('click', createExport);

        var exportStatusBtn = root.querySelector('[data-load-export-status]');
        if (exportStatusBtn) exportStatusBtn.addEventListener('click', loadExportStatus);

        var templateSelect = root.querySelector('#recordTemplateId');
        if (templateSelect) {
            templateSelect.addEventListener('change', function () {
                state.selectedTemplateId = parsePositiveInt(templateSelect.value, 0) || null;
                resetRenderedFormState();
                render();
            });
        }

        root.querySelectorAll('[data-form-field]').forEach(function (el) {
            var eventName = (el.type === 'checkbox' || el.type === 'radio' || el.tagName === 'SELECT') ? 'change' : 'input';
            el.addEventListener(eventName, function () { handleTemplateFieldInput(el, false); });
            el.addEventListener('blur', function () { handleTemplateFieldInput(el, true); });
        });
        root.querySelectorAll('[data-template-repeater-add]').forEach(function (button) {
            button.addEventListener('click', function () {
                var key = String(button.getAttribute('data-template-repeater-add') || '');
                var rows = Array.isArray(state.formDraft[key]) ? state.formDraft[key] : [];
                rows.push({});
                state.formDraft[key] = rows;
                render();
            });
        });
        root.querySelectorAll('[data-template-repeater-remove]').forEach(function (button) {
            button.addEventListener('click', function () {
                var key = String(button.getAttribute('data-template-repeater-remove') || '');
                var index = parseInt(String(button.getAttribute('data-template-row-index') || ''), 10);
                var rows = Array.isArray(state.formDraft[key]) ? state.formDraft[key] : [];
                if (Number.isInteger(index) && rows[index]) rows.splice(index, 1);
                state.formDraft[key] = rows;
                render();
            });
        });
        bindTemplateRepeaterDragAndDrop();

        root.querySelectorAll('[data-open-record]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = parsePositiveInt(btn.getAttribute('data-open-record'), 0);
                if (id <= 0) return;
                openSessionRecordModal(id);
            });
        });

        root.querySelectorAll('[data-open-attachments]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = parsePositiveInt(btn.getAttribute('data-open-attachments'), 0);
                if (id <= 0) return;
                openAttachmentsModal(id);
            });
        });

        root.querySelectorAll('[data-open-invoice-pdf]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var viewUrl = String(btn.getAttribute('data-pdf-url') || '');
                var downloadUrl = String(btn.getAttribute('data-pdf-download-url') || viewUrl);
                var invoiceLabel = String(btn.getAttribute('data-invoice-label') || '-');
                if (trim(viewUrl) === '') {
                    notify('error', 'PDF ist nicht verfuegbar.');
                    return;
                }
                openInvoicePdfModal(viewUrl, downloadUrl, invoiceLabel);
            });
        });

        root.querySelectorAll('[data-edit-ticket]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var ticketId = parsePositiveInt(btn.getAttribute('data-edit-ticket'), 0);
                if (ticketId <= 0) return;
                openTicketEditModal(ticketId);
            });
        });
    }

    function bindTemplateRepeaterDragAndDrop() {
        root.querySelectorAll('[data-template-repeater-drag]').forEach(function (handle) {
            handle.addEventListener('dragstart', function (event) {
                if (!event.dataTransfer) return;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', JSON.stringify({
                    key: String(handle.getAttribute('data-template-repeater-drag') || ''),
                    index: parseInt(String(handle.getAttribute('data-template-row-index') || ''), 10),
                }));
                var row = handle.closest('[data-template-repeater-row]');
                if (row) row.classList.add('is-dragging');
            });
            handle.addEventListener('dragend', function () {
                var row = handle.closest('[data-template-repeater-row]');
                if (row) row.classList.remove('is-dragging');
            });
        });
        root.querySelectorAll('[data-template-repeater-row]').forEach(function (row) {
            row.addEventListener('dragover', function (event) {
                event.preventDefault();
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            });
            row.addEventListener('drop', function (event) {
                event.preventDefault();
                if (!event.dataTransfer) return;
                var source = null;
                try {
                    source = JSON.parse(event.dataTransfer.getData('text/plain') || '{}');
                } catch (_error) {
                    return;
                }
                var key = String(row.getAttribute('data-template-repeater-row') || '');
                if (!source || source.key !== key) return;
                var rows = Array.isArray(state.formDraft[key]) ? state.formDraft[key] : [];
                moveArrayItem(rows, Number(source.index), parseInt(String(row.getAttribute('data-template-row-index') || ''), 10));
                state.formDraft[key] = rows;
                render();
            });
        });
    }

    function openInvoicePdfModal(viewUrl, downloadUrl, invoiceLabel) {
        var safeViewUrl = trim(String(viewUrl || ''));
        var safeDownloadUrl = trim(String(downloadUrl || ''));
        var label = trim(String(invoiceLabel || '-'));

        if (safeViewUrl === '') {
            notify('error', 'PDF ist nicht verfuegbar.');
            return;
        }

        var body = '' +
            '<section class="admin-clients-attachments" data-invoice-preview>' +
            '  <div class="admin-clients-help">Rechnung #' + escapeHtml(label) + '</div>' +
            '  <div style="height:min(80vh,900px); border:1px solid #ddd; border-radius:8px; overflow:hidden; background:#fff;">' +
            '    <iframe src="' + escapeHtml(safeViewUrl) + '" title="Rechnungs-PDF" style="width:100%; height:100%; border:0; background:#fff;"></iframe>' +
            '  </div>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Rechnung ansehen', body, {
            type: 'form',
            modalClass: 'admin-modal--preview',
            buttons: [
                {
                    label: 'Download',
                    variant: 'secondary',
                    onClick: function () {
                        if (safeDownloadUrl !== '') {
                            downloadInvoicePdf(safeDownloadUrl, 'rechnung-' + label + '.pdf')
                                .then(function () {
                                    goToClientInvoicesSection();
                                })
                                .catch(function (err) {
                                    notify('error', err && err.message ? err.message : 'PDF konnte nicht heruntergeladen werden.');
                                });
                        }
                    }
                },
                {
                    label: 'Schliessen',
                    variant: 'primary',
                    onClick: function () {
                        window.adminCloseModal && window.adminCloseModal();
                    }
                },
            ],
        });
    }

    function downloadInvoicePdf(downloadUrl, fallbackFileName) {
        var url = trim(String(downloadUrl || ''));
        if (url === '') {
            return Promise.reject(new Error('Download-URL fehlt.'));
        }

        return fetch(url, {
            method: 'GET',
            credentials: 'include',
            headers: { Accept: 'application/pdf' },
        })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error('Download fehlgeschlagen.');
                }

                var disposition = String(response.headers.get('Content-Disposition') || '');
                var fileName = extractDownloadFileName(disposition, fallbackFileName || 'rechnung.pdf');

                return response.blob().then(function (blob) {
                    var objectUrl = URL.createObjectURL(blob);
                    var anchor = document.createElement('a');
                    anchor.href = objectUrl;
                    anchor.download = fileName;
                    anchor.style.display = 'none';
                    document.body.appendChild(anchor);
                    anchor.click();
                    document.body.removeChild(anchor);
                    window.setTimeout(function () {
                        URL.revokeObjectURL(objectUrl);
                    }, 1000);
                });
            });
    }

    function openTicketEditModal(ticketId) {
        if (!canManage) {
            notify('error', 'Keine Berechtigung zum Bearbeiten von Tickets.');
            return;
        }

        var detailUrl = apiUrl(cfg.api && cfg.api.ticket_detail, { ticket_id: ticketId });
        if (detailUrl === '') {
            notify('error', 'Ticket-Endpoint ist nicht konfiguriert.');
            return;
        }

        fetch(detailUrl, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Ticket konnte nicht geladen werden.'));
                }

                var data = result.json && result.json.data ? result.json.data : {};
                var ticket = data.ticket && typeof data.ticket === 'object' ? data.ticket : null;
                if (!ticket) {
                    throw new Error('Ticketdaten sind nicht verfuegbar.');
                }

                var statusOptions = Array.isArray(data.status_options) ? data.status_options : ['new', 'open', 'in_progress', 'resolved', 'closed'];
                var priorityOptions = Array.isArray(data.priority_options) ? data.priority_options : ['low', 'medium', 'high', 'critical'];
                var selectedStatus = trim(String(ticket.status || 'new'));
                var selectedPriority = ticket.priority !== null && ticket.priority !== undefined ? trim(String(ticket.priority)) : '';
                var ticketMessage = trim(String(ticket.message || ''));
                var protocols = Array.isArray(data.protocols) ? data.protocols : [];

                var statusSelect = '<select id="ticketEditStatus" class="admin-clients-input">' +
                    statusOptions.map(function (optionValue) {
                        var value = String(optionValue || '');
                        return '<option value="' + escapeHtml(value) + '" ' + (value === selectedStatus ? 'selected' : '') + '>' + escapeHtml(value) + '</option>';
                    }).join('') +
                    '</select>';

                var prioritySelect = '<select id="ticketEditPriority" class="admin-clients-input">' +
                    '<option value="">-</option>' +
                    priorityOptions.map(function (optionValue) {
                        var value = String(optionValue || '');
                        return '<option value="' + escapeHtml(value) + '" ' + (value === selectedPriority ? 'selected' : '') + '>' + escapeHtml(value) + '</option>';
                    }).join('') +
                    '</select>';

                var body = '' +
                    '<section class="admin-clients-attachments">' +
                    '  <div class="admin-clients-meta-grid" style="margin-bottom:0.75rem;">' +
                    metaPill('Ticket-ID', '#' + String(ticket.id || '-')) +
                    metaPill('Klient', String(ticket.client_name || '-')) +
                    metaPill('Typ', String(ticket.ticket_type || '-')) +
                    metaPill('Kategorie', String(ticket.category || '-')) +
                    '  </div>' +
                    '  <div class="admin-clients-form-grid">' +
                    '    <div><label class="admin-clients-label" for="ticketEditStatus">Status</label>' + statusSelect + '</div>' +
                    '    <div><label class="admin-clients-label" for="ticketEditPriority">Prioritaet</label>' + prioritySelect + '</div>' +
                    '  </div>' +
                    '  <div style="margin-top:0.75rem;">' +
                    '    <label class="admin-clients-label" for="ticketCurrentMessage">Aktuelle Notiz</label>' +
                    '    <textarea id="ticketCurrentMessage" class="admin-clients-textarea" readonly>' + escapeHtml(ticketMessage !== '' ? ticketMessage : '-') + '</textarea>' +
                    '  </div>' +
                    '  <div style="margin-top:0.75rem;">' +
                    '    <label class="admin-clients-label" for="ticketProtocolNote">Protokoll-Eintrag</label>' +
                    '    <textarea id="ticketProtocolNote" class="admin-clients-textarea" placeholder="Optional: Kommentar zum Status/Prioritaetswechsel oder allgemeine Notiz"></textarea>' +
                    '  </div>' +
                    '  <div style="margin-top:0.9rem;">' +
                    '    <h4 class="admin-clients-card-title" style="margin-bottom:0.5rem;">Protokoll-Historie</h4>' +
                    renderTicketProtocolHistory(protocols) +
                    '  </div>' +
                    '</section>';

                window.adminOpenModal && window.adminOpenModal('Ticket bearbeiten #' + String(ticket.id || ticketId), body, {
                    type: 'form',
                    buttons: [
                        {
                            label: 'Schliessen',
                            variant: 'secondary',
                            onClick: function () {
                                window.adminCloseModal && window.adminCloseModal();
                            }
                        },
                        {
                            label: 'Speichern',
                            variant: 'primary',
                            onClick: function () {
                                submitTicketEdit(ticketId);
                            }
                        },
                    ],
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Ticket konnte nicht geladen werden.');
            });
    }

    function renderTicketProtocolHistory(protocols) {
        if (!Array.isArray(protocols) || protocols.length === 0) {
            return '<div class="admin-clients-empty">Noch keine Protokolleinträge vorhanden.</div>';
        }

        return '<div class="admin-clients-stack">' + protocols.map(function (entry) {
            var type = String(entry && entry.protocol_type ? entry.protocol_type : 'note');
            var text = String(entry && entry.message ? entry.message : '');
            var createdAt = formatDateTime(entry && entry.created_at ? entry.created_at : '');
            var actor = entry && entry.created_by_user_id ? ('User #' + String(entry.created_by_user_id)) : '-';

            return '' +
                '<article class="admin-clients-entry-card">' +
                '  <div class="admin-clients-entry-head">' +
                '    <strong>' + escapeHtml(type) + '</strong>' +
                '    <span class="admin-clients-entry-time">' + escapeHtml(createdAt) + '</span>' +
                '  </div>' +
                '  <p class="admin-clients-entry-copy">' + escapeHtml(text) + '</p>' +
                '  <div class="admin-clients-meta">Erstellt von: ' + escapeHtml(actor) + '</div>' +
                '</article>';
        }).join('') + '</div>';
    }

    function submitTicketEdit(ticketId) {
        var updateUrl = apiUrl(cfg.api && cfg.api.ticket_update, { ticket_id: ticketId });
        if (updateUrl === '') {
            notify('error', 'Ticket-Update-Endpoint ist nicht konfiguriert.');
            return;
        }

        var statusEl = document.getElementById('ticketEditStatus');
        var priorityEl = document.getElementById('ticketEditPriority');
        var noteEl = document.getElementById('ticketProtocolNote');

        var payload = {
            status: statusEl ? trim(statusEl.value) : '',
            priority: priorityEl ? trim(priorityEl.value) : '',
            protocol_note: noteEl ? trim(noteEl.value) : '',
        };

        fetch(updateUrl, {
            method: 'PATCH',
            credentials: 'include',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Ticket konnte nicht gespeichert werden.'));
                }

                notify('success', 'Ticket wurde aktualisiert.');
                window.adminCloseModal && window.adminCloseModal();

                if (viewMode === 'tickets') {
                    fetchTicketsIndex();
                    return;
                }

                if (state.selectedClientId) {
                    fetchClientTickets(state.selectedClientId).finally(function () {
                        render();
                    });
                }
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Ticket konnte nicht gespeichert werden.');
            });
    }

    function extractDownloadFileName(disposition, fallbackFileName) {
        var raw = String(disposition || '');
        var fallback = trim(String(fallbackFileName || 'rechnung.pdf')) || 'rechnung.pdf';

        var utf8Match = raw.match(/filename\*=UTF-8''([^;]+)/i);
        if (utf8Match && utf8Match[1]) {
            try {
                return decodeURIComponent(utf8Match[1]);
            } catch (_err) {
                return utf8Match[1];
            }
        }

        var simpleMatch = raw.match(/filename="?([^";]+)"?/i);
        if (simpleMatch && simpleMatch[1]) {
            return simpleMatch[1];
        }

        return fallback;
    }

    function withInlineDisposition(url) {
        var raw = trim(String(url || ''));
        if (raw === '') return '';

        var hasQuery = raw.indexOf('?') >= 0;
        var separator = hasQuery ? '&' : '?';

        if (/([?&])disposition=/i.test(raw)) {
            return raw.replace(/([?&]disposition=)[^&]*/i, '$1inline');
        }

        return raw + separator + 'disposition=inline';
    }

    function goToClientInvoicesSection() {
        if (!state.selectedClientId) return;
        state.infoSubtab = 'invoices';
        window.location.href = '/clients/' + state.selectedClientId + '?info_section=invoices';
    }

    function openAttachmentsModal(recordId) {
        var modalBodyId = 'adminClientsAttachmentsBody';
        var maxAttachmentBytes = parsePositiveInt(cfg.session_record_attachment_max_bytes, 0);
        var maxLabel = maxAttachmentBytes > 0 ? formatBytes(maxAttachmentBytes) : '-';
        var body = '' +
            '<section class="admin-clients-attachments" data-attachments-section>' +
            '  <p class="admin-clients-help">Datei auswaehlen und direkt dem Formularsatz #' + escapeHtml(String(recordId)) + ' zuordnen. Erlaubt: PDF, Bilder, Office-Dateien bis ' + escapeHtml(maxLabel) + '.</p>' +
            '  <form class="admin-clients-attachments-upload" id="adminClientsAttachmentUploadForm" enctype="multipart/form-data">' +
            '    <input class="admin-clients-input" id="adminClientsAttachmentFile" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.ppt,.pptx" required />' +
            '    <button type="submit" class="admin-clients-page-btn">Anhang hochladen</button>' +
            '  </form>' +
            '  <div class="admin-clients-meta" id="adminClientsAttachmentsStatus">Lade Anhaenge...</div>' +
            '  <div id="' + modalBodyId + '"></div>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Anhaenge zu Formular #' + recordId, body, {
            type: 'form',
            buttons: [
                { label: 'Schliessen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });

        bindAttachmentsModalEvents(recordId, modalBodyId);
        refreshAttachmentsModal(recordId, modalBodyId);
    }

    function openSessionRecordModal(recordId) {
        var endpoint = '/admin/session-records/data/' + recordId;

        fetch(endpoint, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Formulardaten konnten nicht geladen werden.'));
                }

                var record = result.json && result.json.data ? result.json.data.record : null;
                if (!record || typeof record !== 'object') {
                    throw new Error('Formulardaten sind nicht verfuegbar.');
                }

                var body = renderSessionRecordModalBody(record);
                window.adminOpenModal && window.adminOpenModal('Formular #' + recordId, body, {
                    type: 'form',
                    modalClass: 'admin-modal--preview',
                    buttons: [
                        { label: 'Schliessen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
                    ],
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Formulardaten konnten nicht geladen werden.');
            });
    }

    function normalizeRecordPayload(rawPayload) {
        if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
            return rawPayload;
        }

        if (typeof rawPayload === 'string' && trim(rawPayload) !== '') {
            try {
                var parsed = JSON.parse(rawPayload);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    return parsed;
                }
            } catch (_err) {
                return {};
            }
        }

        return {};
    }

    function flattenTemplateSchemaForDisplay(schema) {
        var out = [];
        if (!Array.isArray(schema)) return out;

        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;

            var type = String(item.type || '').toLowerCase();
            if (type === 'letterhead') continue;

            if (type === 'section') {
                var nested = flattenTemplateSchemaForDisplay(Array.isArray(item.items) ? item.items : []);
                for (var n = 0; n < nested.length; n += 1) out.push(nested[n]);
                continue;
            }

            var key = trim(item.field_key || '');
            if (key === '') continue;

            out.push({
                key: key,
                label: trim(item.label || '') || key,
                type: type,
            });
        }

        return out;
    }

    function renderSessionRecordModalBody(record) {
        var templateName = record && record.template && record.template.name
            ? String(record.template.name)
            : ('Template #' + String(record && record.template_id ? record.template_id : '-'));
        var templateVersion = record && record.template && record.template.version_no
            ? String(record.template.version_no)
            : String(record && record.template_version_id ? record.template_version_id : '-');
        var status = String(record && record.status ? record.status : '-');
        var updated = formatDateTime(record && (record.updated_at || record.created_at) ? (record.updated_at || record.created_at) : '');

        var payload = normalizeRecordPayload(record ? record.payload_json : null);
        var schema = Array.isArray(record && record.template_schema_json) ? record.template_schema_json : [];
        var formHtml = renderSessionRecordFormFromSchema(schema, payload, record);

        var usedKeys = Object.create(null);
        collectSchemaFieldKeys(schema, usedKeys);
        var extraRows = Object.keys(payload)
            .filter(function (key) { return !usedKeys[key]; })
            .map(function (key) {
                return '' +
                    '<tr>' +
                    '  <td style="width:28%; vertical-align:top; font-weight:600;">' + escapeHtml(String(key)) + '</td>' +
                    '  <td style="vertical-align:top;">' + renderSessionRecordValue(payload[key]) + '</td>' +
                    '</tr>';
            }).join('');

        var extraBlock = extraRows === ''
            ? ''
            : '' +
            '<div class="admin-clients-table-wrap" style="margin-top:0.75rem;">' +
            '  <table class="admin-clients-table">' +
            '    <thead><tr><th>Weitere Felder</th><th>Wert</th></tr></thead>' +
            '    <tbody>' + extraRows + '</tbody>' +
            '  </table>' +
            '</div>';

        return '' +
            '<section class="admin-clients-attachments">' +
            '  <div class="admin-clients-meta-grid">' +
            metaPill('Status', status) +
            metaPill('Template', templateName) +
            metaPill('Version', templateVersion) +
            metaPill('Aktualisiert', updated) +
            (schema.length > 0 ? metaPill('Darstellung', 'Template-Schema') : metaPill('Darstellung', 'JSON (Fallback)')) +
            '  </div>' +
            '<div style="margin-top:0.75rem;">' + formHtml + '</div>' +
            extraBlock +
            '</section>';
    }

    function collectSchemaFieldKeys(schema, target) {
        if (!Array.isArray(schema)) return;

        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;

            var type = String(item.type || '').toLowerCase();
            if (type === 'section') {
                collectSchemaFieldKeys(Array.isArray(item.items) ? item.items : [], target);
                continue;
            }

            if (type === 'letterhead') continue;
            var key = trim(item.field_key || '');
            if (key !== '') target[key] = true;
        }
    }

    function renderSessionRecordFormFromSchema(schema, payload, record) {
        if (!Array.isArray(schema) || schema.length === 0) {
            return renderSessionRecordFallbackTable(payload);
        }

        var parts = [];
        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;

            var type = String(item.type || '').toLowerCase();
            if (type === 'letterhead') {
                parts.push(renderSessionRecordLetterhead(item, record));
                continue;
            }

            if (type === 'section') {
                var sectionHtml = renderSessionRecordSection(item, payload);
                if (sectionHtml !== '') parts.push(sectionHtml);
                continue;
            }

            var fieldHtml = renderSessionRecordFieldItem(item, payload);
            if (fieldHtml !== '') parts.push('<div class="admin-clients-card" style="padding:0.9rem;">' + fieldHtml + '</div>');
        }

        if (parts.length === 0) {
            return renderSessionRecordFallbackTable(payload);
        }

        return parts.join('');
    }

    function renderSessionRecordLetterhead(item, record) {
        var contextLine = resolveTemplateContextLine(record && record.client ? record.client : null, record && record.created_at ? record.created_at : null);
        return '' +
            '<header class="admin-clients-template-letterhead" style="margin-bottom:0.75rem;">' +
            (item.practice_name ? '<div class="admin-clients-template-practice">' + escapeHtml(String(item.practice_name)) + '</div>' : '') +
            (item.form_title ? '<h4 class="admin-clients-template-title">' + escapeHtml(String(item.form_title)) + '</h4>' : '') +
            (item.subtitle ? '<p class="admin-clients-template-subtitle">' + escapeHtml(String(item.subtitle)) + '</p>' : '') +
            (contextLine ? '<p class="admin-clients-template-context">' + escapeHtml(contextLine) + '</p>' : '') +
            '</header>';
    }

    function resolveTemplateContextLine(client, createdAtValue) {
        var fullName = trim(client && client.name ? client.name : '');
        if (fullName === '') {
            fullName = 'Unbekannt';
        }

        var dateText = formatContextDate(createdAtValue);
        return 'Klient: ' + fullName + ' | Erstellt am: ' + dateText;
    }

    function formatContextDate(value) {
        var date = null;
        if (!value) {
            date = new Date();
        } else if (value instanceof Date) {
            date = value;
        } else {
            date = new Date(String(value).replace(' ', 'T'));
        }

        if (!date || Number.isNaN(date.getTime())) {
            date = new Date();
        }

        return date.toLocaleDateString('de-DE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    }

    function renderSessionRecordSection(section, payload) {
        var items = Array.isArray(section.items) ? section.items : [];
        var fields = items.map(function (item) { return renderSessionRecordFieldItem(item, payload); }).filter(Boolean);
        if (fields.length === 0) return '';

        return '' +
            '<section class="admin-clients-template-section" style="margin-bottom:0.75rem;">' +
            (section.label ? '<h4 class="admin-clients-template-section-title">' + escapeHtml(String(section.label)) + '</h4>' : '') +
            (section.description ? '<p class="admin-clients-template-section-desc">' + escapeHtml(String(section.description)) + '</p>' : '') +
            '<div class="admin-clients-template-fields">' + fields.join('') + '</div>' +
            '</section>';
    }

    function renderSessionRecordFieldItem(field, payload) {
        if (!field || typeof field !== 'object') return '';

        var type = String(field.type || '').toLowerCase();
        if (type === 'section' || type === 'letterhead') return '';

        var key = trim(field.field_key || '');
        if (key === '') return '';

        var value = Object.prototype.hasOwnProperty.call(payload, key) ? payload[key] : null;
        var label = trim(field.label || '') || key;
        var help = trim(field.help_text || '');
        var widthClass = field.width === 'half' ? ' admin-clients-template-field--half' : '';

        return '' +
            '<div class="admin-clients-template-field' + widthClass + '">' +
            '  <label class="admin-clients-label">' + escapeHtml(label) + '</label>' +
            '  <div class="admin-clients-template-control" style="padding:0.5rem 0.65rem; border:1px solid var(--admin-border); border-radius:8px; background:rgba(255,255,255,0.04);">' +
            renderSessionRecordValue(value) +
            '  </div>' +
            (help ? '  <div class="admin-clients-help">' + escapeHtml(help) + '</div>' : '') +
            '</div>';
    }

    function renderSessionRecordFallbackTable(payload) {
        var keys = Object.keys(payload || {});
        var rows = keys.length === 0
            ? '<tr><td colspan="2" class="admin-clients-empty">Keine Formulardaten vorhanden.</td></tr>'
            : keys.map(function (key) {
                return '' +
                    '<tr>' +
                    '  <td style="width:28%; vertical-align:top; font-weight:600;">' + escapeHtml(String(key)) + '</td>' +
                    '  <td style="vertical-align:top;">' + renderSessionRecordValue(payload[key]) + '</td>' +
                    '</tr>';
            }).join('');

        return '' +
            '<div class="admin-clients-table-wrap">' +
            '  <table class="admin-clients-table">' +
            '    <thead><tr><th>Feld</th><th>Wert</th></tr></thead>' +
            '    <tbody>' + rows + '</tbody>' +
            '  </table>' +
            '</div>';
    }

    function renderSessionRecordValue(value) {
        if (value === null || value === undefined) {
            return '<span class="admin-clients-muted">-</span>';
        }

        if (Array.isArray(value)) {
            if (value.length === 0) {
                return '<span class="admin-clients-muted">[]</span>';
            }

            return '<ul style="margin:0; padding-left:1.1rem;">' + value.map(function (item) {
                return '<li>' + renderSessionRecordValueInline(item) + '</li>';
            }).join('') + '</ul>';
        }

        if (typeof value === 'object') {
            var json = safeJsonStringify(value);
            return '<pre style="margin:0; white-space:pre-wrap; word-break:break-word;">' + escapeHtml(json) + '</pre>';
        }

        return escapeHtml(String(value));
    }

    function renderSessionRecordValueInline(value) {
        if (value === null || value === undefined) return '<span class="admin-clients-muted">-</span>';
        if (typeof value === 'object') return escapeHtml(safeJsonStringify(value));
        return escapeHtml(String(value));
    }

    function safeJsonStringify(value) {
        try {
            return JSON.stringify(value, null, 2);
        } catch (_err) {
            return String(value);
        }
    }

    function bindAttachmentsModalEvents(recordId, modalBodyId) {
        var uploadForm = document.getElementById('adminClientsAttachmentUploadForm');
        if (uploadForm) {
            uploadForm.addEventListener('submit', function (event) {
                event.preventDefault();

                var fileInput = document.getElementById('adminClientsAttachmentFile');
                var file = fileInput && fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
                if (!file) {
                    notify('warning', 'Bitte zuerst eine Datei auswaehlen.');
                    return;
                }

                var maxBytes = parsePositiveInt(cfg.session_record_attachment_max_bytes, 0);
                if (maxBytes > 0 && Number(file.size || 0) > maxBytes) {
                    notify('error', 'Datei ist zu gross. Maximal erlaubt: ' + formatBytes(maxBytes) + '.');
                    return;
                }

                setAttachmentStatus('Upload wird vorbereitet...');
                uploadAttachment(recordId, file)
                    .then(function () {
                        if (fileInput) fileInput.value = '';
                        notify('success', 'Anhang wurde hochgeladen.');
                        refreshAttachmentsModal(recordId, modalBodyId);
                    })
                    .catch(function (err) {
                        notify('error', err && err.message ? err.message : 'Anhang konnte nicht hochgeladen werden.');
                        setAttachmentStatus('Upload fehlgeschlagen.');
                    });
            });
        }

        var section = document.querySelector('[data-attachments-section]');
        if (!section) return;

        section.addEventListener('click', function (event) {
            var previewTrigger = event.target && event.target.closest ? event.target.closest('[data-preview-attachment]') : null;
            if (previewTrigger) {
                var previewRecordId = parsePositiveInt(previewTrigger.getAttribute('data-record-id'), 0);
                var previewAttachmentId = parsePositiveInt(previewTrigger.getAttribute('data-preview-attachment'), 0);
                if (previewRecordId !== recordId || previewAttachmentId <= 0) return;

                event.preventDefault();
                openAttachmentPreview(recordId, previewAttachmentId, String(previewTrigger.getAttribute('data-file-name') || 'Anhang'));
                return;
            }

            var downloadTrigger = event.target && event.target.closest ? event.target.closest('[data-download-attachment]') : null;
            if (!downloadTrigger) return;

            var triggerRecordId = parsePositiveInt(downloadTrigger.getAttribute('data-record-id'), 0);
            var attachmentId = parsePositiveInt(downloadTrigger.getAttribute('data-download-attachment'), 0);
            if (triggerRecordId !== recordId || attachmentId <= 0) return;

            event.preventDefault();
            requestAttachmentDownload(recordId, attachmentId)
                .catch(function (err) {
                    notify('error', err && err.message ? err.message : 'Download konnte nicht gestartet werden.');
                });
        });
    }

    function refreshAttachmentsModal(recordId, modalBodyId) {
        setAttachmentStatus('Lade Anhaenge...');
        listAttachments(recordId)
            .then(function (attachments) {
                var target = document.getElementById(modalBodyId);
                if (!target) return;
                target.innerHTML = renderAttachmentsList(recordId, attachments);
                setAttachmentStatus(attachments.length === 0 ? 'Keine Anhaenge vorhanden.' : String(attachments.length) + ' Anhang/Anhaenge geladen.');
            })
            .catch(function (err) {
                var target = document.getElementById(modalBodyId);
                if (target) {
                    target.innerHTML = '<div class="admin-clients-empty">Anhaenge konnten nicht geladen werden.</div>';
                }
                setAttachmentStatus('Fehler beim Laden.');
                notify('error', err && err.message ? err.message : 'Anhaenge konnten nicht geladen werden.');
            });
    }

    function renderAttachmentsList(recordId, items) {
        if (!Array.isArray(items) || items.length === 0) {
            return '<div class="admin-clients-empty">Noch keine Anhaenge vorhanden.</div>';
        }

        var rows = items.map(function (item) {
            var id = parsePositiveInt(item && item.id, 0);
            var fileName = String(item && item.original_filename ? item.original_filename : 'Anhang');
            var previewable = isPreviewableAttachment(fileName);
            return '' +
                '<tr>' +
                '  <td>' + escapeHtml(fileName) + '</td>' +
                '  <td>' + escapeHtml(formatBytes(item && item.size_bytes ? item.size_bytes : 0)) + '</td>' +
                '  <td>' + escapeHtml(formatDateTime(item && item.uploaded_at ? item.uploaded_at : '')) + '</td>' +
                '  <td>' + escapeHtml(abbreviateHash(item && item.checksum_sha256 ? item.checksum_sha256 : '')) + '</td>' +
                '  <td>' +
                (id > 0
                    ? (previewable
                        ? '<button type="button" class="admin-clients-page-btn" data-preview-attachment="' + escapeHtml(String(id)) + '" data-record-id="' + escapeHtml(String(recordId)) + '" data-file-name="' + escapeHtml(fileName) + '">Ansehen</button> '
                        : '') +
                    '<button type="button" class="admin-clients-page-btn" data-download-attachment="' + escapeHtml(String(id)) + '" data-record-id="' + escapeHtml(String(recordId)) + '">Download</button>'
                    : '<span class="admin-clients-muted">-</span>') +
                '  </td>' +
                '</tr>';
        }).join('');

        return '' +
            '<div class="admin-clients-table-wrap">' +
            '  <table class="admin-clients-table admin-clients-table--attachments">' +
            '    <thead><tr><th>Datei</th><th>Groesse</th><th>Hochgeladen</th><th>Checksum</th><th>Aktion</th></tr></thead>' +
            '    <tbody>' + rows + '</tbody>' +
            '  </table>' +
            '</div>';
    }

    function setAttachmentStatus(message) {
        var node = document.getElementById('adminClientsAttachmentsStatus');
        if (!node) return;
        node.textContent = String(message || '');
    }

    function listAttachments(recordId) {
        var endpoint = apiUrl(cfg.api && cfg.api.session_record_attachments_list, { id: recordId });
        if (!endpoint) endpoint = '/admin/session-records/data/' + recordId + '/attachments';

        return fetch(endpoint, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Anhaenge konnten nicht geladen werden.'));
                }

                var payload = result.json && result.json.data ? result.json.data : {};
                return Array.isArray(payload.attachments) ? payload.attachments : [];
            });
    }

    function uploadAttachment(recordId, file) {
        var initEndpoint = apiUrl(cfg.api && cfg.api.session_record_attachments_upload_init, { id: recordId });
        if (!initEndpoint) initEndpoint = '/admin/session-records/data/' + recordId + '/attachments/chunk/init';

        var chunkEndpointTemplate = cfg.api && cfg.api.session_record_attachments_upload_chunk
            ? String(cfg.api.session_record_attachments_upload_chunk)
            : '/admin/session-records/data/{id}/attachments/chunk/{upload_id}';
        var finishEndpointTemplate = cfg.api && cfg.api.session_record_attachments_upload_finish
            ? String(cfg.api.session_record_attachments_upload_finish)
            : '/admin/session-records/data/{id}/attachments/chunk/{upload_id}/finish';

        var requestedChunkSize = getAttachmentChunkSizeBytes();
        var initPayload = {
            filename: String(file.name || 'attachment.bin'),
            mime_type: String(file.type || 'application/octet-stream'),
            total_size: Number(file.size || 0),
        };

        return fetch(initEndpoint, {
            method: 'POST',
            credentials: 'include',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(initPayload),
        })
            .then(parseJsonResponse)
            .then(function (initResult) {
                if (initResult.status !== 200 && initResult.status !== 201) {
                    throw new Error(extractErrorMessage(initResult, 'Anhang konnte nicht hochgeladen werden.'));
                }

                var initData = initResult.json && initResult.json.data ? initResult.json.data : {};
                var uploadId = trim(initData.upload_id || '');
                if (uploadId === '') {
                    throw new Error('Upload-Session konnte nicht gestartet werden.');
                }

                var serverChunkSize = parsePositiveInt(initData.chunk_size_bytes, 0);
                var chunkSize = serverChunkSize > 0 ? serverChunkSize : requestedChunkSize;
                var totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
                var sequence = Promise.resolve();

                for (var chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
                    (function (currentChunkIndex) {
                        sequence = sequence.then(function () {
                            var start = currentChunkIndex * chunkSize;
                            var end = Math.min(start + chunkSize, file.size);
                            var chunkBlob = file.slice(start, end);
                            var chunkEndpoint = apiUrl(chunkEndpointTemplate, {
                                id: recordId,
                                upload_id: uploadId,
                            });

                            setAttachmentStatus('Upload laeuft... Chunk ' + (currentChunkIndex + 1) + ' von ' + totalChunks + '.');

                            return fetch(chunkEndpoint, {
                                method: 'POST',
                                credentials: 'include',
                                headers: {
                                    Accept: 'application/json',
                                    'Content-Type': 'application/octet-stream',
                                    'X-Chunk-Index': String(currentChunkIndex),
                                },
                                body: chunkBlob,
                            })
                                .then(parseJsonResponse)
                                .then(function (chunkResult) {
                                    if (chunkResult.status !== 200 && chunkResult.status !== 201) {
                                        throw new Error(extractErrorMessage(chunkResult, 'Chunk-Upload fehlgeschlagen.'));
                                    }
                                });
                        });
                    }(chunkIndex));
                }

                return sequence.then(function () {
                    var finishEndpoint = apiUrl(finishEndpointTemplate, {
                        id: recordId,
                        upload_id: uploadId,
                    });
                    setAttachmentStatus('Upload wird finalisiert...');

                    return fetch(finishEndpoint, {
                        method: 'POST',
                        credentials: 'include',
                        headers: {
                            Accept: 'application/json',
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({ upload_id: uploadId }),
                    })
                        .then(parseJsonResponse)
                        .then(function (finishResult) {
                            if (finishResult.status !== 200 && finishResult.status !== 201) {
                                throw new Error(extractErrorMessage(finishResult, 'Anhang konnte nicht hochgeladen werden.'));
                            }

                            return finishResult.json && finishResult.json.data ? finishResult.json.data : {};
                        });
                });
            });
    }

    function getAttachmentChunkSizeBytes() {
        var configured = parsePositiveInt(cfg.session_record_attachment_chunk_size_bytes, 0);
        return configured > 0 ? configured : (500 * 1024);
    }

    function requestAttachmentDownload(recordId, attachmentId) {
        return requestAttachmentToken(recordId, attachmentId)
            .then(function (token) {
                var downloadUrl = buildAttachmentDownloadUrl(recordId, attachmentId, token, 'attachment');
                window.open(downloadUrl, '_blank', 'noopener');
            });
    }

    function openAttachmentPreview(recordId, attachmentId, fileName) {
        requestAttachmentToken(recordId, attachmentId)
            .then(function (token) {
                var previewUrl = buildAttachmentPreviewUrl(recordId, attachmentId, token);
                return fetch(previewUrl, {
                    method: 'GET',
                    credentials: 'include',
                    headers: { Accept: 'application/pdf,image/*,application/octet-stream' },
                })
                    .then(function (response) {
                        if (!response.ok) {
                            throw new Error('Vorschau konnte nicht geladen werden.');
                        }
                        return response.arrayBuffer();
                    })
                    .then(function (buffer) {
                        var previewKind = getAttachmentPreviewKind(fileName);
                        var forcedMime = guessPreviewMimeType(fileName, previewKind);
                        var blob = forcedMime !== ''
                            ? new Blob([buffer], { type: forcedMime })
                            : new Blob([buffer]);
                        var objectUrl = URL.createObjectURL(blob);

                        // Safety cleanup in case user closes via ESC/backdrop instead of footer button.
                        window.setTimeout(function () {
                            URL.revokeObjectURL(objectUrl);
                        }, 5 * 60 * 1000);

                        var previewNode = '';
                        if (previewKind === 'image') {
                            previewNode = '<img src="' + escapeHtml(objectUrl) + '" alt="Anhang" style="display:block;width:100%;height:100%;object-fit:contain;background:#111;" />';
                        } else if (previewKind === 'pdf') {
                            previewNode = '<iframe src="' + escapeHtml(objectUrl) + '" title="Anhang Vorschau" style="width:100%; height:100%; border:0; background:#fff;"></iframe>';
                        } else {
                            previewNode = '' +
                                '<div class="admin-clients-empty" style="padding:2rem;">' +
                                'Diese Datei kann hier nicht direkt angezeigt werden. Bitte Download verwenden.' +
                                '</div>';
                        }

                        var body = '' +
                            '<section class="admin-clients-attachments" data-attachment-preview>' +
                            '  <div class="admin-clients-help">Vorschau: ' + escapeHtml(fileName) + '</div>' +
                            '  <div style="height:min(80vh,900px); border:1px solid #ddd; border-radius:8px; overflow:hidden; background:#fff;">' +
                            previewNode +
                            '  </div>' +
                            '</section>';

                        window.adminOpenModal && window.adminOpenModal('Anhang ansehen', body, {
                            type: 'form',
                            modalClass: 'admin-modal--preview',
                            buttons: [
                                {
                                    label: 'Download',
                                    variant: 'secondary',
                                    onClick: function () {
                                        requestAttachmentDownload(recordId, attachmentId).catch(function () { });
                                    }
                                },
                                {
                                    label: 'Schliessen',
                                    variant: 'primary',
                                    onClick: function () {
                                        URL.revokeObjectURL(objectUrl);
                                        window.adminCloseModal && window.adminCloseModal();
                                    }
                                },
                            ],
                        });
                    });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Vorschau konnte nicht geladen werden.');
            });
    }

    function requestAttachmentToken(recordId, attachmentId) {
        var tokenEndpoint = apiUrl(cfg.api && cfg.api.session_record_attachment_download_token, {
            id: recordId,
            attachment_id: attachmentId,
        });
        if (!tokenEndpoint) tokenEndpoint = '/admin/session-records/data/' + recordId + '/attachments/' + attachmentId + '/download-token';

        return fetch(tokenEndpoint, {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Download-Token konnte nicht erstellt werden.'));
                }

                var token = result.json && result.json.data ? String(result.json.data.token || '') : '';
                if (token === '') throw new Error('Download-Token fehlt.');

                return token;
            });
    }

    function buildAttachmentDownloadUrl(recordId, attachmentId, token, disposition) {
        var downloadEndpoint = apiUrl(cfg.api && cfg.api.session_record_attachment_download, {
            id: recordId,
            attachment_id: attachmentId,
        });
        if (!downloadEndpoint) downloadEndpoint = '/admin/session-records/data/' + recordId + '/attachments/' + attachmentId + '/download';

        var query = '?token=' + encodeURIComponent(token);
        if (trim(disposition || '') !== '') {
            query += '&disposition=' + encodeURIComponent(String(disposition));
        }

        return downloadEndpoint + query;
    }

    function buildAttachmentPreviewUrl(recordId, attachmentId, token) {
        var previewEndpoint = apiUrl(cfg.api && cfg.api.session_record_attachment_preview, {
            id: recordId,
            attachment_id: attachmentId,
        });
        if (!previewEndpoint) previewEndpoint = '/admin/session-records/data/' + recordId + '/attachments/' + attachmentId + '/preview';

        return previewEndpoint + '?token=' + encodeURIComponent(token);
    }

    function isPreviewableAttachment(fileName) {
        return getAttachmentPreviewKind(fileName) !== 'none';
    }

    function getAttachmentPreviewKind(fileName) {
        var name = trim(fileName || '').toLowerCase();
        if (name === '') return 'none';

        if (/\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image';
        if (/\.pdf$/i.test(name)) return 'pdf';
        return 'none';
    }

    function guessPreviewMimeType(fileName, previewKind) {
        var name = trim(fileName || '').toLowerCase();
        if (previewKind === 'pdf') return 'application/pdf';
        if (previewKind !== 'image') return '';

        if (/\.png$/i.test(name)) return 'image/png';
        if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
        if (/\.webp$/i.test(name)) return 'image/webp';
        if (/\.gif$/i.test(name)) return 'image/gif';
        return 'image/*';
    }

    function handleTemplateFieldInput(element, touch) {
        var fieldKey = String(element.getAttribute('data-form-field') || '');
        var fieldPathRaw = String(element.getAttribute('data-form-path') || '');
        if (fieldKey === '') return;

        var fieldType = String(element.getAttribute('data-field-type') || '');
        var path = fieldPathRaw === '' ? [fieldKey] : decodeContractPath(fieldPathRaw);
        if (fieldType === 'boolean' || fieldKey.endsWith('__enabled')) {
            setObjectPath(state.formDraft, path, !!element.checked);
            state.formErrors = validateTemplatePayload(currentTemplateSchema(), state.formDraft, false).errors;
            render();
            return;
        }

        var field = findFieldDefinition(fieldKey);
        if (!field) return;

        setObjectPath(state.formDraft, path, readFieldValue(fieldKey, field.type, element.getAttribute('data-form-path')));
        var validationKey = path.join('.');
        if (touch) state.formTouched[validationKey] = true;

        var validation = validateTemplatePayload(currentTemplateSchema(), state.formDraft, false);
        state.formErrors = validation.errors;
        if (schemaFieldControlsVisibility(fieldKey)) {
            render();
            return;
        }
        renderFieldValidation(validationKey);
    }

    function renderFieldValidation(fieldKey) {
        var errorNode = root.querySelector('[data-field-error="' + cssEscape(fieldKey) + '"]');
        if (!errorNode) return;

        var message = state.formTouched[fieldKey] && state.formErrors[fieldKey] ? String(state.formErrors[fieldKey]) : '';
        errorNode.textContent = message;

        root.querySelectorAll('[data-form-field="' + cssEscape(fieldKey) + '"]').forEach(function (el) {
            el.classList.toggle('is-invalid', message !== '');
        });

        var choiceGroup = errorNode.parentElement ? errorNode.parentElement.querySelector('.admin-clients-choice-group') : null;
        if (choiceGroup) choiceGroup.classList.toggle('is-invalid', message !== '');
    }

    function fetchList() {
        if (!canView) return Promise.resolve();
        state.loadingList = true;
        render();

        var params = new URLSearchParams({
            page: String(state.page),
            per_page: String(state.perPage),
            sort: state.sort,
            direction: state.direction,
        });
        if (state.search !== '') params.set('q', state.search);

        return fetch(apiUrl(cfg.api && cfg.api.list) + '?' + params.toString(), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) throw new Error('Clients konnten nicht geladen werden');
                var data = (result.json && result.json.data) || {};
                state.clients = Array.isArray(data.clients) ? data.clients : [];
                state.total = parsePositiveInt(data.meta && data.meta.total, 0);
                state.totalPages = parsePositiveInt(data.meta && data.meta.total_pages, 1);
                state.page = Math.max(1, Math.min(state.page, state.totalPages));
            })
            .catch(function (err) {
                state.clients = [];
                state.total = 0;
                state.totalPages = 1;
                notify('error', err && err.message ? err.message : 'Clients konnten nicht geladen werden.');
            })
            .finally(function () {
                state.loadingList = false;
                render();
            });
    }

    function fetchTicketsIndex() {
        if (!canView) return Promise.resolve();
        state.loadingTicketIndex = true;
        render();

        var params = new URLSearchParams({
            page: String(state.page),
            per_page: String(state.perPage),
            sort: state.sort,
            direction: state.direction,
        });
        if (state.search !== '') params.set('q', state.search);

        return fetch(apiUrl(cfg.api && cfg.api.tickets_list) + '?' + params.toString(), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) throw new Error('Tickets konnten nicht geladen werden');
                var data = (result.json && result.json.data) || {};
                state.ticketIndexRows = Array.isArray(data.tickets) ? data.tickets : [];
                state.total = parsePositiveInt(data.meta && data.meta.total, 0);
                state.totalPages = parsePositiveInt(data.meta && data.meta.total_pages, 1);
                state.page = Math.max(1, Math.min(state.page, state.totalPages));
                writeTicketsUrl(false);
            })
            .catch(function (err) {
                state.ticketIndexRows = [];
                state.total = 0;
                state.totalPages = 1;
                notify('error', err && err.message ? err.message : 'Tickets konnten nicht geladen werden.');
            })
            .finally(function () {
                state.loadingTicketIndex = false;
                render();
            });
    }

    function loadRecordView() {
        state.loadingDetail = true;
        render();

        Promise.all([
            fetchClientDetail(state.selectedClientId),
            fetchClientRecords(state.selectedClientId),
            fetchClientBookings(state.selectedClientId),
            fetchClientAppointments(state.selectedClientId),
            fetchClientTickets(state.selectedClientId),
            fetchClientConsents(state.selectedClientId),
            fetchClientPackages(state.selectedClientId),
            fetchClientContracts(state.selectedClientId),
            fetchLatestTemplates(),
        ])
            .then(function () {
                state.loadingDetail = false;
                render();
            })
            .catch(function (err) {
                state.loadingDetail = false;
                notify('error', err && err.message ? err.message : 'Klientenakte konnte nicht geladen werden.');
                render();
            });
    }

    function fetchClientDetail(id) {
        return fetch(apiUrl(cfg.api && cfg.api.detail, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) throw new Error('Client-Details konnten nicht geladen werden');
                state.selectedClient = result.json && result.json.data ? result.json.data.client : null;
            });
    }

    function writeTicketsUrl(push) {
        var qs = new URLSearchParams();
        qs.set('sort', state.sort);
        qs.set('direction', state.direction);
        qs.set('page', String(state.page));
        qs.set('per_page', String(state.perPage));
        if (state.search !== '') qs.set('q', state.search);
        var nextUrl = '/tickets' + (qs.toString() ? ('?' + qs.toString()) : '');
        if (push) window.history.pushState(null, '', nextUrl);
        else window.history.replaceState(null, '', nextUrl);
    }

    function fetchClientRecords(id) {
        state.loadingRecords = true;
        var params = new URLSearchParams({ client_id: String(id), page: '1', per_page: '100' });
        return fetch(apiUrl(cfg.api && cfg.api.session_records_list) + '?' + params.toString(), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingRecords = false;
                if (result.status !== 200) {
                    state.formRecords = [];
                    return;
                }
                var data = result.json && result.json.data && result.json.data.data;
                state.formRecords = Array.isArray(data) ? data : [];
            })
            .catch(function () {
                state.loadingRecords = false;
                state.formRecords = [];
            });
    }

    function fetchClientBookings(id) {
        state.loadingInvoices = true;
        return fetch(apiUrl(cfg.api && cfg.api.invoices, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    state.bookings = [];
                    state.invoiceBookings = [];
                    state.projects = [];
                    state.projectDetails = {};
                    state.loadingProjects = false;
                    state.loadingInvoices = false;
                    return;
                }
                var rows = result.json && result.json.data && result.json.data.projects;
                state.projects = (Array.isArray(rows) ? rows : []).filter(isProjectActive);
                state.bookings = [];
                state.invoiceBookings = flattenProjectInvoices(state.projects);
                state.loadingInvoices = false;

                state.loadingProjects = true;
                return fetchProjectRelations(state.projects).finally(function () {
                    state.loadingProjects = false;
                });
            })
            .catch(function () {
                state.bookings = [];
                state.invoiceBookings = [];
                state.projects = [];
                state.projectDetails = {};
                state.loadingProjects = false;
                state.loadingInvoices = false;
            });
    }

    function fetchProjectRelations(projects) {
        var items = Array.isArray(projects) ? projects : [];
        if (items.length === 0) {
            state.projectDetails = {};
            return Promise.resolve();
        }

        var all = items.map(function (project) {
            var projectId = parsePositiveInt(project && project.id, 0);
            if (projectId <= 0) return Promise.resolve();
            var projectContracts = normalizeProjectContracts(project && project.contracts);

            state.projectDetails[projectId] = {
                loading: true,
                phases: [],
                members: [],
                contracts: projectContracts,
                testProtocols: [],
                files: [],
                notes: [],
            };

            return Promise.all([
                fetch(apiUrl(cfg.api && cfg.api.project_detail, projectId), { credentials: 'include', headers: { Accept: 'application/json' } }).then(parseJsonResponse),
                fetch(apiUrl(cfg.api && cfg.api.project_phases, projectId), { credentials: 'include', headers: { Accept: 'application/json' } }).then(parseJsonResponse),
                fetch(apiUrl(cfg.api && cfg.api.project_members, projectId), { credentials: 'include', headers: { Accept: 'application/json' } }).then(parseJsonResponse),
            ]).then(function (results) {
                var detailRes = results[0];
                var phasesRes = results[1];
                var membersRes = results[2];

                var projectMeta = detailRes && detailRes.status === 200 && detailRes.json && detailRes.json.data
                    ? detailRes.json.data.project
                    : {};
                var phasesRaw = phasesRes && phasesRes.status === 200 && phasesRes.json && phasesRes.json.data && Array.isArray(phasesRes.json.data.phases)
                    ? phasesRes.json.data.phases
                    : [];
                var phases = phasesRaw;
                var members = membersRes && membersRes.status === 200 && membersRes.json && membersRes.json.data && Array.isArray(membersRes.json.data.members)
                    ? membersRes.json.data.members
                    : [];

                state.projectDetails[projectId] = {
                    loading: false,
                    phases: phases,
                    members: members,
                    contracts: projectContracts,
                    testProtocols: flattenProjectTestProtocols(phases),
                    files: flattenProjectFiles(projectId, phases),
                    notes: trim(projectMeta && projectMeta.description ? String(projectMeta.description) : '') !== ''
                        ? [String(projectMeta.description)]
                        : [],
                };
            }).catch(function () {
                state.projectDetails[projectId] = {
                    loading: false,
                    phases: [],
                    members: [],
                    contracts: projectContracts,
                    testProtocols: [],
                    files: [],
                    notes: [],
                };
            });
        });

        return Promise.all(all);
    }

    function flattenProjectInvoices(projects) {
        var result = [];
        var items = Array.isArray(projects) ? projects : [];
        for (var i = 0; i < items.length; i += 1) {
            var project = items[i];
            var invoices = Array.isArray(project && project.invoices) ? project.invoices : [];
            for (var j = 0; j < invoices.length; j += 1) {
                result.push({
                    project_id: parsePositiveInt(project && project.id, 0),
                    project_name: String(project && project.name ? project.name : ''),
                    project_status: String(project && project.status ? project.status : ''),
                    booking_scheduled_at: invoices[j] && invoices[j].invoice_date ? invoices[j].invoice_date : null,
                    invoice: invoices[j],
                });
            }
        }
        return result;
    }

    function flattenProjectTestProtocols(phases) {
        var result = [];
        var items = Array.isArray(phases) ? phases : [];
        for (var i = 0; i < items.length; i += 1) {
            var phase = items[i] || {};
            var testData = phase.test_data && typeof phase.test_data === 'object' ? phase.test_data : null;
            var hasTemplate = !!(testData && parsePositiveInt(testData.template_id, 0) > 0);
            if (!hasTemplate) continue;

            result.push({
                phase_name: String(phase.phase_name || ''),
                template_name: String(testData.template_name || phase.test_template_name || ''),
                template_key: String(testData.template_key || ''),
                status: String(testData.status || (phase.integration_tests_finished ? 'completed' : 'draft')),
                saved_at: String(testData.saved_at || phase.test_date || ''),
            });
        }
        return result;
    }

    function flattenProjectFiles(projectId, phases) {
        var result = [];
        var items = Array.isArray(phases) ? phases : [];
        for (var i = 0; i < items.length; i += 1) {
            var phase = items[i] || {};
            var testData = phase.test_data && typeof phase.test_data === 'object' ? phase.test_data : null;
            var attachments = testData && Array.isArray(testData.attachments) ? testData.attachments : [];
            for (var j = 0; j < attachments.length; j += 1) {
                var attachment = attachments[j] || {};
                var attachmentId = trim(String(attachment.id || ''));
                result.push({
                    id: attachmentId,
                    phase_id: parsePositiveInt(phase.id, 0),
                    phase_name: String(phase.phase_name || ''),
                    original_filename: String(attachment.original_filename || 'Anhang'),
                    mime_type: String(attachment.mime_type || ''),
                    uploaded_at: String(attachment.uploaded_at || ''),
                    download_url: attachmentId !== ''
                        ? ('/projects/' + projectId + '/phase/' + parsePositiveInt(phase.id, 0) + '/test-data/attachments/' + encodeURIComponent(attachmentId) + '/download')
                        : null,
                });
            }
        }
        return result;
    }

    function normalizeProjectContracts(contracts) {
        var list = Array.isArray(contracts) ? contracts : [];
        return list.map(function (item) {
            var contract = item && typeof item === 'object' ? item : {};
            return {
                id: parsePositiveInt(contract.id, 0),
                title: trim(String(contract.title || '')),
                start_date: contract.start_date ? String(contract.start_date) : '',
                end_date: contract.end_date ? String(contract.end_date) : '',
                setup_fee: Number(contract.setup_fee || 0),
                monthly_fee: Number(contract.monthly_fee || 0),
                services: Array.isArray(contract.services) ? contract.services : [],
                include_setup_fee: !!contract.include_setup_fee,
                has_prior_invoice: !!contract.has_prior_invoice,
            };
        }).filter(function (item) {
            return item.id > 0;
        });
    }

    function phaseProgressValue(phase) {
        var item = phase && typeof phase === 'object' ? phase : {};
        var raw = item.progress;
        if (raw === undefined || raw === null || raw === '') raw = item.progress_percent;
        if (raw === undefined || raw === null || raw === '') raw = item.progress_percentage;
        if (raw === undefined || raw === null || raw === '') raw = item.completion_percentage;

        var value = Number(raw);
        if (!Number.isFinite(value)) return 0;
        return Math.max(0, Math.min(100, Math.round(value)));
    }

    function formatPhaseProgress(phase) {
        return String(phaseProgressValue(phase)) + '%';
    }

    function isProjectActive(project) {
        var p = project && typeof project === 'object' ? project : {};
        if (p.is_active !== undefined && p.is_active !== null) {
            if (typeof p.is_active === 'boolean') return p.is_active;
            if (typeof p.is_active === 'number') return p.is_active === 1;

            var activeText = trim(String(p.is_active)).toLowerCase();
            if (activeText === '1' || activeText === 'true' || activeText === 'yes') return true;
            if (activeText === '0' || activeText === 'false' || activeText === 'no') return false;
        }

        var status = trim(String(p.status || '')).toLowerCase();
        if (status === '') return true;
        return status !== 'completed' && status !== 'cancelled' && status !== 'archived';
    }

    function isPhaseActive(phase) {
        var p = phase && typeof phase === 'object' ? phase : {};
        var status = trim(String(p.status || '')).toLowerCase();
        if (status === '') return true;
        return status !== 'completed' && status !== 'cancelled' && status !== 'archived';
    }

    function fetchClientAppointments(id) {
        state.loadingHistory = true;
        return fetch(apiUrl(cfg.api && cfg.api.appointments, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingHistory = false;
                if (result.status !== 200) {
                    state.historyItems = [];
                    return;
                }
                var rows = result.json && result.json.data && result.json.data.appointments;
                state.historyItems = Array.isArray(rows) ? rows : [];
            })
            .catch(function () {
                state.loadingHistory = false;
                state.historyItems = [];
            });
    }

    function fetchClientTickets(id) {
        state.loadingTickets = true;
        return fetch(apiUrl(cfg.api && cfg.api.tickets, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingTickets = false;
                if (result.status !== 200) {
                    state.tickets = [];
                    return;
                }
                var rows = result.json && result.json.data && result.json.data.tickets;
                state.tickets = Array.isArray(rows) ? rows : [];
            })
            .catch(function () {
                state.loadingTickets = false;
                state.tickets = [];
            });
    }

    function fetchClientConsents(id) {
        state.loadingConsents = true;
        return fetch(apiUrl(cfg.api && cfg.api.consents, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingConsents = false;
                if (result.status !== 200) {
                    state.consents = [];
                    return;
                }
                var rows = result.json && result.json.data && result.json.data.consents;
                state.consents = Array.isArray(rows) ? rows : [];
            })
            .catch(function () {
                state.loadingConsents = false;
                state.consents = [];
            });
    }

    function fetchClientPackages(id) {
        state.loadingPackages = true;
        return fetch(apiUrl(cfg.api && cfg.api.packages, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingPackages = false;
                if (result.status !== 200) {
                    state.packages = [];
                    return;
                }
                var rows = result.json && result.json.data && result.json.data.packages;
                state.packages = Array.isArray(rows) ? rows : [];
            })
            .catch(function () {
                state.loadingPackages = false;
                state.packages = [];
            });
    }

    function fetchClientContracts(id) {
        state.loadingContracts = true;
        return fetch(apiUrl(cfg.api && cfg.api.contracts, id), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                state.loadingContracts = false;
                if (result.status !== 200) {
                    state.contracts = [];
                    return;
                }

                var rows = result.json && result.json.data && result.json.data.contracts;
                state.contracts = Array.isArray(rows) ? rows : [];
            })
            .catch(function () {
                state.loadingContracts = false;
                state.contracts = [];
            });
    }

    function openCreateContractModal() {
        if (!canManage || !state.selectedClientId) return;

        var projectOptions = activeProjectOptionsHtml();
        if (projectOptions === '') {
            notify('warning', 'Es sind keine aktiven Projekte für diesen Client vorhanden.');
            return;
        }
        if (!Array.isArray(state.templates) || state.templates.length === 0) {
            notify('warning', 'Es ist noch keine aktive und veröffentlichte Vertragsvorlage vorhanden.');
            return;
        }

        state.contractTemplateId = state.templates[0].id;
        state.contractTemplateValues = {};
        var templateOptions = state.templates.map(function (template) {
            return '<option value="' + Number(template.id) + '">' + escapeHtml(template.name) + '</option>';
        }).join('');
        var body = '' +
            '<section class="admin-clients-attachments" data-contract-template-builder>' +
            '  <p class="admin-clients-help">Wähle eine veröffentlichte Formularvorlage und fülle ihre strukturierten Vertragsfelder aus.</p>' +
            '  <div class="admin-clients-form-grid">' +
            '    <div><label class="admin-clients-label" for="contractProjectId">Projekt</label><select id="contractProjectId" class="admin-clients-input">' + projectOptions + '</select></div>' +
            '    <div><label class="admin-clients-label" for="contractTemplateId">Vertragsvorlage</label><select id="contractTemplateId" class="admin-clients-input">' + templateOptions + '</select></div>' +
            '    <div><label class="admin-clients-label" for="contractTitle">Vertragstitel</label><input id="contractTitle" class="admin-clients-input" type="text" value="" /></div>' +
            '  </div>' +
            '  <div id="contractTemplateErrorSummary" class="admin-clients-validation-summary" role="alert" hidden></div>' +
            '  <div id="contractTemplateFields" class="admin-clients-template-shell"></div>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Vertrag aus Vorlage erstellen', body, {
            type: 'form',
            modalClass: 'admin-modal--preview',
            buttons: [
                { label: 'Erstellen', variant: 'primary', onClick: submitCreatedContract },
                { label: 'Abbrechen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });

        var templateSelect = document.getElementById('contractTemplateId');
        if (templateSelect) {
            templateSelect.addEventListener('change', function () {
                state.contractTemplateId = parsePositiveInt(templateSelect.value, 0);
                state.contractTemplateValues = {};
                renderContractTemplateFields();
            });
        }
        renderContractTemplateFields();
    }

    function selectedContractTemplate() {
        for (var i = 0; i < state.templates.length; i += 1) {
            if (Number(state.templates[i].id) === Number(state.contractTemplateId)) return state.templates[i];
        }
        return null;
    }

    function renderContractTemplateFields() {
        var container = document.getElementById('contractTemplateFields');
        var template = selectedContractTemplate();
        if (!container || !template) return;

        var titleInput = document.getElementById('contractTitle');
        if (titleInput && trim(titleInput.value) === '') titleInput.value = String(template.name || 'Vertrag');

        var schema = Array.isArray(template.schemaJson) ? template.schemaJson : [];
        container.innerHTML = schema.map(function (item) {
            return renderContractSchemaItem(item, []);
        }).join('') || '<p class="admin-clients-help">Die Vorlage enthält noch keine Vertragsfelder.</p>';

        container.querySelectorAll('[data-contract-field-path]').forEach(function (field) {
            var eventName = (field.type === 'checkbox' || field.type === 'radio' || field.tagName === 'SELECT') ? 'change' : 'input';
            field.addEventListener(eventName, function () { updateContractFieldValue(field); });
        });
        container.querySelectorAll('[data-contract-repeater-action]').forEach(function (button) {
            button.addEventListener('click', function () { handleContractRepeaterAction(button); });
        });
        bindContractRepeaterDragAndDrop(container);
    }

    function renderContractSchemaItem(item, parentPath, showLabels, forceInline) {
        var labelsVisible = showLabels !== false;
        if (!item || typeof item !== 'object') return '';
        if (!contractSchemaItemIsVisible(item, parentPath)) return '';
        var type = String(item.type || '').toLowerCase();
        if (type === 'letterhead') return '';
        if (type === 'page_break') return '<div class="admin-clients-template-page-break" data-contract-page-break style="border-top:2px dashed var(--border);border-bottom:2px dashed var(--border);padding:0.75rem;text-align:center;"><strong>Seitenumbruch</strong></div>';
        if (type === 'section' || type === 'group') {
            var sectionKey = trim(String(item.field_key || ''));
            var optional = !!item.optional && sectionKey !== '';
            var sectionPath = optional ? parentPath.concat([sectionKey]) : [];
            if (optional && contractValueAt(sectionPath) === undefined) setContractValueAt(sectionPath, !!item.enabled_by_default);
            var enabled = !optional || !!contractValueAt(sectionPath);
            var allChildren = Array.isArray(item.items) ? item.items : [];
            var pageBreaks = allChildren.filter(function (child) { return String(child && child.type || '').toLowerCase() === 'page_break'; });
            var contentChildren = allChildren.filter(function (child) { return String(child && child.type || '').toLowerCase() !== 'page_break'; });
            var forceStaticInline = sectionHasInlineChildren({ items: contentChildren });
            var sectionChildren = '';
            if (enabled) {
                var inlineRun = [];
                function flushInlineRun() {
                    if (inlineRun.length === 0) return;
                    sectionChildren += '<div class="admin-clients-template-fields" data-template-flow="inline">' + inlineRun.join('') + '</div>';
                    inlineRun = [];
                }
                contentChildren.forEach(function (child) {
                    var childType = String(child && child.type || '').toLowerCase();
                    var isRepeaterBlock = childType === 'repeater' && String(child.flow || 'block') !== 'inline';
                    if (isRepeaterBlock || childType === 'page_break') {
                        flushInlineRun();
                        sectionChildren += renderContractSchemaItem(child, parentPath, labelsVisible, false);
                        return;
                    }
                    var isInline = String(child.flow || 'block') === 'inline' || (forceStaticInline && childType === 'static_text');
                    var rendered = renderContractSchemaItem(child, parentPath, labelsVisible, forceStaticInline && childType === 'static_text');
                    if (isInline) {
                        inlineRun.push(rendered);
                    } else {
                        flushInlineRun();
                        sectionChildren += rendered;
                    }
                });
                flushInlineRun();
            }
            var toggle = optional ? '<label class="admin-clients-choice-row"><input type="checkbox" data-contract-field-path="' + escapeHtml(JSON.stringify(sectionPath)) + '" data-contract-field-type="boolean" ' + (enabled ? 'checked' : '') + ' /><span>' + escapeHtml(String(item.label || 'Sektion')) + ' hinzufügen</span></label>' : '';
            return '<section class="admin-clients-template-section">' +
                (item.label ? '<h4 class="admin-clients-template-section-title">' + escapeHtml(String(item.label)) + '</h4>' : '') +
                (item.description ? '<p class="admin-clients-template-section-desc">' + escapeHtml(String(item.description)) + '</p>' : '') +
                toggle + '<div class="admin-clients-template-section-body"' + (enabled ? '' : ' hidden') + '>' + sectionChildren + '</div></section>' +
                (enabled ? pageBreaks.map(function (pageBreak) { return renderContractSchemaItem(pageBreak, parentPath); }).join('') : '');
        }
        if (type === 'repeater') return renderContractRepeater(item, parentPath);
        if (type === 'payment_data') return renderPaymentDataBlock();
        if (type === 'article_list' || type === 'menu_list') return '';
        if (type === 'static_text') {
            var staticKey = trim(String(item.field_key || ''));
            var staticActivationPath = parentPath.concat([staticKey + '__enabled']);
            if (item.optional && contractValueAt(staticActivationPath) === undefined) setContractValueAt(staticActivationPath, !!item.enabled_by_default);
            var staticEnabled = !item.optional || !!contractValueAt(staticActivationPath);
            var staticToggleLabel = trim(String(item.toggle_label || item.content || item.label || 'Inhalt'));
            var staticToggle = item.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(staticToggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-contract-field-path="' + escapeHtml(JSON.stringify(staticActivationPath)) + '" data-contract-field-type="boolean" ' + (staticEnabled ? 'checked' : '') + ' /><span>' + escapeHtml(staticToggleLabel) + '</span></label></div>' : '';
            var staticInline = !!forceInline || String(item.flow || 'block') === 'inline';
            var staticWidth = Math.max(5, Math.min(100, parseInt(String(item.inline_width || 25), 10) || 25));
            var staticAlignment = ['left', 'center', 'right'].indexOf(String(item.alignment || 'left')) >= 0 ? String(item.alignment || 'left') : 'left';
            var staticDisplay = staticInline ? (forceInline ? 'display:inline;width:auto;margin:0;' : 'display:inline-block;width:' + staticWidth + '%;') + 'vertical-align:baseline;' : '';
            var staticTag = staticInline ? 'span' : 'div';
            return staticToggle + (staticEnabled ? '<' + staticTag + ' class="admin-clients-template-field admin-clients-field--full" style="' + staticDisplay + 'text-align:' + staticAlignment + ';">' +
                '<span class="admin-clients-template-section-desc" style="margin:0;">' +
                escapeHtml(interpolateContractTemplateText(String(item.content || item.label || ''), state.contractTemplateValues)).replace(/\n/g, staticInline ? ' ' : '<br>') +
                '</span></' + staticTag + '>' : '');
        }

        var key = trim(String(item.field_key || ''));
        if (key === '') return '';
        var path = parentPath.concat([key]);
        var activationKey = key + '__enabled';
        var activationPath = parentPath.concat([activationKey]);
        if (item.optional && contractValueAt(activationPath) === undefined) {
            setContractValueAt(activationPath, !!item.enabled_by_default);
        }
        var fieldEnabled = !item.optional || !!contractValueAt(activationPath);
        var encodedPath = escapeHtml(JSON.stringify(path));
        var value = contractValueAt(path);
        if (value === undefined && inArray(type, ['text', 'textarea', 'number'])) {
            value = type === 'number'
                ? (item.default_value === '' || item.default_value === undefined || item.default_value === null ? '' : String(item.default_value))
                : String(item.default_value || '');
            setContractValueAt(path, value);
        }
        var required = item.required ? ' required' : '';
        var label = escapeHtml(String(item.label || key));
        var control = '';
        var options = Array.isArray(item.options) ? item.options : [];
        if (type === 'textarea') {
            control = '<textarea class="admin-clients-textarea" data-contract-field-path="' + encodedPath + '" rows="4"' + required + '>' + escapeHtml(value == null ? '' : String(value)) + '</textarea>';
        } else if (type === 'select' || type === 'radio' || type === 'checkbox_single' || type === 'checkbox_multiple') {
            control = renderContractChoiceControl(item, path, options, value);
        } else {
            var inputType = type === 'date' ? 'date' : 'text';
            var numberAttributes = type === 'number' ? ' inputmode="decimal" pattern="[0-9]+(?:,[0-9]+)?"' : '';
            control = '<input class="admin-clients-input" type="' + inputType + '" data-contract-field-path="' + encodedPath + '" value="' + escapeHtml(toContractInputValue(type, value)) + '"' + numberAttributes + required + ' />';
        }

        var valueCss = (['text', 'textarea', 'number', 'date'].indexOf(type) >= 0 && item.bold !== false ? 'font-weight:700;' : '') + (['text', 'textarea', 'number', 'date'].indexOf(type) >= 0 && item.underline ? 'text-decoration:underline;' : '');
        if (valueCss !== '') control = control.replace('>', ' style="' + valueCss + '">');

        var inline = String(item.flow || 'block') === 'inline';
        var inlineWidth = Math.max(5, Math.min(100, parseInt(String(item.inline_width || 25), 10) || 25));
        var alignment = ['left', 'center', 'right'].indexOf(String(item.alignment || 'left')) >= 0 ? String(item.alignment || 'left') : 'left';
        var fieldStyle = 'text-align:' + alignment + ';' + (inline ? 'display:inline;margin:0;line-height:inherit;vertical-align:baseline;' : '');
        if (inline) control = control.replace('class="admin-clients-input"', 'class="admin-clients-input" style="display:inline;width:auto;min-width:0;min-height:0;height:auto;padding:0;line-height:inherit;vertical-align:baseline;"');
        var toggleLabel = trim(String(item.toggle_label || item.label || key || 'Optionales Element'));
        var optionalToggle = item.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(toggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-contract-field-path="' + escapeHtml(JSON.stringify(activationPath)) + '" data-contract-field-type="boolean" ' + (fieldEnabled ? 'checked' : '') + ' /><span>' + escapeHtml(toggleLabel) + '</span></label></div>' : '';
        return '<div class="admin-clients-template-field' + (item.width === 'half' && !inline ? ' admin-clients-template-field--half' : '') + '" style="' + fieldStyle + '">' + optionalToggle +
            (!fieldEnabled ? '' : ((labelsVisible && !item.hide_label && trim(String(item.label || '')) !== '' ? '<label class="admin-clients-label">' + label + (item.required ? ' *' : '') + '</label>' : '') + control +
            (item.help_text ? '<div class="admin-clients-help">' + escapeHtml(String(item.help_text)) + '</div>' : '') + '')) + '</div>';
    }

    function sectionHasInlineChildren(section) {
        return Array.isArray(section.items) && section.items.some(function (item) {
            if (!item || typeof item !== 'object') return false;
            if (String(item.flow || 'block') === 'inline') return true;
            return (item.type === 'section' || item.type === 'group') && sectionHasInlineChildren(item);
        });
    }

    function renderContractRepeater(field, parentPath) {
        var key = trim(String(field.field_key || ''));
        if (key === '') return '';
        var path = parentPath.concat([key]);
        var activationPath = parentPath.concat([key + '__enabled']);
        if (field.optional && contractValueAt(activationPath) === undefined) setContractValueAt(activationPath, !!field.enabled_by_default);
        var enabled = !field.optional || !!contractValueAt(activationPath);
        var rows = contractValueAt(path);
        if (!Array.isArray(rows)) {
            rows = cloneTemplateDefaultItems(field.default_items);
            setContractValueAt(path, rows);
        }
        var minItems = Math.max(0, parseInt(String(field.min_items || 0), 10) || 0);
        var maxItems = Math.max(0, parseInt(String(field.max_items || 0), 10) || 0);
        while (rows.length < minItems) rows.push({});
        var itemLabel = trim(String(field.item_label || 'Eintrag')) || 'Eintrag';
        var children = Array.isArray(field.items) ? field.items : [];
        var bulletList = String(field.list_style || 'cards') === 'bullets';
        var hideItemLabels = !!field.hide_item_labels;
        var itemsHtml = rows.map(function (row, index) {
            var rowChildren = children.map(function (child) {
                var renderChild = Object.assign({}, child);
                if (!Object.prototype.hasOwnProperty.call(renderChild, 'bold')) renderChild.bold = field.bold !== false;
                if (!Object.prototype.hasOwnProperty.call(renderChild, 'underline')) renderChild.underline = !!field.underline;
                return renderContractSchemaItem(renderChild, path.concat([index]), !(bulletList && hideItemLabels));
            }).join('');
            var encodedRepeaterPath = escapeHtml(JSON.stringify(path));
            var dragHandle = '<button type="button" class="admin-clients-repeater-drag-handle" draggable="true" data-contract-repeater-drag-path="' + encodedRepeaterPath + '" data-contract-row-index="' + index + '" aria-label="Eintrag verschieben" title="Eintrag verschieben">&#8942;&#8942;</button>';
            var remove = '<button type="button" class="admin-clients-page-btn" data-contract-repeater-action="remove" data-contract-repeater-path="' + encodedRepeaterPath + '" data-contract-row-index="' + index + '">Entfernen</button>';
            var rowAttributes = ' data-contract-repeater-row-path="' + encodedRepeaterPath + '" data-contract-row-index="' + index + '"';
            if (bulletList) {
                return '<li' + rowAttributes + ' style="margin:0.4rem 0;color:inherit;">' + dragHandle + ((!hideItemLabels && itemLabel) ? '<strong>' + escapeHtml(itemLabel + ' ' + (index + 1)) + ': </strong>' : '') +
                    rowChildren + ' ' + remove + '</li>';
            }
            return '<section class="admin-clients-template-section"' + rowAttributes + '>' +
                '<div class="admin-clients-inline-actions">' + dragHandle + '<strong>' + (!hideItemLabels ? escapeHtml(itemLabel + ' ' + (index + 1)) : '') + '</strong>' + remove + '</div>' +
                '<div class="admin-clients-template-fields">' + rowChildren + '</div></section>';
        }).join('');
        var canAdd = maxItems === 0 || rows.length < maxItems;
        var toggleLabel = trim(String(field.toggle_label || field.label || 'Liste'));
        var activation = field.optional ? '<div class="admin-clients-optional-control"><strong>' + escapeHtml(toggleLabel) + '</strong><label class="admin-clients-choice-row"><input type="checkbox" data-contract-field-path="' + escapeHtml(JSON.stringify(activationPath)) + '" data-contract-field-type="boolean" ' + (enabled ? 'checked' : '') + ' /><span>' + escapeHtml(toggleLabel) + '</span></label></div>' : '';
        return activation + '<section class="admin-clients-template-section admin-clients-template-repeater' + (bulletList ? ' is-bullets' : '') + '"' + (enabled ? '' : ' hidden') + '>' +
            '<div class="admin-clients-inline-actions"><h4 class="admin-clients-template-section-title">' + escapeHtml(String(field.label || 'Liste')) + '</h4>' +
            (canAdd ? '<button type="button" class="admin-clients-page-btn" data-contract-repeater-action="add" data-contract-repeater-path="' + escapeHtml(JSON.stringify(path)) + '">Hinzufügen</button>' : '') + '</div>' +
            (bulletList ? '<ul style="margin:0;padding-left:1.4rem;">' + itemsHtml + '</ul>' : itemsHtml) +
            (!itemsHtml ? '<p class="admin-clients-help">Noch keine Einträge vorhanden.</p>' : '') + '</section>';
    }

    function renderContractChoiceControl(field, path, options, value) {
        var encodedPath = escapeHtml(JSON.stringify(path));
        var type = String(field.type || '').toLowerCase();
        if (type === 'select') {
            return '<select class="admin-clients-input" data-contract-field-path="' + encodedPath + '">' +
                '<option value="">Bitte wählen</option>' + options.map(function (option) {
                    var text = String(option);
                    return '<option value="' + escapeHtml(text) + '"' + (String(value || '') === text ? ' selected' : '') + '>' + escapeHtml(text) + '</option>';
                }).join('') + '</select>';
        }
        var selected = Array.isArray(value) ? value.map(String) : (value == null ? [] : [String(value)]);
        var inputType = type === 'radio' ? 'radio' : 'checkbox';
        return '<div class="admin-clients-choice-group">' + options.map(function (option) {
            var text = String(option);
            return '<label class="admin-clients-choice-row"><input type="' + inputType + '" data-contract-field-path="' + encodedPath + '" data-contract-choice-type="' + type + '" value="' + escapeHtml(text) + '"' + (selected.indexOf(text) >= 0 ? ' checked' : '') + ' /><span>' + escapeHtml(text) + '</span></label>';
        }).join('') + '</div>';
    }

    function updateContractFieldValue(element) {
        var path = decodeContractPath(element.getAttribute('data-contract-field-path'));
        var choiceType = String(element.getAttribute('data-contract-choice-type') || '');
        var fieldType = String(element.getAttribute('data-contract-field-type') || '');
        if (fieldType === 'boolean') {
            setContractValueAt(path, !!element.checked);
        } else if (choiceType === 'checkbox_multiple') {
            var container = document.getElementById('contractTemplateFields');
            var selected = [];
            if (container) container.querySelectorAll('[data-contract-field-path]').forEach(function (candidate) {
                if (candidate !== element && JSON.stringify(decodeContractPath(candidate.getAttribute('data-contract-field-path'))) !== JSON.stringify(path)) return;
                if (candidate === element || candidate.getAttribute('data-contract-choice-type') === 'checkbox_multiple') {
                    if (candidate.checked) selected.push(String(candidate.value || ''));
                }
            });
            setContractValueAt(path, selected);
        } else if (choiceType === 'checkbox_single') {
            setContractValueAt(path, element.checked ? String(element.value || '') : '');
        } else {
            setContractValueAt(path, element.value);
        }
        var changedKey = String(path[path.length - 1] || '');
        if (fieldType === 'boolean' || changedKey.endsWith('__enabled') || contractFieldControlsVisibility(changedKey)) {
            renderContractTemplateFields();
        }
    }

    function contractFieldControlsVisibility(fieldKey) {
        var template = selectedContractTemplate();
        return schemaContainsVisibilityController(Array.isArray(template && template.schemaJson) ? template.schemaJson : [], fieldKey);
    }

    function schemaContainsVisibilityController(schema, fieldKey) {
        return schema.some(function (item) {
            if (!item || typeof item !== 'object') return false;
            if (String(item.visibility_field_key || '') === String(fieldKey)) return true;
            return Array.isArray(item.items) && schemaContainsVisibilityController(item.items, fieldKey);
        }) || selectedTemplateHasOptionalSectionKey(schema, fieldKey);
    }

    function selectedTemplateHasOptionalSectionKey(schema, fieldKey) {
        return schema.some(function (item) {
            if (!item || typeof item !== 'object') return false;
            if (item.optional && String(item.field_key || '') === String(fieldKey)) return true;
            return Array.isArray(item.items) && selectedTemplateHasOptionalSectionKey(item.items, fieldKey);
        });
    }

    function contractSchemaItemIsVisible(item, parentPath) {
        var key = trim(String(item.visibility_field_key || ''));
        if (key === '') return true;
        var controlPath = parentPath.concat([key]);
        var value = contractValueAt(controlPath);
        return schemaConditionsSatisfied([{ field_key: key, operator: item.visibility_operator || 'equals', value: item.visibility_value || '' }], contractContextAt(parentPath));
    }

    function contractContextAt(path) {
        if (path.length === 0) return state.contractTemplateValues;
        var value = contractValueAt(path);
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }

    function bindContractRepeaterDragAndDrop(container) {
        container.querySelectorAll('[data-contract-repeater-drag-path]').forEach(function (handle) {
            handle.addEventListener('dragstart', function (event) {
                if (!event.dataTransfer) return;
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', JSON.stringify({
                    path: decodeContractPath(handle.getAttribute('data-contract-repeater-drag-path')),
                    index: parseInt(String(handle.getAttribute('data-contract-row-index') || ''), 10),
                }));
                var row = handle.closest('[data-contract-repeater-row-path]');
                if (row) row.classList.add('is-dragging');
            });
            handle.addEventListener('dragend', function () {
                var row = handle.closest('[data-contract-repeater-row-path]');
                if (row) row.classList.remove('is-dragging');
            });
        });
        container.querySelectorAll('[data-contract-repeater-row-path]').forEach(function (row) {
            row.addEventListener('dragover', function (event) {
                event.preventDefault();
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            });
            row.addEventListener('drop', function (event) {
                event.preventDefault();
                if (!event.dataTransfer) return;
                try {
                    var source = JSON.parse(event.dataTransfer.getData('text/plain') || '{}');
                    var path = decodeContractPath(row.getAttribute('data-contract-repeater-row-path'));
                    if (JSON.stringify(source.path) !== JSON.stringify(path)) return;
                    var rows = contractValueAt(path);
                    if (!Array.isArray(rows)) return;
                    moveArrayItem(rows, Number(source.index), parseInt(String(row.getAttribute('data-contract-row-index') || ''), 10));
                    setContractValueAt(path, rows);
                    renderContractTemplateFields();
                } catch (_error) {
                    return;
                }
            });
        });
    }

    function moveArrayItem(items, sourceIndex, targetIndex) {
        if (!Array.isArray(items) || !Number.isInteger(sourceIndex) || !Number.isInteger(targetIndex)) return false;
        if (sourceIndex === targetIndex || sourceIndex < 0 || sourceIndex >= items.length || targetIndex < 0 || targetIndex >= items.length) return false;
        var moved = items.splice(sourceIndex, 1)[0];
        items.splice(targetIndex, 0, moved);
        return true;
    }

    function handleContractRepeaterAction(button) {
        var path = decodeContractPath(button.getAttribute('data-contract-repeater-path'));
        var rows = contractValueAt(path);
        if (!Array.isArray(rows)) rows = [];
        if (button.getAttribute('data-contract-repeater-action') === 'add') {
            rows.push({});
        } else {
            var index = parseInt(button.getAttribute('data-contract-row-index'), 10);
            if (Number.isFinite(index) && rows[index]) rows.splice(index, 1);
        }
        setContractValueAt(path, rows);
        renderContractTemplateFields();
    }

    function decodeContractPath(raw) {
        try {
            var parsed = JSON.parse(String(raw || '[]'));
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function contractValueAt(path) {
        var current = state.contractTemplateValues;
        for (var i = 0; i < path.length; i += 1) {
            if (current === null || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, path[i])) return undefined;
            current = current[path[i]];
        }
        return current;
    }

    function setContractValueAt(path, value) {
        if (path.length === 0) return;
        var current = state.contractTemplateValues;
        for (var i = 0; i < path.length - 1; i += 1) {
            var part = path[i];
            var nextPart = path[i + 1];
            if (!current[part] || typeof current[part] !== 'object') current[part] = typeof nextPart === 'number' ? [] : {};
            current = current[part];
        }
        current[path[path.length - 1]] = value;
    }

    function cloneTemplateDefaultItems(items) {
        if (!Array.isArray(items)) return [];
        return items.map(function (item) {
            return item && typeof item === 'object' && !Array.isArray(item) ? JSON.parse(JSON.stringify(item)) : {};
        });
    }

    function toContractInputValue(type, value) {
        if (type === 'number') return value == null ? '' : String(value).replace('.', ',');
        if (type === 'date' && Number.isFinite(Number(value)) && Number(value) > 1000000000) {
            return new Date(Number(value) * 1000).toISOString().slice(0, 10);
        }
        return value == null ? '' : String(value);
    }

    function interpolateContractTemplateText(content, values) {
        return String(content || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, function (match, key) {
            var value = values[key];
            return Array.isArray(value) ? value.map(String).join(', ') : (value == null ? '' : String(value));
        });
    }

    function updateContractPreviewFromBuilder() {
        var preview = document.getElementById('contractPreview');
        if (!preview) return;
        preview.value = buildContractTextFromBuilder();
    }

    function buildContractTextFromBuilder() {
        var title = trim(getValue('contractTitle')) || 'Website-Erstellungs-, Hosting- und Verwaltungsvertrag';
        var startDate = formatDateGerman(getValue('contractStartDate'));
        var endDate = formatDateGerman(getValue('contractEndDate'));
        var clientName = trim(getValue('contractClientName')) || 'Auftragnehmer';
        var clientOwner = trim(getValue('contractClientOwner')) || 'Inhaber';
        var clientAddress = trim(getRawValue('contractClientAddress')) || '-';
        var services = parseContractServicesList(getRawValue('contractServicesList'));
        var setupFee = formatCurrencyNumber(getValue('contractSetupFee'));
        var monthlyFee = formatCurrencyNumber(getValue('contractMonthlyFee'));
        var setupFeeNumeric = parseNumberLocale(getValue('contractSetupFee'));
        var nowDate = formatDateGerman(new Date().toISOString().slice(0, 10));
        var paymentSettings = cfg.payment_settings && typeof cfg.payment_settings === 'object' ? cfg.payment_settings : {};
        var bankDataName = trim(String(paymentSettings.bank_data_name || ''));
        var bankDataIban = trim(String(paymentSettings.bank_data_iban || ''));
        var bankDataBic = trim(String(paymentSettings.bank_data_bic || ''));

        var setupFeeSentence = setupFeeNumeric > 0
            ? ('Für die Erstellung, Einrichtung und Inbetriebnahme der Website wird bei Vertragsbeginn eine einmalige Einrichtungsgebühr in Höhe von ' + setupFee + ' € fällig.\n')
            : '';
        var setupFeeDueSentence = setupFeeNumeric > 0
            ? 'Die Einrichtungsgebühr ist mit Vertragsschluss und Rechnungsstellung fällig.\n'
            : '';
        var paymentDataLines = [
            'Zahlungsdaten:',
            bankDataName,
            bankDataIban !== '' ? ('IBAN: ' + bankDataIban) : '',
            bankDataBic !== '' ? ('BIC: ' + bankDataBic) : '',
        ].filter(function (line) {
            return trim(String(line || '')) !== '';
        }).join('\n');

        return '' +
            title + '\n' +
            'zwischen\n' +
            'Henz Software Solutions\n' +
            'Inhaber Christoph Henz, Sitz in\n' +
            'Güterberg 30a\n' +
            '63739 Aschaffenburg - nachfolgend "Auftragnehmer" -\n' +
            'und\n' +
            clientName + '\n' +
            clientOwner + ', Sitz in\n' +
            clientAddress + '\n' +
            '- nachfolgend "Auftraggeber" -\n\n' +
            'wird folgender Vertrag geschlossen:\n\n' +
            'Präambel\n' +
            'Der Auftraggeber und der Auftragnehmer haben einen umfassenden Hostingvertrag geschlossen, dessen Vertragszweck es ist, für den Auftraggeber eine Webpräsenz zu erstellen. Zur Förderung dieses Vertragszweckes wird der Auftragnehmer die offizielle Website des Auftraggebers für den deutschen Raum betreiben.\n\n' +
            '§ 1 Vertragsgegenstand\n' +
            'Der Auftraggeber entwickelt, betreibt und verwaltet für den Auftragnehmer eine individuelle Internetpräsenz einschließlich der dafür notwendigen technischen Infrastruktur.\n' +
            'Die Leistungen umfassen insbesondere:\n' +
            services.map(function (item) { return '• ' + item; }).join('\n') + '\n' +
            'Der konkrete Funktionsumfang ergibt sich aus der jeweils bereitgestellten Version der Software.\n\n' +
            '§ 2 Vertragslaufzeit\n' +
            'Der Vertrag wird befristet geschlossen.\n' +
            'Die Vertragslaufzeit beginnt am ' + startDate + ' und endet automatisch am ' + endDate + ', ohne dass es einer Kündigung bedarf.\n' +
            'Eine Verlängerung bedarf einer schriftlichen Vereinbarung beider Vertragsparteien.\n\n' +
            '§ 3 Eigentums- und Nutzungsrechte\n' +
            'Die vollständigen Eigentums-, Urheber- und Verwertungsrechte an der entwickelten Software, demQuellcode, dem Design, den Datenbanken, den Backend-Systemen sowie sämtlichen technischen Komponenten verbleiben ausschließlich beim Auftraggeber.\n' +
            'Dies gilt ebenfalls für\n' +
            '• die registrierten Domains (URLs),\n' +
            '• sämtliche Subdomains,\n' +
            '• Hostingkonten,\n' +
            '• Datenbanken,\n' +
            '• Verwaltungssoftware\n' +
            '• Backend-Systeme\n' +
            '• Schnittstellen\n' +
            '• Serverkonfigurationen.\n' +
            'Der Auftragnehmer erhält ausschließlich ein einfaches, nicht übertragbares Nutzungsrecht für die Dauer dieses Vertrages.\n' +
            'Nach Vertragsende endet das Nutzungsrecht automatisch.\n' +
            'Ein Anspruch auf Herausgabe des Quellcodes, der Verwaltungssoftware oder der technischen Infrastruktur besteht nicht.\n\n' +
            '§ 4 Leistungen des Auftraggebers\n' +
            'Der Auftraggeber verpflichtet sich während der Vertragslaufzeit zur Bereitstellung folgender Leistungen:\n\n' +
            'Technischer Betrieb\n' +
            '• Hosting der Website\n' +
            '• Verwaltung der Domain(s)\n' +
            '• Bereitstellung der Serverinfrastruktur\n' +
            '• Datenbanksicherung\n' +
            '• Überwachung der technischen Erreichbarkeit\n' +
            'Wartung\n' +
            '• Installation notwendinger Sicherheitsupdates\n' +
            '• Fehlerbehebungen\n' +
            '• Pflege der eingesetzten Softwarekomponenten\n' +
            '• Sicherstellung der Funktionsfähigkeit der Website nach bestem Wissen und Gewissen\n' +
            'Inhaltsverwaltung\n' +
            'Der Auftraggeber übernimmt auf Wunsch des Auftragnehmers die regelmäßige Aktualisierung folgender Inhalte:\n' +
            '• Artikel\n' +
            '• Speisekarte\n' +
            '• Bilder\n' +
            '• Medien\n' +
            '• Öffnungszeiten\n' +
            '• sonstige veröffentlichte Inhalte\n' +
            'Die hierfür erforderlichen Informationen werden vom Auftragnehmer rechtzeitig bereitgestellt.\n' +
            '§ 5 Rechtliche Angaben\n' +
            'Der Auftraggeber verpflichtet sich, die auf der Website erforderlichen rechtlichen Pflichtangaben (z. B. Impressum, Datenschutzerklärung oder vergleichbare gesetzlich vorgeschriebene Angaben) nach bestem Wissen und Gewissen aktuell zu halten.\n' +
            'Der Auftraggeber übernimmt jedoch keine Haftung für die inhaltliche Richtigkeit, Vollständigkeit oder Rechtmäßigkeit der vom Auftragnehmer bereitgestellten Informationen.\n' +
            'Für sämtliche Inhalte, insbesondere:\n' +
            '• Preise,\n' +
            '• Produktbeschreibung,\n' +
            '• Bilder,\n' +
            '• Videos,\n' +
            '• Grafiken,\n' +
            '• Texte,\n' +
            '• Marken,\n' +
            '• Urheberrechte,\n' +
            '• rechtliche Erklärungen,\n' +
            '• sonstige veröffentlichte Informationen,\n' +
            'trägt ausschließlich der Auftragnehmer die Verantwortung.\n' +
            'Der Auftragnehmer verpflichtet sich, Änderungen unverzüglich mitzuteilen.\n' +
            '§ 6 Pflichten des Auftragnehmers\n' +
            'Der Auftragnehmer verpflichtet sich,\n\n' +
            '• wahrheitsgemäße Inhalte bereitstellen,\n' +
            '• notwendige Änderungen rechtzeitig zu übermitteln,\n' +
            '• sämtliche gesetzlichen Vorgaben einhalten,\n' +
            '• Zugangsdaten vertraulich behandeln,\n' +
            '• keine rechtswidrigen Inhalte veröffentlichen zu lassen.\n' +
            '§ 7 Verfügbarkeit\n' +
            'Der Auftraggeber bemüht sich um eine möglichst hohe Verfügbarkeit der Website.\n' +
            'Geplante Wartungsarbeiten, Sicherheitsupdates oder unvorhersehbare technische Störungen können zu vorübergehenden Einschränkungen führen.\n' +
            'Ein Anspruch auf eine bestimmte Mindestverfügbarkeit besteht nicht, sofern keine gesonderte Service-Level-Vereinbarung geschlossen wurde.\n' +
            '§ 8 Datensicherung\n' +
            'Der Auftraggeber erstellt regelmäßige Sicherungen der Website und der Datenbank.\n' +
            'Eine Wiederherstellung kann nach technischem Aufwand erfolgen.\n' +
            'Eine Garantie auf die vollständige Wiederherstellung sämtlicher Daten besteht nicht.\n' +
            '§ 9 Haftung\n' +
            'Der Auftraggeber haftet ausschließlich für vorsätzlich oder grob fahrlässig verursachte Schäden.\n' +
            'Für mittelbare Schäden, entgangenen Gewinn, Betriebsunterbrechungen oder Datenverluste wird– soweit gesetzlich zulässig – keine Haftung übernommen.\n' +
            'Der Auftraggeber haftet insbesondere nicht für:\n' +
            '• falsche Inhalte,\n' +
            '• fehlerhafte Preisangaben,\n' +
            '• rechtswidrige Veröffentlichungen,\n' +
            '• Verstöße gegen Kennzeichnungs- oder Informationspflichten,\n' +
            '• Umsatzausfälle aufgrund höherer Gewalt oder technischer Störungen außerhalb seines Einflussbereiches.\n' +
            '§ 10 Vergütung\n' +
            setupFeeSentence +
            'Für das Hosting, die technische Verwaltung, Wartung sowie die Bereitstellung der im Vertrag beschriebenen Leistungen zahlt der Auftragnehmer eine monatliche Vergütung in Höhe von ' + monthlyFee + ' €.\n' +
            'Die monatliche Vergütung ist jeweils zum ersten Kalendertag eines Monats im Voraus zur Zahlung fällig.\n' +
            setupFeeDueSentence +
            'Gerät der Auftragnehmer mit einer fälligen Zahlung in Verzug, ist der Auftraggeber berechtigt, nach vorheriger Mahnung und angemessener Fristsetzung die bereitgestellten Leistungen bis zum vollständigen Zahlungsausgleich vorübergehend einzuschränken oder auszusetzen. Weitergehende gesetzliche Ansprüche bleiben hiervon unberührt.' +
            paymentDataLines + '\n' +
            '§ 11 Vertragsende\n' +
            'Mit Ablauf der Vertragslaufzeit endet das Nutzungsrecht des Auftragnehmers.\n' +
            'Der Auftraggeber ist berechtigt,\n' +
            '• die Website abzuschalten,\n' +
            '• das Hosting einzustellen,\n' +
            '• den Zugang zum Verwaltungsbereich zu sperren.\n' +
            'Die Domain verbleibt im Eigentum des Auftraggebers.\n' +
            'Ein Anspruch auf Übertragung der Domain oder der entwickelten Software besteht nicht.\n' +
            'Vom Auftragnehmer bereitgestellte Inhalte (z. B. Texte und Bilder), an denen dieser die erforderlichen Rechte besitzt, können ihm auf Wunsch in einem gängigen Format zur Verfügung gestellt werden. Ein Anspruch auf Herausgabe des Quellcodes, der Datenbankstruktur oder proprietärer Verwaltungssoftware besteht nicht.\n' +
            '§ 12 Vertraulichkeit\n' +
            'Beide Vertragsparteien verpflichten sich, sämtliche im Rahmen der Zusammenarbeit bekannt gewordenen vertraulichen Informationen auch nach Vertragsende geheim zu halten.\n\n' +
            '§ 13 Schlussbestimmungen\n' +
            'Änderungen und Ergänzungen dieses Vertrages bedürfen der Schriftform.\n' +
            'Sollten einzelne Bestimmungen dieses Vertrages ganz oder teilweise unwirksam sein oder werden, bleibt die Wirksamkeit der übrigen Bestimmungen hiervon unberührt.\n' +
            'Es gilt das Recht der Bundesrepublik Deutschland.\n' +
            'Gerichtsstand ist - soweit gesetzlich zulässig - der Sitz des Auftraggebers.\n\r';
    }

    function sanitizeContractTemplateValues(values, schema) {
        var source = values && typeof values === 'object' ? values : {};
        var result = {};
        (Array.isArray(schema) ? schema : []).forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            var type = String(item.type || '').toLowerCase();
            var key = trim(String(item.field_key || ''));
            if (item.optional && key !== '') {
                var activationKey = key + '__enabled';
                if (Object.prototype.hasOwnProperty.call(source, activationKey)) {
                    result[activationKey] = !!source[activationKey];
                }
            }
            if (type === 'static_text') return;
            if (type === 'letterhead' || type === 'page_break' || type === 'payment_data' || type === 'article_list' || type === 'menu_list') return;
            if (type === 'section' || type === 'group') {
                if (key !== '' && Object.prototype.hasOwnProperty.call(source, key)) result[key] = !!source[key];
                var childValues = sanitizeContractTemplateValues(source, Array.isArray(item.items) ? item.items : []);
                Object.keys(childValues).forEach(function (childKey) { result[childKey] = childValues[childKey]; });
                return;
            }
            if (key === '' || !Object.prototype.hasOwnProperty.call(source, key)) return;
            if (type === 'repeater' && Array.isArray(source[key])) {
                result[key] = source[key].map(function (row) {
                    return sanitizeContractTemplateValues(row, Array.isArray(item.items) ? item.items : []);
                });
                return;
            }
            result[key] = source[key];
        });
        return result;
    }

    function submitCreatedContract() {
        if (!state.selectedClientId) return;

        var projectId = parsePositiveInt(getValue('contractProjectId'), 0);
        var title = trim(getValue('contractTitle'));
        var template = selectedContractTemplate();

        if (projectId <= 0) {
            notify('warning', 'Bitte ein Projekt auswählen.');
            return;
        }
        if (!template) {
            notify('warning', 'Bitte eine Vertragsvorlage auswählen.');
            return;
        }

        clearContractTemplateErrors();
        var invalidControl = document.querySelector('#contractTemplateFields :invalid');
        if (invalidControl) {
            var invalidPath = String(invalidControl.getAttribute('data-contract-field-path') || '[]');
            applyContractTemplateErrors({ [contractErrorKeyFromPath(invalidPath)]: ['required field is missing'] });
            invalidControl.focus();
            if (invalidControl.reportValidity) invalidControl.reportValidity();
            return;
        }

        var payload = {
            project_id: projectId,
            title: title,
            template_id: Number(template.id),
            template_version_id: Number(template.currentVersionId),
            template_values: sanitizeContractTemplateValues(state.contractTemplateValues, Array.isArray(template.schemaJson) ? template.schemaJson : []),
        };

        fetch(apiUrl(cfg.api && cfg.api.contracts_create, state.selectedClientId), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 201 && result.status !== 200) {
                    var error = new Error(extractErrorMessage(result, 'Vertrag konnte nicht gespeichert werden.'));
                    error.validationErrors = result.json && result.json.errors ? result.json.errors : null;
                    throw error;
                }

                notify('success', 'Vertrag wurde aus der Vorlage erstellt.');
                window.adminCloseModal && window.adminCloseModal();
                return fetchClientContracts(state.selectedClientId).then(function () {
                    state.infoSubtab = 'contracts';
                    writeRecordUrl(false);
                    render();
                });
            })
            .catch(function (err) {
                if (err && err.validationErrors) {
                    applyContractTemplateErrors(err.validationErrors);
                    var fieldCount = Object.keys(err.validationErrors).length;
                    notify('error', 'Bitte ' + fieldCount + (fieldCount === 1 ? ' markiertes Feld' : ' markierte Felder') + ' korrigieren.');
                    return;
                }
                notify('error', err && err.message ? err.message : 'Vertrag konnte nicht erstellt werden.');
            });
    }

    function clearContractTemplateErrors() {
        var summary = document.getElementById('contractTemplateErrorSummary');
        if (summary) {
            summary.hidden = true;
            summary.innerHTML = '';
        }
        document.querySelectorAll('#contractTemplateFields [aria-invalid="true"]').forEach(function (control) {
            control.removeAttribute('aria-invalid');
            control.classList.remove('is-invalid');
        });
        document.querySelectorAll('#contractTemplateFields [data-contract-error]').forEach(function (node) {
            node.remove();
        });
    }

    function applyContractTemplateErrors(errors) {
        clearContractTemplateErrors();
        var template = selectedContractTemplate();
        var schema = template && Array.isArray(template.schemaJson) ? template.schemaJson : [];
        var summary = document.getElementById('contractTemplateErrorSummary');
        var items = [];
        var firstControl = null;

        Object.keys(errors || {}).forEach(function (rawKey) {
            var codes = Array.isArray(errors[rawKey]) ? errors[rawKey] : [errors[rawKey]];
            var key = String(rawKey || 'field').split('.').pop();
            var label = contractSchemaFieldLabel(schema, key) || key;
            var message = codes.map(contractValidationMessage).filter(Boolean).join(' ');
            items.push('<li><strong>' + escapeHtml(label) + ':</strong> ' + escapeHtml(message || 'Die Angabe ist ungültig.') + '</li>');

            var controls = [];
            document.querySelectorAll('#contractTemplateFields [data-contract-field-path]').forEach(function (control) {
                var path = decodeContractPath(control.getAttribute('data-contract-field-path'));
                if (path.length > 0 && String(path[path.length - 1]) === key) controls.push(control);
                else if (path.length > 0 && String(path[0]) === key) controls.push(control);
            });
            controls.forEach(function (control) {
                control.setAttribute('aria-invalid', 'true');
                control.classList.add('is-invalid');
                if (!firstControl) firstControl = control;
                var container = control.closest('.admin-clients-template-field') || control.parentElement;
                if (container && !container.querySelector('[data-contract-error="' + cssEscape(key) + '"]')) {
                    var fieldError = document.createElement('div');
                    fieldError.className = 'admin-clients-field-error';
                    fieldError.setAttribute('data-contract-error', key);
                    fieldError.textContent = message || 'Die Angabe ist ungültig.';
                    container.appendChild(fieldError);
                }
            });
        });

        if (summary) {
            summary.innerHTML = '<strong>Bitte folgende Angaben prüfen:</strong><ul>' + items.join('') + '</ul>';
            summary.hidden = items.length === 0;
        }
        if (firstControl) {
            firstControl.focus();
            if (firstControl.scrollIntoView) firstControl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    function contractErrorKeyFromPath(rawPath) {
        var path = decodeContractPath(rawPath);
        return path.length > 0 ? String(path[path.length - 1] || 'field') : 'field';
    }

    function contractSchemaFieldLabel(schema, fieldKey) {
        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;
            if (String(item.field_key || '') === fieldKey) return trim(String(item.label || fieldKey));
            var nested = contractSchemaFieldLabel(Array.isArray(item.items) ? item.items : [], fieldKey);
            if (nested) return nested;
        }
        return '';
    }

    function contractValidationMessage(code) {
        var value = trim(String(code || ''));
        var normalized = value.toLowerCase();
        if (normalized.indexOf('required field is missing') >= 0 || normalized === 'required') return 'Dieses Pflichtfeld fehlt.';
        if (normalized.indexOf('invalid date format') >= 0 || normalized.indexOf('invalid date value') >= 0) return 'Bitte ein gültiges Datum eingeben.';
        if (normalized.indexOf('must be numeric') >= 0) return 'Bitte eine Zahl eingeben.';
        if (normalized.indexOf('must not be empty') >= 0) return 'Das Feld darf nicht leer sein.';
        if (normalized.indexOf('field is not part of schema_json') >= 0) return 'Dieses Feld gehört nicht zur aktuellen Vorlage. Bitte neu laden.';
        if (normalized.indexOf('must contain at least') >= 0) return 'Die erforderliche Mindestanzahl ist noch nicht erreicht.';
        if (normalized.indexOf('must contain at most') >= 0) return 'Es sind zu viele Einträge vorhanden.';
        if (normalized.indexOf('item ') === 0) return value.replace(/^item /i, 'Eintrag ').replace('required field is missing', 'Pflichtfeld fehlt');
        return value;
    }

    function openUploadContractModal() {
        if (!canManage || !state.selectedClientId) return;

        var projectOptions = activeProjectOptionsHtml();
        if (projectOptions === '') {
            notify('warning', 'Es sind keine aktiven Projekte für diesen Client vorhanden.');
            return;
        }

        var today = new Date().toISOString().slice(0, 10);
        var oneYearLater = new Date(Date.now() + (365 * 24 * 60 * 60 * 1000)).toISOString().slice(0, 10);

        var body = '' +
            '<section class="admin-clients-attachments" data-contract-upload>' +
            '  <p class="admin-clients-help">PDF oder Word-Datei auswählen und als Vertrag zum Projekt speichern.</p>' +
            '  <div class="admin-clients-form-grid">' +
            '    <div><label class="admin-clients-label" for="contractUploadProjectId">Projekt</label><select id="contractUploadProjectId" class="admin-clients-input">' + projectOptions + '</select></div>' +
            '    <div><label class="admin-clients-label" for="contractUploadTitle">Titel (optional)</label><input id="contractUploadTitle" class="admin-clients-input" type="text" value="" /></div>' +
            '    <div><label class="admin-clients-label" for="contractUploadStartDate">Beginn</label><input id="contractUploadStartDate" class="admin-clients-input" type="date" value="' + today + '" /></div>' +
            '    <div><label class="admin-clients-label" for="contractUploadEndDate">Ende</label><input id="contractUploadEndDate" class="admin-clients-input" type="date" value="' + oneYearLater + '" /></div>' +
            '  </div>' +
            '  <div style="margin-top:0.75rem;">' +
            '    <label class="admin-clients-label" for="contractUploadFile">Datei</label>' +
            '    <input id="contractUploadFile" class="admin-clients-input" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />' +
            '  </div>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Vertrag hochladen', body, {
            type: 'form',
            modalClass: 'admin-modal--preview',
            buttons: [
                { label: 'Hochladen', variant: 'primary', onClick: submitUploadedContract },
                { label: 'Abbrechen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });
    }

    function submitUploadedContract() {
        if (!state.selectedClientId) return;

        var projectId = parsePositiveInt(getValue('contractUploadProjectId'), 0);
        var title = trim(getValue('contractUploadTitle'));
        var startDate = trim(getValue('contractUploadStartDate'));
        var endDate = trim(getValue('contractUploadEndDate'));
        var fileNode = document.getElementById('contractUploadFile');
        var file = fileNode && fileNode.files && fileNode.files[0] ? fileNode.files[0] : null;

        if (projectId <= 0) {
            notify('warning', 'Bitte ein Projekt auswählen.');
            return;
        }
        if (startDate === '') {
            notify('warning', 'Bitte ein Startdatum setzen.');
            return;
        }
        if (!file) {
            notify('warning', 'Bitte eine Vertragsdatei auswählen.');
            return;
        }

        var formData = new FormData();
        formData.append('project_id', String(projectId));
        formData.append('title', title);
        formData.append('start_date', startDate);
        formData.append('end_date', endDate);
        formData.append('contract_file', file);

        fetch(apiUrl(cfg.api && cfg.api.contracts_upload, state.selectedClientId), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json' },
            body: formData,
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 201 && result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Vertrag konnte nicht hochgeladen werden.'));
                }

                notify('success', 'Vertrag wurde hochgeladen.');
                window.adminCloseModal && window.adminCloseModal();
                return fetchClientContracts(state.selectedClientId).then(function () {
                    state.infoSubtab = 'contracts';
                    writeRecordUrl(false);
                    render();
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Vertrag konnte nicht hochgeladen werden.');
            });
    }

    function openContractTextModal(contractId) {
        var item = findContractById(contractId);
        if (!item) return;
        var text = trim(String(item.full_text || ''));
        if (text === '') {
            notify('warning', 'Für diesen Vertrag ist kein Text verfügbar.');
            return;
        }

        var body = '' +
            '<section class="admin-clients-attachments" data-contract-text-preview>' +
            '  <div class="admin-clients-help">' + escapeHtml(String(item.title || ('Vertrag #' + contractId))) + '</div>' +
            '  <textarea class="admin-clients-textarea" rows="24" readonly>' + escapeHtml(text) + '</textarea>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Vertrag ansehen', body, {
            type: 'form',
            modalClass: 'admin-modal--preview',
            buttons: [
                { label: 'Schließen', variant: 'primary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });
    }

    function openContractPdfPreview(url, downloadUrl, contractLabel) {
        var previewUrl = trim(String(url || ''));
        var safeDownloadUrl = trim(String(downloadUrl || ''));
        var label = trim(String(contractLabel || '-'));

        if (previewUrl === '' && safeDownloadUrl !== '') {
            previewUrl = withInlineDisposition(safeDownloadUrl);
        }

        if (previewUrl === '' && safeDownloadUrl === '') {
            notify('warning', 'PDF-Vorschau ist nicht verfügbar.');
            return;
        }

        var candidates = [];
        if (previewUrl !== '') candidates.push(previewUrl);
        if (safeDownloadUrl !== '') {
            var inlineFromDownload = withInlineDisposition(safeDownloadUrl);
            if (inlineFromDownload !== '' && !inArray(inlineFromDownload, candidates)) {
                candidates.push(inlineFromDownload);
            }
            if (!inArray(safeDownloadUrl, candidates)) {
                candidates.push(safeDownloadUrl);
            }
        }

        var tryFetch = function (index) {
            if (index >= candidates.length) {
                if (safeDownloadUrl !== '') {
                    window.open(safeDownloadUrl, '_blank', 'noopener');
                    notify('warning', 'PDF-Vorschau konnte nicht eingebettet werden. Vertrag wurde in neuem Tab geöffnet.');
                    return;
                }

                notify('error', 'PDF-Vorschau konnte nicht geladen werden.');
                return;
            }

            return fetch(candidates[index], {
                method: 'GET',
                credentials: 'include',
                headers: { Accept: 'application/pdf,application/octet-stream' },
            })
                .then(function (response) {
                    if (!response.ok) {
                        throw new Error('preview_fetch_failed_' + response.status);
                    }
                    return response.blob();
                })
                .catch(function () {
                    return tryFetch(index + 1);
                });
        };

        tryFetch(0)
            .then(function (blob) {
                if (!(blob instanceof Blob)) {
                    return;
                }

                var objectUrl = URL.createObjectURL(blob);
                window.setTimeout(function () {
                    URL.revokeObjectURL(objectUrl);
                }, 5 * 60 * 1000);

                var body = '' +
                    '<section class="admin-clients-attachments" data-contract-pdf-preview>' +
                    '  <div class="admin-clients-help">' + escapeHtml(label) + '</div>' +
                    '  <div style="height:min(80vh,900px); border:1px solid #ddd; border-radius:8px; overflow:hidden; background:#fff;">' +
                    '    <iframe src="' + escapeHtml(objectUrl) + '" title="Vertrags-PDF" style="width:100%; height:100%; border:0; background:#fff;"></iframe>' +
                    '  </div>' +
                    '</section>';

                window.adminOpenModal && window.adminOpenModal('Vertrag ansehen', body, {
                    type: 'form',
                    modalClass: 'admin-modal--preview',
                    buttons: [
                        {
                            label: 'Download',
                            variant: 'secondary',
                            onClick: function () {
                                if (safeDownloadUrl !== '') {
                                    downloadContractFile(0, safeDownloadUrl);
                                }
                            }
                        },
                        {
                            label: 'Schließen',
                            variant: 'primary',
                            onClick: function () {
                                URL.revokeObjectURL(objectUrl);
                                window.adminCloseModal && window.adminCloseModal();
                            }
                        },
                    ],
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'PDF-Vorschau ist nicht verfügbar.');
            });
    }

    function toggleContractActive(contractId, shouldBeActive) {
        if (!state.selectedClientId || !canManage) return;

        fetch(apiUrl(cfg.api && cfg.api.contract_update, {
            id: state.selectedClientId,
            contract_id: contractId,
        }), {
            method: 'PATCH',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ is_active: shouldBeActive ? '1' : '0' }),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Status konnte nicht aktualisiert werden.'));
                }

                notify('success', shouldBeActive ? 'Vertrag aktiviert.' : 'Vertrag deaktiviert.');
                return fetchClientContracts(state.selectedClientId).then(function () {
                    state.infoSubtab = 'contracts';
                    writeRecordUrl(false);
                    render();
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Status konnte nicht aktualisiert werden.');
            });
    }

    function downloadContractFile(contractId, url) {
        fetch(url, {
            method: 'GET',
            credentials: 'include',
            headers: { Accept: 'application/octet-stream' },
        })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error('Vertrag konnte nicht heruntergeladen werden.');
                }

                var disposition = String(response.headers.get('Content-Disposition') || '');
                var fallbackName = contractId > 0 ? ('vertrag-' + contractId + '.bin') : 'vertrag.pdf';
                var fileName = extractDownloadFileName(disposition, fallbackName);

                return response.blob().then(function (blob) {
                    var objectUrl = URL.createObjectURL(blob);
                    var anchor = document.createElement('a');
                    anchor.href = objectUrl;
                    anchor.download = fileName;
                    anchor.style.display = 'none';
                    document.body.appendChild(anchor);
                    anchor.click();
                    document.body.removeChild(anchor);
                    window.setTimeout(function () {
                        URL.revokeObjectURL(objectUrl);
                    }, 1000);
                    notify('success', 'Vertrag wurde heruntergeladen.');
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Vertrag konnte nicht heruntergeladen werden.');
            });
    }

    function activeProjectOptionsHtml() {
        var projects = (Array.isArray(state.projects) ? state.projects : []).filter(isProjectActive);
        return projects.map(function (project) {
            var projectId = parsePositiveInt(project && project.id, 0);
            var projectName = String(project && project.name ? project.name : ('Projekt #' + projectId));
            return '<option value="' + projectId + '">' + escapeHtml(projectName) + '</option>';
        }).join('');
    }

    function findContractById(contractId) {
        var id = parsePositiveInt(contractId, 0);
        if (id <= 0) return null;
        var contracts = Array.isArray(state.contracts) ? state.contracts : [];
        for (var i = 0; i < contracts.length; i += 1) {
            if (parsePositiveInt(contracts[i] && contracts[i].id, 0) === id) {
                return contracts[i];
            }
        }
        return null;
    }

    function parseContractServicesList(raw) {
        return String(raw || '')
            .split('\n')
            .map(function (line) { return trim(line); })
            .filter(Boolean);
    }

    function formatDateGerman(value) {
        var text = trim(String(value || ''));
        if (text === '') return '-';
        var date = new Date(text + 'T00:00:00');
        if (Number.isNaN(date.getTime())) return text;
        return date.toLocaleDateString('de-DE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
    }

    function formatCurrencyNumber(value) {
        var n = Number(String(value || '0').replace(',', '.'));
        if (!Number.isFinite(n)) n = 0;
        return n.toFixed(2).replace('.', ',');
    }

    function parseNumberLocale(value) {
        var n = Number(String(value || '0').replace(',', '.'));
        return Number.isFinite(n) ? n : 0;
    }

    function fetchLatestTemplates() {
        if (state.templatesLoaded) return Promise.resolve();

        return fetch(apiUrl(cfg.api && cfg.api.contract_templates), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) throw new Error(extractErrorMessage(result, 'Vertragsvorlagen konnten nicht geladen werden.'));
                var rows = result.json && result.json.data && result.json.data.templates;
                state.templates = Array.isArray(rows) ? rows.filter(function (template) {
                    return Number(template.id) > 0 && Number(template.currentVersionId) > 0;
                }) : [];
                state.templatesLoaded = true;
                if (!state.selectedTemplateId && state.templates.length > 0) {
                    state.selectedTemplateId = state.templates[0].id;
                }
                resetRenderedFormState();
            })
            .catch(function () {
                state.templates = [];
                state.templatesLoaded = true;
            });
    }

    function saveClient() {
        if (!canManage || !state.selectedClientId) return;

        var payload = {
            company_name: getValue('clientCompanyName'),
            name: getValue('clientName'),
            email: getValue('clientEmail'),
            phone: getValue('clientPhone'),
            address: getRawValue('clientAddress'),
        };

        fetch(apiUrl(cfg.api && cfg.api.update, state.selectedClientId), {
            method: 'PATCH',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(result.json && result.json.message ? result.json.message : 'Fehler beim Speichern');
                }
                state.selectedClient = result.json && result.json.data ? result.json.data.client : state.selectedClient;
                notify('success', 'Clientdaten gespeichert.');
            })
            .catch(function (err) {
                notify('error', '{' + (err && err.message ? err.message : 'Fehler') + '}');
            });
    }

    function openCreateInvoiceModal() {
        if (!state.selectedClientId) return;

        var projects = Array.isArray(state.projects) ? state.projects : [];
        if (projects.length === 0) {
            notify('warning', 'Es sind keine Projekte für diesen Client vorhanden.');
            return;
        }

        var projectOptions = projects.map(function (project) {
            var projectId = parsePositiveInt(project && project.id, 0);
            return '<option value="' + projectId + '">' + escapeHtml(String(project && project.name ? project.name : ('Projekt #' + projectId))) + '</option>';
        }).join('');

        var today = new Date();
        var invoiceDateDefault = today.toISOString().slice(0, 10);
        var dueDateDefault = invoiceDateDefault;

        var body = '' +
            '<section class="admin-clients-attachments">' +
            '  <p class="admin-clients-help">Projekt und optional Vertrag waehlen, Positionen erfassen und Rabatt setzen.</p>' +
            '  <div class="admin-clients-form-grid">' +
            '    <div><label class="admin-clients-label" for="clientInvoiceProjectId">Projekt</label><select id="clientInvoiceProjectId" class="admin-clients-input">' + projectOptions + '</select></div>' +
            '    <div><label class="admin-clients-label" for="clientInvoiceContractId">Vertrag (optional)</label><select id="clientInvoiceContractId" class="admin-clients-input"></select></div>' +
            '    <div><label class="admin-clients-label" for="clientInvoiceDate">Rechnungsdatum</label><input id="clientInvoiceDate" class="admin-clients-input" type="date" value="' + invoiceDateDefault + '" /></div>' +
            '    <div><label class="admin-clients-label" for="clientInvoiceDueDate">Fälligkeitsdatum</label><input id="clientInvoiceDueDate" class="admin-clients-input" type="date" value="' + dueDateDefault + '" /></div>' +
            '    <div><label class="admin-clients-label" for="clientInvoiceDiscount">Rabatt (EUR)</label><input id="clientInvoiceDiscount" class="admin-clients-input" type="number" min="0" step="0.01" value="0" /></div>' +
            '  </div>' +
            '  <div style="margin-top:0.85rem;">' +
            '    <div class="admin-clients-inline-actions" style="margin-bottom:0.55rem;">' +
            '      <strong>Positionen</strong>' +
            '      <button type="button" class="admin-clients-page-btn" id="clientInvoiceAddItem">Position hinzufügen</button>' +
            '    </div>' +
            '    <div id="clientInvoiceItems"></div>' +
            '  </div>' +
            '  <div class="admin-clients-meta" id="clientInvoiceTotals" style="margin-top:0.75rem;"></div>' +
            '</section>';

        window.adminOpenModal && window.adminOpenModal('Rechnung erstellen', body, {
            type: 'form',
            modalClass: 'admin-modal--preview',
            buttons: [
                { label: 'Erstellen', variant: 'primary', onClick: createClientInvoice },
                { label: 'Abbrechen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });

        renderInvoiceItemRows([{ description: '', quantity: '1', unit_price: '' }]);
        refreshInvoiceContractOptions();
        updateInvoiceTotals();

        var projectSelect = document.getElementById('clientInvoiceProjectId');
        if (projectSelect) {
            projectSelect.addEventListener('change', function () {
                refreshInvoiceContractOptions();
            });
        }

        var contractSelect = document.getElementById('clientInvoiceContractId');
        if (contractSelect) {
            contractSelect.addEventListener('change', function () {
                applyInvoiceItemsFromSelectedContract();
            });
        }

        var addItemBtn = document.getElementById('clientInvoiceAddItem');
        if (addItemBtn) {
            addItemBtn.addEventListener('click', function () {
                var items = collectInvoiceItemsFromDom();
                items.push({ description: '', quantity: '1', unit_price: '' });
                renderInvoiceItemRows(items);
                updateInvoiceTotals();
            });
        }

        var itemsHost = document.getElementById('clientInvoiceItems');
        if (itemsHost) {
            itemsHost.addEventListener('click', function (event) {
                var target = event.target;
                var removeBtn = target && target.closest ? target.closest('[data-remove-item]') : null;
                if (!removeBtn) return;

                var index = parsePositiveInt(removeBtn.getAttribute('data-remove-item'), 0) - 1;
                var items = collectInvoiceItemsFromDom();
                if (index >= 0 && index < items.length) {
                    items.splice(index, 1);
                }
                if (items.length === 0) {
                    items.push({ description: '', quantity: '1', unit_price: '' });
                }
                renderInvoiceItemRows(items);
                updateInvoiceTotals();
            });

            itemsHost.addEventListener('input', function () {
                updateInvoiceTotals();
            });
        }

        var discountInput = document.getElementById('clientInvoiceDiscount');
        if (discountInput) {
            discountInput.addEventListener('input', function () {
                updateInvoiceTotals();
            });
        }
    }

    function refreshInvoiceContractOptions() {
        var projectId = parsePositiveInt(getValue('clientInvoiceProjectId'), 0);
        var contractSelect = document.getElementById('clientInvoiceContractId');
        if (!contractSelect) return;

        var project = findProjectById(projectId);
        var allContracts = Array.isArray(state.contracts) ? state.contracts : [];
        var contracts = allContracts.filter(function (contract) {
            var contractProjectId = parsePositiveInt(contract && contract.project_id, 0);
            var isActive = !(contract && Object.prototype.hasOwnProperty.call(contract, 'is_active')) || !!contract.is_active;
            return contractProjectId === projectId && isActive;
        });

        if (contracts.length === 0) {
            contracts = project && Array.isArray(project.contracts) ? project.contracts.filter(function (contract) {
                var isActive = !(contract && Object.prototype.hasOwnProperty.call(contract, 'is_active')) || !!contract.is_active;
                return isActive;
            }) : [];
        }

        var options = '<option value="">Kein Vertrag</option>';
        options += contracts.map(function (contract) {
            var start = contract && contract.start_date ? String(contract.start_date) : '-';
            var end = contract && contract.end_date ? String(contract.end_date) : '-';
            var contractId = parsePositiveInt(contract && contract.id, 0);
            var title = trim(String(contract && contract.title ? contract.title : ''));
            var label = title !== '' ? title : ('Vertrag #' + contractId);
            var setupFee = Number(contract && contract.setup_fee ? contract.setup_fee : 0);
            var monthlyFee = Number(contract && contract.monthly_fee ? contract.monthly_fee : 0);
            var includeSetup = !!(contract && contract.include_setup_fee);
            var services = Array.isArray(contract && contract.services) ? contract.services : [];
            return '<option value="' + contractId + '"' +
                ' data-setup-fee="' + escapeHtml(String(setupFee)) + '"' +
                ' data-monthly-fee="' + escapeHtml(String(monthlyFee)) + '"' +
                ' data-include-setup="' + (includeSetup ? '1' : '0') + '"' +
                ' data-services="' + escapeHtml(JSON.stringify(services)) + '">' +
                escapeHtml(label) + ' (#' + contractId + ', ' + escapeHtml(start) + ' bis ' + escapeHtml(end) + ')</option>';
        }).join('');

        contractSelect.innerHTML = options;
        if (contracts.length > 0) {
            contractSelect.value = String(parsePositiveInt(contracts[0] && contracts[0].id, 0));
        }
        applyInvoiceItemsFromSelectedContract();
    }

    function applyInvoiceItemsFromSelectedContract() {
        var contractSelect = document.getElementById('clientInvoiceContractId');
        if (!contractSelect) return;

        var contractId = parsePositiveInt(contractSelect.value, 0);
        if (contractId <= 0) {
            return;
        }

        var contract = findContractById(contractId);
        var selected = contractSelect.options[contractSelect.selectedIndex];
        if (!contract && !selected) {
            return;
        }

        var setupFee = contract
            ? parseNumberLocale(contract.setup_fee)
            : parseNumberLocale(selected.getAttribute('data-setup-fee') || '0');
        var monthlyFee = contract
            ? parseNumberLocale(contract.monthly_fee)
            : parseNumberLocale(selected.getAttribute('data-monthly-fee') || '0');
        var includeSetupFee = contract
            ? !!contract.include_setup_fee
            : String(selected.getAttribute('data-include-setup') || '0') === '1';
        var services = contract && Array.isArray(contract.services)
            ? contract.services.map(function (entry) { return trim(String(entry || '')); }).filter(Boolean)
            : [];

        if (services.length === 0 && selected) {
            var servicesRaw = String(selected.getAttribute('data-services') || '[]');
            try {
                var parsedServices = JSON.parse(servicesRaw);
                services = Array.isArray(parsedServices) ? parsedServices.map(function (entry) { return trim(String(entry || '')); }).filter(Boolean) : [];
            } catch (_err) {
                services = [];
            }
        }

        var items = [];
        if (includeSetupFee && setupFee > 0) {
            items.push({ description: 'Einrichtungsgebühr', quantity: '1', unit_price: setupFee.toFixed(2) });
        }
        if (monthlyFee > 0) {
            items.push({ description: 'Service / Wartung', quantity: '1', unit_price: monthlyFee.toFixed(2) });
        }

        if (services.length > 0) {
            items.push({
                description: 'Leistungsumfang: ' + services.join(', '),
                quantity: '1',
                unit_price: '0.00',
            });
        }

        if (items.length === 0) {
            items.push({ description: '', quantity: '1', unit_price: '' });
        }

        renderInvoiceItemRows(items);
        updateInvoiceTotals();
    }

    function renderInvoiceItemRows(items) {
        var host = document.getElementById('clientInvoiceItems');
        if (!host) return;

        var rows = (Array.isArray(items) ? items : []).map(function (item, idx) {
            var index = idx + 1;
            return '' +
                '<div class="admin-clients-inline" style="margin-bottom:0.5rem; align-items:flex-end;">' +
                '  <div style="flex:1; min-width:12rem;"><label class="admin-clients-label">Beschreibung</label><input class="admin-clients-input" data-item-field="description" data-item-index="' + index + '" type="text" value="' + escapeHtml(String(item && item.description ? item.description : '')) + '" /></div>' +
                '  <div style="width:7rem;"><label class="admin-clients-label">Menge</label><input class="admin-clients-input" data-item-field="quantity" data-item-index="' + index + '" type="number" min="0.01" step="0.01" value="' + escapeHtml(String(item && item.quantity ? item.quantity : '1')) + '" /></div>' +
                '  <div style="width:9rem;"><label class="admin-clients-label">Einzelpreis</label><input class="admin-clients-input" data-item-field="unit_price" data-item-index="' + index + '" type="number" step="0.01" value="' + escapeHtml(String(item && item.unit_price ? item.unit_price : '')) + '" /></div>' +
                '  <button type="button" class="admin-clients-page-btn" data-remove-item="' + index + '">Entfernen</button>' +
                '</div>';
        }).join('');

        host.innerHTML = rows;
    }

    function collectInvoiceItemsFromDom() {
        var host = document.getElementById('clientInvoiceItems');
        if (!host) return [];

        var rowMap = {};
        host.querySelectorAll('[data-item-field][data-item-index]').forEach(function (node) {
            var field = String(node.getAttribute('data-item-field') || '');
            var idx = String(node.getAttribute('data-item-index') || '');
            if (!rowMap[idx]) rowMap[idx] = { description: '', quantity: '', unit_price: '' };
            rowMap[idx][field] = String(node.value || '');
        });

        return Object.keys(rowMap).sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); }).map(function (key) {
            return rowMap[key];
        });
    }

    function updateInvoiceTotals() {
        var items = collectInvoiceItemsFromDom();
        var subtotal = 0;
        items.forEach(function (item) {
            var qty = Number(item.quantity || 0);
            var price = Number(item.unit_price || 0);
            if (!Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0) return;
            subtotal += qty * price;
        });

        var discount = Number(getValue('clientInvoiceDiscount') || 0);
        if (!Number.isFinite(discount) || discount < 0) discount = 0;
        var total = Math.max(0, subtotal - discount);

        var node = document.getElementById('clientInvoiceTotals');
        if (!node) return;

        node.textContent = 'Zwischensumme: ' + formatCurrency(subtotal, 'EUR') + ' | Rabatt: ' + formatCurrency(discount, 'EUR') + ' | Gesamt: ' + formatCurrency(total, 'EUR');
    }

    function createClientInvoice() {
        if (!state.selectedClientId) return;

        var projectId = parsePositiveInt(getValue('clientInvoiceProjectId'), 0);
        var contractId = parsePositiveInt(getValue('clientInvoiceContractId'), 0);
        var invoiceDate = getValue('clientInvoiceDate');
        var dueDate = getValue('clientInvoiceDueDate');
        var discountAmount = getValue('clientInvoiceDiscount');
        var items = collectInvoiceItemsFromDom().map(function (item) {
            return {
                description: trim(item.description),
                quantity: trim(item.quantity),
                unit_price: trim(item.unit_price),
            };
        }).filter(function (item) {
            return item.description !== '';
        });

        if (projectId <= 0) {
            notify('warning', 'Bitte ein Projekt auswaehlen.');
            return;
        }

        if (invoiceDate === '') {
            notify('warning', 'Bitte ein Rechnungsdatum setzen.');
            return;
        }

        if (items.length === 0) {
            notify('warning', 'Bitte mindestens eine Position erfassen.');
            return;
        }

        var payload = {
            project_id: projectId,
            contract_id: contractId > 0 ? contractId : null,
            invoice_date: invoiceDate,
            due_date: dueDate,
            discount_amount: discountAmount,
            items: items,
        };

        fetch(apiUrl(cfg.api && cfg.api.invoices_create, state.selectedClientId), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 201 && result.status !== 200) {
                    throw new Error(extractErrorMessage(result, 'Rechnung konnte nicht erstellt werden.'));
                }

                notify('success', 'Rechnung wurde erstellt.');
                window.adminCloseModal && window.adminCloseModal();
                return fetchClientBookings(state.selectedClientId).then(function () {
                    render();
                });
            })
            .catch(function (err) {
                notify('error', err && err.message ? err.message : 'Rechnung konnte nicht erstellt werden.');
            });
    }

    function findProjectById(projectId) {
        var id = parsePositiveInt(projectId, 0);
        if (id <= 0) return null;
        var projects = Array.isArray(state.projects) ? state.projects : [];
        for (var i = 0; i < projects.length; i += 1) {
            var project = projects[i];
            if (parsePositiveInt(project && project.id, 0) === id) {
                return project;
            }
        }
        return null;
    }

    function createFormRecord() {
        if (!state.selectedClientId) return;

        var bookingId = parsePositiveInt(getValue('recordBookingId'), 0);
        var templateId = parsePositiveInt(getValue('recordTemplateId'), 0);
        var templateVersionId = parsePositiveInt(getValue('recordTemplateVersionId'), 0);

        if (bookingId <= 0 || templateId <= 0 || templateVersionId <= 0) {
            notify('error', '{booking_id und eine aktuelle Template-Version sind Pflichtfelder}');
            return;
        }

        var validation = validateTemplatePayload(currentTemplateSchema(), state.formDraft, true);
        state.formErrors = validation.errors;
        touchAllTemplateFields();
        render();

        if (Object.keys(validation.errors).length > 0) {
            notify('error', '{Bitte korrigiere die markierten Formularfelder.}');
            return;
        }

        var requestBody = {
            booking_id: bookingId,
            client_id: state.selectedClientId,
            template_id: templateId,
            template_version_id: templateVersionId,
            payload_json: validation.payload,
            status: 'draft',
        };

        fetch(apiUrl(cfg.api && cfg.api.session_records_create), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 201 && result.status !== 200) {
                    throw new Error(result.json && result.json.message ? result.json.message : 'Fehler beim Speichern');
                }
                notify('success', 'Formulardaten wurden gespeichert.');
                resetRenderedFormState();
                state.detailTab = 'forms';
                writeRecordUrl(false);
                fetchClientRecords(state.selectedClientId).then(render);
            })
            .catch(function (err) {
                notify('error', '{' + (err && err.message ? err.message : 'Fehler') + '}');
            });
    }

    function createExport() {
        if (!state.selectedClientId) return;

        fetch(apiUrl(cfg.api && cfg.api.dsar_export_initiate, state.selectedClientId), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'both' }),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 202 && result.status !== 200) {
                    throw new Error(result.json && result.json.message ? result.json.message : 'Export konnte nicht erstellt werden');
                }
                var data = result.json && result.json.data ? result.json.data : {};
                var jobId = data.job_id ? String(data.job_id) : '';
                notify('success', 'Export gestartet' + (jobId ? ': Job-ID ' + jobId : '.'));
                var jobInput = document.getElementById('exportJobId');
                if (jobInput && jobId !== '') jobInput.value = jobId;
            })
            .catch(function (err) {
                notify('error', '{' + (err && err.message ? err.message : 'Fehler') + '}');
            });
    }

    function loadExportStatus() {
        var jobId = parsePositiveInt(getValue('exportJobId'), 0);
        if (jobId <= 0) {
            notify('warning', 'Bitte gueltige Job-ID eingeben.');
            return;
        }

        fetch(apiUrl(cfg.api && cfg.api.dsar_export_status, jobId), {
            credentials: 'include',
            headers: { Accept: 'application/json' },
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error(result.json && result.json.message ? result.json.message : 'Status konnte nicht geladen werden');
                }
                var data = result.json && result.json.data ? result.json.data : {};
                notify('info', 'Export-Status: ' + String(data.status || 'unbekannt'));
            })
            .catch(function (err) {
                notify('error', '{' + (err && err.message ? err.message : 'Fehler') + '}');
            });
    }

    function resetRenderedFormState() {
        state.formDraft = {};
        state.formErrors = {};
        state.formTouched = {};
    }

    function currentTemplateSchema() {
        var selectedTemplate = findTemplateById(state.selectedTemplateId);
        return selectedTemplate && Array.isArray(selectedTemplate.schemaJson) ? selectedTemplate.schemaJson : [];
    }

    function findFieldDefinition(fieldKey) {
        var fields = flattenSchemaFields(currentTemplateSchema());
        for (var i = 0; i < fields.length; i += 1) {
            if (fields[i].field_key === fieldKey) return fields[i];
        }
        return null;
    }

    function readFieldValue(fieldKey, fieldType, fieldPathRaw) {
        var nodes = Array.from(root.querySelectorAll('[data-form-field="' + cssEscape(fieldKey) + '"]')).filter(function (node) {
            return fieldPathRaw === undefined || String(node.getAttribute('data-form-path') || '') === String(fieldPathRaw);
        });
        if (!nodes || nodes.length === 0) return '';

        if (fieldType === 'boolean') {
            return !!(nodes[0] && nodes[0].checked);
        }

        if (fieldType === 'checkbox_multiple') {
            var values = [];
            nodes.forEach(function (node) {
                if (node.checked) values.push(String(node.value || ''));
            });
            return values;
        }

        if (fieldType === 'checkbox_single') {
            var checkedNode = null;
            nodes.forEach(function (node) {
                if (node.checked) checkedNode = node;
            });
            return checkedNode ? String(checkedNode.value || '') : '';
        }

        if (fieldType === 'radio') {
            var selected = '';
            nodes.forEach(function (node) {
                if (node.checked) selected = String(node.value || '');
            });
            return selected;
        }

        return trim(nodes[0].value);
    }

    function touchAllTemplateFields() {
        var fields = flattenSchemaFields(currentTemplateSchema());
        for (var i = 0; i < fields.length; i += 1) {
            state.formTouched[fields[i].field_key] = true;
        }
    }

    function validateTemplatePayload(schema, draft, requireRequired) {
        var fields = flattenSchemaFields(schema);
        var payload = {};
        var errors = {};

        for (var i = 0; i < fields.length; i += 1) {
            var field = fields[i];
            if (!schemaConditionsSatisfied(field.conditions, draft)) continue;
            var fieldKey = field.field_key;
            var rawValue = draft[fieldKey];
            var result = normalizeFieldValue(field, rawValue);

            if (result.hasValue) payload[fieldKey] = result.value;
            if (result.error) errors[fieldKey] = result.error;
        }

        if (requireRequired) {
            for (var j = 0; j < fields.length; j += 1) {
                var req = fields[j];
                if (!req.required || !schemaConditionsSatisfied(req.conditions, draft)) continue;
                if (!Object.prototype.hasOwnProperty.call(payload, req.field_key) || isEmptyNormalizedValue(req.type, payload[req.field_key])) {
                    errors[req.field_key] = 'Pflichtfeld ist erforderlich.';
                }
            }
        }

        return { payload: payload, errors: errors };
    }

    function normalizeFieldValue(field, rawValue) {
        var type = String(field.type || 'text').toLowerCase();

        if (type === 'boolean') {
            return { hasValue: true, value: !!rawValue, error: '' };
        }

        if (type === 'checkbox_multiple') {
            var multi = Array.isArray(rawValue) ? rawValue : [];
            var cleaned = multi.map(function (x) { return trim(x); }).filter(Boolean);
            if (cleaned.length === 0) return { hasValue: false, value: [], error: '' };
            var optCheck = validateOptions(cleaned, field.options || []);
            if (!optCheck.ok) return { hasValue: false, value: [], error: 'Enthaelt ungueltige Auswahlwerte.' };
            return { hasValue: true, value: unique(cleaned), error: '' };
        }

        if (type === 'checkbox_single') {
            var singleCheck = trim(rawValue || '');
            if (singleCheck === '') return { hasValue: false, value: '', error: '' };
            var singleOptions = normalizeOptions(field.options || []);
            if (singleOptions.length > 0 && singleOptions.indexOf(singleCheck) === -1) {
                return { hasValue: false, value: '', error: 'Ungueltige Auswahl.' };
            }
            return { hasValue: true, value: singleCheck, error: '' };
        }

        if (type === 'radio' || type === 'select') {
            var selected = trim(rawValue || '');
            if (selected === '') return { hasValue: false, value: '', error: '' };
            var options = normalizeOptions(field.options || []);
            if (options.length > 0 && options.indexOf(selected) === -1) {
                return { hasValue: false, value: '', error: 'Ungueltige Auswahl.' };
            }
            return { hasValue: true, value: selected, error: '' };
        }

        if (type === 'number') {
            var numberRaw = trim(rawValue || '');
            if (numberRaw === '') return { hasValue: false, value: null, error: '' };
            var normalizedRaw = numberRaw.replace(',', '.');
            if (!/^[-+]?\d+(\.\d+)?$/.test(normalizedRaw)) {
                return { hasValue: false, value: null, error: 'Muss numerisch sein.' };
            }
            var num = Number(normalizedRaw);
            if (!Number.isFinite(num)) return { hasValue: false, value: null, error: 'Muss numerisch sein.' };

            var min = toNullableFloat(field.min);
            var max = toNullableFloat(field.max);
            if (min !== null && num < min) return { hasValue: false, value: null, error: 'Muss >= ' + min + ' sein.' };
            if (max !== null && num > max) return { hasValue: false, value: null, error: 'Muss <= ' + max + ' sein.' };

            if (field.decimals !== undefined && field.decimals !== null && String(field.decimals) !== '') {
                var decimals = String(field.decimals).trim();
                var parts = normalizedRaw.split('.');
                var scale = parts.length > 1 ? parts[1].replace(/0+$/, '').length : 0;
                if (decimals === '0' && scale > 0) return { hasValue: false, value: null, error: 'Nur ganze Zahlen erlaubt.' };
                if (/^\d+$/.test(decimals) && scale > parseInt(decimals, 10)) {
                    return { hasValue: false, value: null, error: 'Zu viele Nachkommastellen (max ' + decimals + ').' };
                }
            }

            return { hasValue: true, value: num, error: '' };
        }

        if (type === 'date') {
            var dateRaw = trim(rawValue || '');
            if (dateRaw === '') return { hasValue: false, value: null, error: '' };

            if (/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
                var p = dateRaw.split('-');
                return { hasValue: true, value: p[2] + '.' + p[1] + '.' + p[0], error: '' };
            }

            if (/^\d{2}\.\d{2}\.\d{4}(\s\d{2}:\d{2})?$/.test(dateRaw)) {
                return { hasValue: true, value: dateRaw, error: '' };
            }

            return { hasValue: false, value: null, error: 'Datumsformat muss TT.MM.JJJJ sein.' };
        }

        var textValue = trim(rawValue || '');
        if (textValue === '') return { hasValue: false, value: '', error: '' };
        var maxLength = type === 'textarea' ? 10000 : 4000;
        if (textValue.length > maxLength) {
            return { hasValue: false, value: '', error: 'Maximal ' + maxLength + ' Zeichen erlaubt.' };
        }

        return { hasValue: true, value: textValue, error: '' };
    }

    function flattenSchemaFields(schema, inheritedConditions) {
        var result = [];
        var parentConditions = Array.isArray(inheritedConditions) ? inheritedConditions : [];
        if (!Array.isArray(schema)) return result;

        for (var i = 0; i < schema.length; i += 1) {
            var item = schema[i];
            if (!item || typeof item !== 'object') continue;
            var type = String(item.type || '').toLowerCase();
            var conditions = parentConditions.concat(schemaVisibilityConditions(item));

            if (type === 'letterhead') continue;
            if (type === 'section' || type === 'group') {
                var sectionKey = trim(item.field_key || '');
                if (item.optional && sectionKey !== '') {
                    result.push({ field_key: sectionKey, type: 'boolean', required: false, options: [], conditions: conditions });
                    conditions = conditions.concat([{ field_key: sectionKey, operator: 'checked', default: !!item.enabled_by_default }]);
                }
                var nested = Array.isArray(item.items) ? flattenSchemaFields(item.items, conditions) : [];
                for (var n = 0; n < nested.length; n += 1) result.push(nested[n]);
                continue;
            }

            var fieldKey = trim(item.field_key || '');
            if (fieldKey === '' || type === '' || inArray(type, ['page_break', 'payment_data', 'static_text', 'article_list', 'menu_list'])) continue;
            if (item.optional) {
                var activationKey = fieldKey + '__enabled';
                result.push({ field_key: activationKey, type: 'boolean', required: false, options: [], conditions: conditions });
                conditions = conditions.concat([{ field_key: activationKey, operator: 'checked', default: !!item.enabled_by_default }]);
            }

            result.push({
                field_key: fieldKey,
                type: type,
                required: !!item.required,
                options: Array.isArray(item.options) ? item.options : [],
                min: item.min,
                max: item.max,
                decimals: item.decimals,
                items: Array.isArray(item.items) ? item.items : [],
                conditions: conditions,
            });
        }

        return result;
    }

    function schemaVisibilityConditions(item) {
        var fieldKey = trim(String(item && item.visibility_field_key || ''));
        if (fieldKey === '') return [];
        return [{
            field_key: fieldKey,
            operator: String(item.visibility_operator || 'equals'),
            value: String(item.visibility_value == null ? '' : item.visibility_value),
        }];
    }

    function schemaItemIsVisible(item, draft) {
        return schemaConditionsSatisfied(schemaVisibilityConditions(item), draft);
    }

    function schemaConditionsSatisfied(conditions, draft) {
        var rules = Array.isArray(conditions) ? conditions : [];
        for (var i = 0; i < rules.length; i += 1) {
            var rule = rules[i];
            var operator = String(rule.operator || 'equals').toLowerCase();
            var key = String(rule.field_key || '');
            if ((operator === 'optional_enabled' || operator === 'optional_disabled') && !key.endsWith('__enabled')) key += '__enabled';
            var hasValue = Object.prototype.hasOwnProperty.call(draft, key);
            var value = hasValue ? draft[key] : undefined;
            if (!hasValue && Object.prototype.hasOwnProperty.call(rule, 'default')) {
                value = !!rule.default;
                hasValue = true;
            }
            var values = Array.isArray(value) ? value.map(String) : [String(value == null ? '' : value)];
            var expected = String(rule.value == null ? '' : rule.value);
            var checked = hasValue && !!value && !(values.length === 1 && ['0', 'false', 'no', 'off', ''].indexOf(values[0].toLowerCase()) >= 0);
            var nonEmpty = hasValue && values.length > 0 && values.some(function (entry) { return trim(entry) !== ''; });
            var matches = true;
            if (operator === 'checked' || operator === 'optional_enabled') matches = checked;
            else if (operator === 'unchecked' || operator === 'optional_disabled') matches = !checked;
            else if (operator === 'not_empty') matches = nonEmpty;
            else if (operator === 'empty') matches = !nonEmpty;
            else if (operator === 'contains') matches = values.some(function (entry) { return entry.indexOf(expected) >= 0; });
            else if (operator === 'not_equals') matches = values.indexOf(expected) < 0;
            else matches = values.indexOf(expected) >= 0;
            if (!matches) return false;
        }
        return true;
    }

    function schemaFieldControlsVisibility(fieldKey) {
        return flattenSchemaFields(currentTemplateSchema()).some(function (field) {
            return (field.conditions || []).some(function (rule) { return rule.field_key === fieldKey; });
        });
    }

    function isEmptyNormalizedValue(type, value) {
        if (type === 'boolean') return !value;
        if (type === 'checkbox_multiple') return !Array.isArray(value) || value.length === 0;
        if (value === null || value === undefined) return true;
        if (typeof value === 'string') return trim(value) === '';
        return false;
    }

    function validateOptions(values, options) {
        var normOptions = normalizeOptions(options);
        if (normOptions.length === 0) return { ok: true };

        for (var i = 0; i < values.length; i += 1) {
            if (normOptions.indexOf(values[i]) === -1) return { ok: false };
        }
        return { ok: true };
    }

    function normalizeOptions(options) {
        return (Array.isArray(options) ? options : []).map(function (o) { return trim(String(o || '')); }).filter(Boolean);
    }

    function toNullableFloat(value) {
        if (value === null || value === undefined) return null;
        var text = trim(value);
        if (text === '') return null;
        var num = Number(text.replace(',', '.'));
        return Number.isFinite(num) ? num : null;
    }

    function unique(values) {
        var seen = Object.create(null);
        var out = [];
        for (var i = 0; i < values.length; i += 1) {
            if (!seen[values[i]]) {
                seen[values[i]] = true;
                out.push(values[i]);
            }
        }
        return out;
    }

    function toDateInputValue(value) {
        var text = trim(value || '');
        if (text === '') return '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
        var m = text.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
        if (!m) return '';
        return m[3] + '-' + m[2] + '-' + m[1];
    }

    function openCreateClientModal() {
        if (!canManage) return;

        state.emailValidation = { value: '', status: 'idle', message: '' };

        var body = '' +
            '<div class="admin-clients-detail-grid">' +
            detailField('Name*', '<input id="createClientName" class="admin-clients-input" type="text" value="" />') +
            detailField('E-Mail*', '<input id="createClientEmail" class="admin-clients-input" type="email" value="" autocomplete="off" />' +
                '<div id="createClientEmailValidation" class="admin-clients-validation-msg"></div>') +
            detailField('Telefon', '<input id="createClientPhone" class="admin-clients-input" type="text" value="" />') +
            detailField('Adresse', '<textarea id="createClientAddress" class="admin-clients-textarea"></textarea>') +
            '</div>';

        window.adminOpenModal && window.adminOpenModal('Client anlegen', body, {
            type: 'form',
            buttons: [
                { label: 'Anlegen', variant: 'primary', onClick: createClientFromModal },
                { label: 'Abbrechen', variant: 'secondary', onClick: function () { window.adminCloseModal && window.adminCloseModal(); } },
            ],
        });

        bindEmailValidationInModal();
    }

    function bindEmailValidationInModal() {
        var emailInput = document.getElementById('createClientEmail');
        if (!emailInput) return;

        var timer = null;
        emailInput.addEventListener('input', function () {
            if (timer) clearTimeout(timer);
            timer = setTimeout(function () {
                var email = trim(emailInput.value).toLowerCase();
                if (email === '') {
                    state.emailValidation = { value: '', status: 'idle', message: '' };
                    renderEmailValidation();
                    return;
                }
                if (!isValidEmail(email)) {
                    state.emailValidation = { value: email, status: 'invalid', message: 'Ungültige E-Mail-Adresse.' };
                    renderEmailValidation();
                    return;
                }
                validateEmail(email)
                    .then(function (available) {
                        state.emailValidation = {
                            value: email,
                            status: available ? 'valid' : 'invalid',
                            message: available ? 'E-Mail ist verfügbar.' : 'E-Mail ist bereits vergeben.',
                        };
                        renderEmailValidation();
                    })
                    .catch(function () {
                        state.emailValidation = { value: email, status: 'invalid', message: 'E-Mail-Prüfung fehlgeschlagen.' };
                        renderEmailValidation();
                    });
            }, 250);
        });
    }

    function renderEmailValidation() {
        var target = document.getElementById('createClientEmailValidation');
        if (!target) return;
        target.className = 'admin-clients-validation-msg admin-clients-validation-msg--' + state.emailValidation.status;
        target.textContent = state.emailValidation.message || '';
    }

    function validateEmail(email) {
        var url = apiUrl(cfg.api && cfg.api.validate_email) + '?email=' + encodeURIComponent(email);
        return fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200) {
                    throw new Error('validation_unavailable');
                }

                return !!(result.json && result.json.data && result.json.data.available);
            });
    }

    function createClientFromModal() {
        var payload = {
            name: getValue('createClientName'),
            email: trim(getValue('createClientEmail')).toLowerCase(),
            phone: getValue('createClientPhone'),
            address: getValue('createClientAddress'),
        };

        if (!payload.name || !payload.email) {
            notify('error', '{Pflichtfelder fehlen}');
            return;
        }

        fetch(apiUrl(cfg.api && cfg.api.create), {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(parseJsonResponse)
            .then(function (result) {
                if (result.status !== 200 && result.status !== 201) {
                    throw new Error(result.json && result.json.message ? result.json.message : 'Fehler');
                }

                var created = result.json && result.json.data ? result.json.data.client : null;
                if (window.adminCloseModal) window.adminCloseModal();
                notify('success', 'Client wurde angelegt.');

                if (viewMode === 'list') fetchList();
                if (created && created.id) window.location.href = '/clients/' + created.id;
            })
            .catch(function (err) {
                notify('error', '{' + (err && err.message ? err.message : 'Fehler') + '}');
            });
    }

    function parseJsonResponse(res) {
        return res.json().catch(function () { return null; }).then(function (json) {
            return { status: res.status, json: json };
        });
    }

    function notify(type, message) {
        if (window.adminShowNotification) window.adminShowNotification(type, message);
    }

    function detailField(label, valueHtml) {
        return '' +
            '<div class="admin-clients-detail-row">' +
            '  <span class="admin-clients-detail-label">' + escapeHtml(label) + '</span>' +
            '  <div class="admin-clients-detail-value">' + valueHtml + '</div>' +
            '</div>';
    }

    function sortIndicator(column) {
        if (state.sort !== column) return '';
        return state.direction === 'asc' ? '↑' : '↓';
    }

    function apiUrl(template, idOrParams) {
        var url = String(template || '');
        if (!url) return '';

        if (idOrParams !== undefined && idOrParams !== null && typeof idOrParams === 'object') {
            var keys = Object.keys(idOrParams);
            for (var i = 0; i < keys.length; i += 1) {
                var key = keys[i];
                url = url.replace('{' + key + '}', String(idOrParams[key]));
            }
            return url;
        }

        if (idOrParams !== undefined && idOrParams !== null) {
            url = url.replace('{id}', String(idOrParams));
        }
        return url;
    }

    function extractErrorMessage(result, fallback) {
        var firstDetailed = extractFirstErrorCode(result && result.json ? result.json.errors : null);
        if (firstDetailed !== '') {
            if (result && result.json && typeof result.json.message === 'string' && trim(result.json.message) !== '') {
                return result.json.message + ' (' + firstDetailed + ')';
            }
            return firstDetailed;
        }

        if (result && result.json && typeof result.json.message === 'string' && trim(result.json.message) !== '') {
            return result.json.message;
        }
        return fallback;
    }

    function extractFirstErrorCode(errors) {
        if (!errors || typeof errors !== 'object') return '';
        var keys = Object.keys(errors);
        for (var i = 0; i < keys.length; i += 1) {
            var value = errors[keys[i]];
            if (Array.isArray(value) && value.length > 0) {
                var text = trim(String(value[0] || ''));
                if (text !== '') return text;
            }
            if (typeof value === 'string' && trim(value) !== '') {
                return trim(value);
            }
        }
        return '';
    }

    function formatBytes(value) {
        var bytes = Number(value);
        if (!Number.isFinite(bytes) || bytes <= 0) return '-';

        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function countInvoices() {
        var count = 0;
        for (var i = 0; i < state.invoiceBookings.length; i += 1) {
            if (state.invoiceBookings[i] && state.invoiceBookings[i].invoice) count += 1;
        }
        return count;
    }

    function countTestProtocols() {
        var total = 0;
        var keys = Object.keys(state.projectDetails || {});
        for (var i = 0; i < keys.length; i += 1) {
            var detail = state.projectDetails[keys[i]];
            if (!detail || !Array.isArray(detail.testProtocols)) continue;
            total += detail.testProtocols.length;
        }
        return total;
    }

    function findTemplateById(id) {
        if (!id) return null;
        for (var i = 0; i < state.templates.length; i += 1) {
            if (state.templates[i].id === id) return state.templates[i];
        }
        return null;
    }

    function inArray(value, arr) {
        for (var i = 0; i < arr.length; i += 1) if (arr[i] === value) return true;
        return false;
    }

    function formatDate(value) {
        if (!value) return '-';
        var parts = String(value).split('-');
        if (parts.length !== 3) return String(value);
        return parts[2] + '.' + parts[1] + '.' + parts[0];
    }

    function formatDateTime(value) {
        if (!value) return '-';
        var d = new Date(String(value).replace(' ', 'T'));
        if (Number.isNaN(d.getTime())) return String(value);
        return d.toLocaleString('de-DE', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
        });
    }

    function formatCurrency(value, currencyCode) {
        var amount = Number(value);
        if (!Number.isFinite(amount)) return '-';
        try {
            return new Intl.NumberFormat('de-DE', {
                style: 'currency',
                currency: String(currencyCode || 'EUR'),
            }).format(amount);
        } catch (_err) {
            return amount.toFixed(2) + ' ' + String(currencyCode || 'EUR');
        }
    }

    function parsePositiveInt(value, fallback) {
        var n = parseInt(String(value || ''), 10);
        return Number.isFinite(n) && n > 0 ? n : fallback;
    }

    function normalizeViewMode(mode) {
        var value = trim(String(mode || '')).toLowerCase();
        if (value === 'record') return 'record';
        if (value === 'tickets') return 'tickets';
        return 'list';
    }

    function trim(value) {
        return String(value || '').trim();
    }

    function getValue(id) {
        var el = document.getElementById(id);
        return el ? trim(el.value) : '';
    }

    function getRawValue(id) {
        var el = document.getElementById(id);
        return el ? String(el.value || '') : '';
    }

    function isValidEmail(value) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trim(value));
    }

    function cssEscape(value) {
        return String(value).replace(/([ !"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function abbreviateHash(value) {
        var text = trim(value || '');
        if (text === '') return '-';
        if (text.length <= 20) return text;
        return text.slice(0, 10) + '...' + text.slice(-6);
    }
}());
