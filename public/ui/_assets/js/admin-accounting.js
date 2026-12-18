/* global adminOpenModal, adminCloseModal, adminShowNotification */
(function () {
    'use strict';

    var config = window.__ADMIN_ACCOUNTING_CONFIG || {};
    var root = document.getElementById('accountingRoot');
    var view = document.getElementById('accountingView');
    var loading = document.getElementById('accountingLoading');
    var errorRoot = document.getElementById('accountingError');
    if (!root || !view || !loading || !errorRoot) return;

    var section = config.section || root.dataset.section || 'dashboard';
    var canManage = Boolean(config.can_manage);
    var state = {
        accounts: [],
        bookings: [],
        categories: [],
        charts: [],
        invoices: [],
        payments: [],
        periods: [],
        taxKeys: [],
        taxRates: [],
        templates: [],
        vouchers: [],
        taxTypes: [],
        taxProfile: null,
        taxExports: [],
        taxYears: [],
        taxChartId: 0,
        assetCategories: [],
        assetRules: [],
        assets: [],
        assetPools: [],
        eur: [],
        filters: {
            year: String(config.year || new Date().getFullYear()),
            from: '',
            to: '',
            status: '',
            search: '',
            type: ''
        },
        page: 1,
        perPage: 10
    };

    function endpoint(name, replacements) {
        var url = (config.api || {})[name] || '';
        Object.keys(replacements || {}).forEach(function (key) {
            url = url.replace('{' + key + '}', encodeURIComponent(replacements[key]));
        });
        return url;
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function notify(type, message) {
        if (typeof adminShowNotification === 'function') {
            adminShowNotification(type, message);
        }
    }

    function money(value) {
        var amount = Number(String(value == null ? 0 : value).replace(',', '.'));
        if (!Number.isFinite(amount)) amount = 0;
        return new Intl.NumberFormat('de-DE', {
            style: 'currency',
            currency: 'EUR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount);
    }

    function decimal(value) {
        var normalized = String(value == null ? '' : value).replace(/\./g, '').replace(',', '.').trim();
        if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return '0.00';
        var parts = normalized.split('.');
        return parts[0] + '.' + String(parts[1] || '').padEnd(2, '0').slice(0, 2);
    }

    function dateLabel(value) {
        if (!value) return '–';
        var part = String(value).slice(0, 10);
        var pieces = part.split('-');
        return pieces.length === 3 ? pieces[2] + '.' + pieces[1] + '.' + pieces[0] : part;
    }

    function integer(value) {
        var parsed = Number(value);
        return Number.isInteger(parsed) ? parsed : 0;
    }

    function today() {
        var date = new Date();
        return date.getFullYear() + '-' +
            String(date.getMonth() + 1).padStart(2, '0') + '-' +
            String(date.getDate()).padStart(2, '0');
    }

    async function request(name, options) {
        options = options || {};
        var url = endpoint(name, options.replacements);
        var init = {
            method: options.method || 'GET',
            credentials: 'same-origin',
            headers: Object.assign({ Accept: 'application/json' }, options.headers || {})
        };
        if (options.body instanceof FormData) {
            init.body = options.body;
        } else if (options.body !== undefined) {
            init.headers['Content-Type'] = 'application/json';
            init.body = JSON.stringify(options.body);
        }
        var response = await fetch(url, init);
        var body = {};
        try {
            body = await response.json();
        } catch (ignore) {
            throw new Error('Die API hat keine gültige JSON-Antwort geliefert.');
        }
        if (!response.ok || !body.success) {
            var errors = body.errors || {};
            var first = Object.keys(errors).reduce(function (items, key) {
                return items.concat(Array.isArray(errors[key]) ? errors[key] : [String(errors[key])]);
            }, []);
            throw new Error(body.message ? body.message + (first.length ? ': ' + first.join(', ') : '') : 'Anfrage fehlgeschlagen.');
        }
        return body.data || {};
    }

    function list(rows, label) {
        if (!Array.isArray(rows)) throw new Error(label + ' konnten nicht geladen werden.');
        return rows;
    }

    async function loadShared() {
        var results = await Promise.all([
            request('accounts'),
            request('bookings', { replacements: {}, body: undefined }),
            request('eur_categories'),
            request('charts'),
            request('invoices'),
            request('payments'),
            request('periods'),
            request('vouchers'),
            request('tax_keys')
        ]);
        state.accounts = list(results[0].accounts, 'Konten');
        state.bookings = list(results[1].bookings, 'Buchungen');
        state.categories = list(results[2].categories, 'EÜR-Kategorien');
        state.charts = list(results[3].charts, 'Kontenrahmen');
        state.invoices = list(results[4].invoices, 'Rechnungen');
        state.payments = list(results[5].payments, 'Zahlungen');
        state.periods = list(results[6].periods, 'Perioden');
        state.vouchers = list(results[7].vouchers, 'Belege');
        state.taxKeys = list(results[8].tax_keys, 'Steuerschlüssel');
    }

    async function loadExtras() {
        if (section === 'settings') {
            var settingsResults = await Promise.all([request('tax_rates'), request('templates')]);
            state.taxRates = list(settingsResults[0].tax_rates, 'Steuersätze');
            state.templates = list(settingsResults[1].templates, 'Vorlagen');
        }
        if (section === 'tax-exports') {
            await loadTaxExportMeta();
        }
        if (section === 'assets') {
            await loadAssetMeta();
        }
    }

    async function loadAssetMeta() {
        if (!state.taxChartId && state.charts.length) {
            state.taxChartId = Number((state.charts.find(function (chart) { return Number(chart.is_active); }) || state.charts[0]).id);
        }
        var results = await Promise.all([
            request('asset_categories'),
            request('asset_rules'),
            requestWithUrl(endpoint('assets') + '?chart_id=' + encodeURIComponent(state.taxChartId)),
            requestWithUrl(endpoint('asset_pools') + '?chart_id=' + encodeURIComponent(state.taxChartId))
        ]);
        state.assetCategories = list(results[0].categories, 'Anlagenkategorien');
        state.assetRules = list(results[1].rules, 'AfA-Regeln');
        state.assets = list(results[2].assets, 'Anlagen');
        state.assetPools = list(results[3].pools, 'Sammelposten');
    }

    async function loadTaxExportMeta() {
        if (!state.taxChartId && state.charts.length) {
            state.taxChartId = Number((state.charts.find(function (chart) { return Number(chart.is_active); }) || state.charts[0]).id);
        }
        var year = Number(state.filters.year);
        var query = '?chart_id=' + encodeURIComponent(state.taxChartId) + '&year=' + encodeURIComponent(year);
        var profileQuery = '?chart_id=' + encodeURIComponent(state.taxChartId);
        var results = await Promise.all([
            requestWithUrl(endpoint('tax_export_types') + query),
            requestWithUrl(endpoint('tax_export_profile') + profileQuery),
            request('tax_export_years'),
            request('tax_exports')
        ]);
        state.taxTypes = list(results[0].types, 'Steuerarten');
        state.taxProfile = results[1].profile || null;
        state.taxYears = list(results[2].years, 'Steuerjahre');
        state.taxExports = list(results[3].exports, 'Steuerexporte');
    }

    async function requestWithUrl(url) {
        var response = await fetch(url, {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' }
        });
        var body = {};
        try { body = await response.json(); } catch (ignore) {}
        if (!response.ok || !body.success) {
            throw new Error(body.message || 'Anfrage fehlgeschlagen.');
        }
        return body.data || {};
    }

    function byId(rows) {
        return rows.reduce(function (map, row) {
            map[String(row.id)] = row;
            return map;
        }, {});
    }

    function isVatLiable() {
        var period = selectedPeriod();
        var chartId = period ? String(period.chart_of_accounts_id) : '';
        var chart = state.charts.find(function (item) {
            return chartId ? String(item.id) === chartId : Number(item.is_active);
        });
        return !chart || Number(chart.is_vat_liable) !== 0;
    }

    function bookingDateRange() {
        var period = selectedPeriod();
        var from = state.filters.from || (period ? String(period.start_date) : state.filters.year + '-01-01');
        var to = state.filters.to || (period ? String(period.end_date) : state.filters.year + '-12-31');
        return { from: from, to: to };
    }

    function selectedPeriod() {
        return state.periods.filter(function (period) {
            return String(period.year) === String(state.filters.year);
        }).sort(function (a, b) {
            return String(b.start_date).localeCompare(String(a.start_date));
        })[0] || null;
    }

    function inRange(booking) {
        var range = bookingDateRange();
        var date = String(booking.payment_date || booking.booking_date || '').slice(0, 10);
        return date >= range.from && date <= range.to;
    }

    function filteredBookings(type) {
        var query = state.filters.search.toLocaleLowerCase('de-DE');
        return state.bookings.filter(function (booking) {
            if (type && booking.booking_type !== type) return false;
            if (!inRange(booking)) return false;
            if (state.filters.status && booking.status !== state.filters.status) return false;
            if (query && ![
                booking.booking_number, booking.description, booking.source_reference
            ].join(' ').toLocaleLowerCase('de-DE').includes(query)) return false;
            return true;
        }).sort(function (a, b) {
            return String(b.booking_date).localeCompare(String(a.booking_date));
        });
    }

    function statusBadge(status) {
        var values = {
            DRAFT: ['Entwurf', 'warning'],
            POSTED: ['Verbucht', 'success'],
            CANCELLED: ['Storniert', 'danger'],
            OPEN: ['Offen', 'warning'],
            PARTIALLY_PAID: ['Teilbezahlt', 'info'],
            PAID: ['Bezahlt', 'success'],
            FAILED: ['Fehler', 'danger'],
            CORRECTED: ['Korrigiert', 'info'],
            CLOSED: ['Geschlossen', 'success'],
            LOCKED: ['Gesperrt', 'danger'],
            CLOSING: ['Abschluss läuft', 'warning'],
            SETTLED: ['Gebucht', 'success'],
            REVERSED: ['Storniert', 'danger']
        };
        var item = values[status] || [status || 'Unbekannt', ''];
        return '<span class="acc-badge' + (item[1] ? ' acc-badge--' + item[1] : '') + '">' +
            escapeHtml(item[0]) + '</span>';
    }

    function bookingType(booking) {
        return booking.booking_type === 'INCOME' ? 'Einnahme' :
            booking.booking_type === 'EXPENSE' ? 'Ausgabe' : booking.booking_type;
    }

    function periodOptions(selected) {
        var selectedValue = String(selected || state.filters.year);
        var years = Array.from(new Set(state.periods.map(function (period) { return String(period.year); })));
        if (!years.includes(selectedValue)) years.push(selectedValue);
        years.sort().reverse();
        return years.map(function (year) {
            var periods = state.periods.filter(function (period) { return String(period.year) === year; });
            var range = periods.length
                ? ' (' + dateLabel(periods[0].start_date) + ' bis ' + dateLabel(periods[0].end_date) + ')'
                : '';
            return '<option value="' + escapeHtml(year) + '"' +
                (year === selectedValue ? ' selected' : '') + '>' + escapeHtml(year + range) + '</option>';
        }).join('');
    }

    function filtersHtml(options) {
        options = options || {};
        return '<div class="acc-toolbar"><div class="acc-filters">' +
            '<label class="acc-field"><span class="acc-label">Geschäftsjahr</span>' +
            '<select class="acc-select" data-filter="year">' + periodOptions(state.filters.year) + '</select></label>' +
            (options.dates !== false
                ? '<label class="acc-field"><span class="acc-label">Von</span><input class="acc-input" type="date" data-filter="from" value="' + escapeHtml(state.filters.from) + '"></label>' +
                    '<label class="acc-field"><span class="acc-label">Bis</span><input class="acc-input" type="date" data-filter="to" value="' + escapeHtml(state.filters.to) + '"></label>'
                : '') +
            (options.status
                ? '<label class="acc-field"><span class="acc-label">Status</span><select class="acc-select" data-filter="status">' +
                    '<option value="">Alle</option><option value="DRAFT"' + (state.filters.status === 'DRAFT' ? ' selected' : '') + '>Entwurf</option>' +
                    '<option value="POSTED"' + (state.filters.status === 'POSTED' ? ' selected' : '') + '>Verbucht</option>' +
                    '<option value="CANCELLED"' + (state.filters.status === 'CANCELLED' ? ' selected' : '') + '>Storniert</option></select></label>'
                : '') +
            (options.search
                ? '<label class="acc-field acc-field--wide"><span class="acc-label">Suche</span><input class="acc-input" type="search" data-filter="search" value="' + escapeHtml(state.filters.search) + '" placeholder="Nummer, Beschreibung oder Referenz"></label>'
                : '') +
            '</div><button type="button" class="acc-btn acc-btn--secondary" data-filter-apply>Filter anwenden</button></div>';
    }

    function bindFilters(render) {
        var apply = view.querySelector('[data-filter-apply]');
        if (apply) apply.addEventListener('click', function () {
            var previousYear = state.filters.year;
            view.querySelectorAll('[data-filter]').forEach(function (control) {
                state.filters[control.dataset.filter] = control.value;
            });
            if (previousYear !== state.filters.year) {
                state.filters.from = '';
                state.filters.to = '';
            }
            state.page = 1;
            render();
        });
    }

    function emptyState(title, text) {
        return '<section class="acc-empty"><strong>' + escapeHtml(title) + '</strong><span>' + escapeHtml(text) + '</span></section>';
    }

    function paginated(rows) {
        var pages = Math.max(1, Math.ceil(rows.length / state.perPage));
        state.page = Math.min(state.page, pages);
        var start = (state.page - 1) * state.perPage;
        return {
            rows: rows.slice(start, start + state.perPage),
            pages: pages,
            start: start,
            total: rows.length
        };
    }

    function pagination(data) {
        if (data.total <= state.perPage) return '';
        return '<div class="acc-pagination"><span class="acc-pagination__label">Seite ' + state.page + ' von ' +
            data.pages + ' · ' + data.total + ' Einträge</span>' +
            '<div class="acc-inline"><button type="button" class="acc-btn acc-btn--secondary acc-btn--small" data-page="-1"' +
            (state.page === 1 ? ' disabled' : '') + '>Zurück</button>' +
            '<button type="button" class="acc-btn acc-btn--secondary acc-btn--small" data-page="1"' +
            (state.page === data.pages ? ' disabled' : '') + '>Weiter</button></div></div>';
    }

    function bindPagination(render) {
        view.querySelectorAll('[data-page]').forEach(function (button) {
            button.addEventListener('click', function () {
                state.page += Number(button.dataset.page);
                render();
            });
        });
    }

    function aggregateEur() {
        var totals = {};
        state.bookings.filter(function (booking) {
            return inRange(booking) && booking.status === 'POSTED' && booking.payment_date;
        }).forEach(function (booking) {
            var entries = booking.entries || [];
            if (!entries.length) {
                var key = booking.eur_category_id ? String(booking.eur_category_id) : 'none';
                totals[key] = (totals[key] || 0) + Number(booking.gross_amount || 0);
                return;
            }
            entries.forEach(function (entry) {
                var category = state.categories.find(function (item) { return String(item.id) === String(entry.eur_category_id); });
                if (!category) return;
                var value = Number(entry.amount || 0) * (entry.side === category.report_side ? 1 : -1);
                var key = String(category.id);
                totals[key] = (totals[key] || 0) + value;
            });
        });
        return totals;
    }

    function monthlySeries() {
        var months = Array.from({ length: 12 }, function (_, index) {
            return { month: index + 1, income: 0, expense: 0 };
        });
        filteredBookings().forEach(function (booking) {
            if (booking.status !== 'POSTED' || !booking.payment_date) return;
            var month = Number(String(booking.payment_date).slice(5, 7));
            if (booking.booking_type === 'INCOME') months[month - 1].income += Number(booking.gross_amount);
            if (booking.booking_type === 'EXPENSE') months[month - 1].expense += Number(booking.gross_amount);
        });
        return months;
    }

    function dashboard() {
        var render = function () {
            var rows = filteredBookings().filter(function (booking) { return booking.status === 'POSTED'; });
            var income = rows.filter(function (row) { return row.booking_type === 'INCOME'; })
                .reduce(function (sum, row) { return sum + Number(row.gross_amount || 0); }, 0);
            var expense = rows.filter(function (row) { return row.booking_type === 'EXPENSE'; })
                .reduce(function (sum, row) { return sum + Number(row.gross_amount || 0); }, 0);
            var outgoingOpen = state.invoices.filter(function (invoice) {
                var invoiceDate = String(invoice.invoice_date || '');
                return invoice.invoice_direction === 'OUTGOING' && Number(invoice.open_amount) > 0 && invoice.status !== 'CANCELLED';
            }).filter(function (invoice) { return invoiceInRange(invoice); });
            var incomingOpen = state.invoices.filter(function (invoice) {
                return invoice.invoice_direction === 'INCOMING' && Number(invoice.open_amount) > 0 && invoice.status !== 'CANCELLED';
            }).filter(function (invoice) { return invoiceInRange(invoice); });
            var unclassified = state.invoices.filter(function (invoice) {
                return !invoice.account_id || !invoice.eur_category_id;
            }).filter(function (invoice) { return invoiceInRange(invoice); });
            var unallocated = state.payments.filter(function (payment) {
                return !Array.isArray(payment.allocations) || payment.allocations.length === 0;
            });
            var series = monthlySeries();
            var max = Math.max.apply(null, series.map(function (item) { return Math.max(item.income, item.expense); }).concat([1]));
            var categoryTotals = aggregateEur();
            var expenseCategories = state.categories.filter(function (category) {
                return ['OPERATING_EXPENSE', 'NON_DEDUCTIBLE_EXPENSE', 'DEPRECIATION', 'INPUT_VAT'].includes(category.section)
                    && Number(categoryTotals[String(category.id)] || 0) !== 0;
            }).sort(function (a, b) {
                return Math.abs(categoryTotals[String(b.id)]) - Math.abs(categoryTotals[String(a.id)]);
            });
            var maxCategory = Math.max.apply(null, expenseCategories.map(function (category) {
                return Math.abs(categoryTotals[String(category.id)]);
            }).concat([1]));

            view.innerHTML = filtersHtml({ status: true }) +
                '<div class="acc-grid acc-grid--kpi">' +
                kpi('Betriebseinnahmen', money(income), 'Nur verbuchte Zahlungszuflüsse', 'positive') +
                kpi('Betriebsausgaben', money(expense), 'Nur verbuchte Zahlungsabflüsse', 'negative') +
                kpi('Vorläufiger Gewinn', money(income - expense), 'EÜR-naher Zahlungsüberschuss', income - expense >= 0 ? 'positive' : 'negative') +
                kpi('Offene Ausgangsrechnungen', money(outgoingOpen.reduce(sumOpen, 0)), outgoingOpen.length + ' Rechnungen', 'warning') +
                kpi('Offene Eingangsrechnungen', money(incomingOpen.reduce(sumOpen, 0)), incomingOpen.length + ' Rechnungen', 'warning') +
                kpi('Nicht zugeordnete Zahlungen', String(unallocated.length), 'Zahlungen ohne Rechnungsallokation', unallocated.length ? 'warning' : '') +
                kpi('Nicht klassifizierte Rechnungen', String(unclassified.length), 'Konto oder EÜR-Kategorie fehlt', unclassified.length ? 'warning' : '') +
                kpi('Nicht verbuchte Belege', String(unassignedVouchers().length), 'Belege ohne Buchungszuordnung') +
                '</div><div class="acc-grid acc-grid--charts" style="margin-top:1rem">' +
                card('Einnahmen und Ausgaben', '<div class="acc-legend"><span>Einnahmen</span><span>Ausgaben</span></div>' +
                    '<div class="acc-chart">' + series.map(function (item) {
                        return '<div class="acc-chart__column"><div class="acc-chart__bars">' +
                            '<span class="acc-chart__bar" style="height:' + (item.income / max * 100) + '%" title="' + escapeHtml(money(item.income)) + '"></span>' +
                            '<span class="acc-chart__bar acc-chart__bar--expense" style="height:' + (item.expense / max * 100) + '%" title="' + escapeHtml(money(item.expense)) + '"></span>' +
                            '</div><span class="acc-chart__month">' + String(item.month).padStart(2, '0') + '</span></div>';
                    }).join('') + '</div>') +
                card('Betriebsausgaben nach EÜR-Kategorie', expenseCategories.length
                    ? '<div class="acc-bar-list">' + expenseCategories.slice(0, 8).map(function (category) {
                        var value = Math.abs(categoryTotals[String(category.id)]);
                        return '<div class="acc-bar-row"><span>' + escapeHtml(category.name) + '</span>' +
                            '<span class="acc-bar-track"><span class="acc-bar-fill" style="width:' + (value / maxCategory * 100) + '%"></span></span>' +
                            '<strong class="acc-money">' + escapeHtml(money(value)) + '</strong></div>';
                    }).join('') + '</div>'
                    : emptyMini('Noch keine Ausgaben im Zeitraum.')) +
                card('Monatliche Gewinnentwicklung', '<div class="acc-chart">' + series.map(function (item) {
                    var value = item.income - item.expense;
                    return '<div class="acc-chart__column"><div class="acc-chart__bars">' +
                        '<span class="acc-chart__bar' + (value < 0 ? ' acc-chart__bar--expense' : '') + '" style="height:' +
                        Math.max(2, Math.abs(value) / Math.max(1, max) * 100) + '%" title="' + escapeHtml(money(value)) + '"></span>' +
                        '</div><span class="acc-chart__month">' + String(item.month).padStart(2, '0') + '</span></div>';
                }).join('') + '</div>') +
                card('Einnahmenstruktur', incomeStructure(categoryTotals)) +
                '</div>';
            bindFilters(render);
        };
        render();
    }

    function sumOpen(sum, invoice) {
        return sum + Number(invoice.open_amount || 0);
    }

    function invoiceInRange(invoice) {
        var range = bookingDateRange();
        var date = String(invoice.invoice_date || '').slice(0, 10);
        return date >= range.from && date <= range.to;
    }

    function unassignedVouchers() {
        var assigned = state.bookings.map(function (booking) { return String(booking.voucher_id || ''); });
        return state.vouchers.filter(function (voucher) {
            return !assigned.includes(String(voucher.id)) && !(
                voucher.source_type && voucher.source_type !== 'manual' && voucher.source_id
            );
        });
    }

    function kpi(label, value, hint, tone) {
        return '<article class="acc-card"><div class="acc-kpi__label">' + escapeHtml(label) +
            '</div><div class="acc-kpi__value ' + (tone ? 'acc-' + tone : '') + '">' + escapeHtml(value) +
            '</div><div class="acc-kpi__hint">' + escapeHtml(hint) + '</div></article>';
    }

    function card(title, body) {
        return '<section class="acc-card"><div class="acc-card__header"><h2 class="acc-card__title">' +
            escapeHtml(title) + '</h2></div>' + body + '</section>';
    }

    function emptyMini(text) {
        return '<p class="acc-muted">' + escapeHtml(text) + '</p>';
    }

    function incomeStructure(totals) {
        var incomeCategories = state.categories.filter(function (category) {
            return category.section === 'BUSINESS_INCOME' && Number(totals[String(category.id)] || 0) !== 0;
        }).sort(function (a, b) { return Number(totals[String(b.id)]) - Number(totals[String(a.id)]); });
        if (!incomeCategories.length) return emptyMini('Noch keine Einnahmen im Zeitraum.');
        var max = Math.max.apply(null, incomeCategories.map(function (category) { return Number(totals[String(category.id)]); }));
        return '<div class="acc-bar-list">' + incomeCategories.map(function (category) {
            var amount = Number(totals[String(category.id)]);
            return '<div class="acc-bar-row"><span>' + escapeHtml(category.name) + '</span>' +
                '<span class="acc-bar-track"><span class="acc-bar-fill" style="width:' + (amount / max * 100) + '%"></span></span>' +
                '<strong class="acc-money">' + escapeHtml(money(amount)) + '</strong></div>';
        }).join('') + '</div>';
    }

    function bookingTable(type) {
        var accounts = byId(state.accounts);
        var categories = byId(state.categories);
        var rows = filteredBookings(type);
        var title = type === 'INCOME' ? 'Einnahmen' : type === 'EXPENSE' ? 'Ausgaben' : 'Alle Buchungen';
        var render = function () {
            rows = filteredBookings(type);
            var data = paginated(rows);
            view.innerHTML = filtersHtml({ status: true, search: true }) +
                '<section class="acc-table-card"><div class="acc-card__header" style="padding:1rem 1rem 0"><h2 class="acc-card__title">' +
                escapeHtml(title) + '</h2><span class="acc-card__meta">' + data.total + ' Datensätze</span></div>' +
                (data.rows.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr>' +
                    '<th>Buchungsnr.</th><th>Buchungsdatum</th><th>Zahlungsdatum</th><th>Beschreibung</th><th>Konto</th><th>Kategorie</th>' +
                    '<th>Typ</th><th class="acc-money">Betrag</th><th class="acc-money">Steuer</th><th>Status</th><th>Aktionen</th></tr></thead><tbody>' +
                    data.rows.map(function (booking) {
                        var account = accounts[String(booking.account_id)];
                        var category = categories[String(booking.eur_category_id)];
                        return '<tr><td><a class="acc-nowrap" href="/finance/accounting/bookings/' + Number(booking.id) + '">' +
                            escapeHtml(booking.booking_number) + '</a></td><td>' + dateLabel(booking.booking_date) + '</td><td>' +
                            dateLabel(booking.payment_date) + '</td><td>' + escapeHtml(booking.description) +
                            '<div class="acc-muted">' + escapeHtml(booking.voucher_reference || 'Kein Beleg') + '</div></td><td>' +
                            (account ? escapeHtml(account.account_number + ' · ' + account.name) : 'Nicht zugeordnet') + '</td><td>' +
                            (category ? escapeHtml(category.name) : 'Nicht zugeordnet') + '</td><td>' + escapeHtml(bookingType(booking)) +
                            '</td><td class="acc-money">' + escapeHtml(money(booking.gross_amount)) + '</td><td class="acc-money">' +
                            escapeHtml(money(booking.tax_amount)) + '</td><td>' + statusBadge(booking.status) + '</td><td>' +
                            bookingActions(booking) + '</td></tr>';
                    }).join('') + '</tbody></table></div>' : emptyState('Keine Buchungen', 'Für den gewählten Zeitraum existieren keine Buchungen.')) +
                pagination(data) + '</section>';
            bindFilters(render);
            bindPagination(render);
            bindBookingActions();
        };
        render();
    }

    function bookingActions(booking) {
        var actions = '<a class="acc-btn acc-btn--secondary acc-btn--small" href="/finance/accounting/bookings/' + Number(booking.id) + '">Details</a>';
        if (!canManage) return actions;
        if (booking.status === 'DRAFT') {
            actions += '<button class="acc-btn acc-btn--secondary acc-btn--small" type="button" data-edit-booking="' + Number(booking.id) + '">Bearbeiten</button>';
            actions += '<button class="acc-btn acc-btn--primary acc-btn--small" type="button" data-post-booking="' + Number(booking.id) + '">Verbuchen</button>';
        } else if (booking.status === 'POSTED') {
            actions += '<button class="acc-btn acc-btn--danger acc-btn--small" type="button" data-reverse-booking="' + Number(booking.id) + '">Stornieren</button>';
        }
        return '<div class="acc-actions">' + actions + '</div>';
    }

    function bindBookingActions() {
        view.querySelectorAll('[data-post-booking]').forEach(function (button) {
            button.addEventListener('click', function () { postBooking(Number(button.dataset.postBooking)); });
        });
        view.querySelectorAll('[data-reverse-booking]').forEach(function (button) {
            button.addEventListener('click', function () { reverseBooking(Number(button.dataset.reverseBooking)); });
        });
        view.querySelectorAll('[data-edit-booking]').forEach(function (button) {
            button.addEventListener('click', function () { editDraftBooking(Number(button.dataset.editBooking)); });
        });
    }

    function editDraftBooking(id) {
        var booking = state.bookings.find(function (item) { return Number(item.id) === id; });
        if (!booking) return;
        var accountOptions = state.accounts.filter(activeAccount).map(function (account) {
            return '<option value="' + Number(account.id) + '"' + (Number(account.id) === Number(booking.account_id) ? ' selected' : '') + '>' +
                escapeHtml(account.account_number + ' · ' + account.name) + '</option>';
        }).join('');
        var categoryOptions = state.categories.filter(activeCategory).map(function (category) {
            return '<option value="' + Number(category.id) + '"' + (Number(category.id) === Number(booking.eur_category_id) ? ' selected' : '') + '>' +
                escapeHtml(category.name) + '</option>';
        }).join('');
        var body = '<div class="acc-modal-grid">' +
            '<label class="acc-field"><span class="acc-label">Buchungstyp</span><select class="acc-select" id="draftType"><option value="INCOME">Einnahme</option><option value="EXPENSE">Ausgabe</option></select></label>' +
            modalDate('draftBookingDate', 'Buchungsdatum', booking.booking_date) +
            modalDate('draftPaymentDate', 'Zahlungsdatum', booking.payment_date || booking.booking_date) +
            modalDate('draftVoucherDate', 'Belegdatum', booking.voucher_date) +
            '<label class="acc-field acc-field--full"><span class="acc-label">Beschreibung</span><textarea class="acc-textarea" id="draftDescription">' + escapeHtml(booking.description) + '</textarea></label>' +
            '<label class="acc-field"><span class="acc-label">Konto</span><select class="acc-select" id="draftAccount">' + accountOptions + '</select></label>' +
            '<label class="acc-field"><span class="acc-label">EÜR-Kategorie</span><select class="acc-select" id="draftCategory">' + categoryOptions + '</select></label>' +
            modalMoney('draftNet', 'Netto', booking.net_amount) + modalMoney('draftTax', 'Umsatzsteuer', booking.tax_amount) + modalMoney('draftGross', 'Brutto', booking.gross_amount) +
            '</div>';
        adminOpenModal('Buchungsentwurf bearbeiten', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                try {
                    await request('booking_update', { method: 'PATCH', replacements: { id: id }, body: {
                        booking_type: document.getElementById('draftType').value,
                        booking_date: document.getElementById('draftBookingDate').value,
                        payment_date: document.getElementById('draftPaymentDate').value,
                        voucher_date: document.getElementById('draftVoucherDate').value,
                        description: document.getElementById('draftDescription').value.trim(),
                        account_id: integer(document.getElementById('draftAccount').value),
                        eur_category_id: integer(document.getElementById('draftCategory').value),
                        net_amount: decimal(document.getElementById('draftNet').value),
                        tax_amount: decimal(document.getElementById('draftTax').value),
                        gross_amount: decimal(document.getElementById('draftGross').value),
                        currency_code: booking.currency_code || 'EUR'
                    } });
                    adminCloseModal(); notify('success', 'Entwurf aktualisiert.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.getElementById('draftType').value = booking.booking_type;
    }

    function modalDate(id, label, value) {
        return '<label class="acc-field"><span class="acc-label">' + escapeHtml(label) + '</span><input class="acc-input" id="' + id +
            '" type="date" value="' + escapeHtml(String(value || '').slice(0, 10)) + '"></label>';
    }

    function modalMoney(id, label, value) {
        return '<label class="acc-field"><span class="acc-label">' + escapeHtml(label) + '</span><input class="acc-input" id="' + id +
            '" inputmode="decimal" value="' + escapeHtml(String(value || '0.00').replace('.', ',')) + '"></label>';
    }

    async function postBooking(id) {
        adminOpenModal('Buchung verbuchen?', '<p>Die Buchung wird endgültig verbucht und kann danach nur über eine nachvollziehbare Stornierung korrigiert werden.</p>', {
            type: 'form',
            buttons: [
                { label: 'Verbuchen', variant: 'primary', onClick: async function () {
                    try {
                        await request('booking_post', { method: 'POST', replacements: { id: id } });
                        adminCloseModal();
                        notify('success', 'Buchung wurde verbucht.');
                        await reload();
                    } catch (error) { notify('error', error.message); }
                } },
                { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
            ]
        });
    }

    function reverseBooking(id) {
        var body = '<label class="acc-field"><span class="acc-label">Stornodatum</span><input class="acc-input" type="date" id="reverseDate" value="' + today() + '"></label>' +
            '<label class="acc-field" style="margin-top:.75rem"><span class="acc-label">Grund</span><textarea class="acc-textarea" id="reverseReason" required></textarea></label>';
        adminOpenModal('Buchung stornieren', body, {
            type: 'form',
            buttons: [
                { label: 'Stornieren', variant: 'danger', onClick: async function () {
                    var reason = document.getElementById('reverseReason').value.trim();
                    if (!reason) { notify('error', 'Bitte einen Stornogrund angeben.'); return; }
                    try {
                        await request('booking_reverse', {
                            method: 'POST', replacements: { id: id },
                            body: { reversal_date: document.getElementById('reverseDate').value, reason: reason }
                        });
                        adminCloseModal();
                        notify('success', 'Stornobuchung wurde erzeugt.');
                        await reload();
                    } catch (error) { notify('error', error.message); }
                } },
                { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
            ]
        });
    }

    function bookingForm() {
        var accountOptions = state.accounts.filter(function (account) {
            return activeAccount(account) && accountFitsType(account, 'INCOME');
        }).map(optionAccount).join('');
        var categoryOptions = state.categories.filter(activeCategory).map(optionCategory).join('');
        var voucherOptions = state.vouchers.map(function (voucher) {
            return '<option value="' + Number(voucher.id) + '">' + escapeHtml(voucher.reference + ' · ' + dateLabel(voucher.voucher_date)) + '</option>';
        }).join('');
        view.innerHTML = '<div class="acc-grid acc-grid--forms"><form class="acc-form-card" id="bookingForm" novalidate>' +
            '<div class="acc-form-grid">' +
            field('select', 'booking_type', 'Buchungstyp', '<option value="INCOME">Einnahme</option><option value="EXPENSE">Ausgabe</option>') +
            field('date', 'booking_date', 'Buchungsdatum', '', today()) +
            field('date', 'payment_date', 'Zahlungsdatum', '', today()) +
            field('date', 'voucher_date', 'Belegdatum', '', today()) +
            field('textarea', 'description', 'Beschreibung') +
            field('select', 'account_id', 'SKR04-Konto', '<option value="">Bitte auswählen</option>' + accountOptions) +
            '<div id="accountHint" class="acc-alert acc-field--full">Bitte ein Konto wählen. Die EÜR-Kategorie wird aus der Kontenzuordnung vorausgewählt.</div>' +
            field(
                'select',
                'eur_category_id',
                'EÜR-Kategorie',
                categoryOptions
                    ? '<option value="">Bitte auswählen</option>' + categoryOptions
                    : '<option value="">Keine EÜR-Kategorien vorhanden</option>'
            ) +
            (categoryOptions ? '' : '<div class="acc-alert acc-alert--warning acc-field--full">Es sind keine aktiven EÜR-Kategorien vorhanden. ' +
                '<a href="/finance/accounting/settings">In den Einstellungen anlegen</a> oder Migration <code>migration_0020_seed_default_eur_categories.sql</code> ausführen.</div>') +
            field('text', 'net_amount', 'Netto', '', '', 'data-money-input') +
            (isVatLiable()
                ? field('text', 'tax_rate', 'Umsatzsteuersatz (%)', '', '19,00', 'data-tax-rate inputmode=\"decimal\"') +
                    field('text', 'tax_amount', 'Umsatzsteuer', '', '', 'data-money-input')
                : '<input type="hidden" name="tax_rate" id="field_tax_rate" value="0">' +
                    '<input type="hidden" name="tax_amount" id="field_tax_amount" value="0,00">' +
                    '<div class="acc-alert acc-field--full">Kleinunternehmerregelung nach § 19 UStG: Es wird keine Umsatzsteuer ausgewiesen oder abgeführt.</div>') +
            field('text', 'gross_amount', 'Brutto', '', '', 'data-money-input') +
            field('select', 'voucher_id', 'Beleg', '<option value="">Kein Beleg</option>' + voucherOptions) +
            '<input type="hidden" name="invoice_link_id" id="field_invoice_link_id" value="">' +
            '<div id="voucherPaymentHint" class="acc-alert acc-field--full" hidden></div>' +
            field('textarea', 'notes', 'Interne Notiz') +
            '</div><div class="acc-form-actions"><a class="acc-btn acc-btn--secondary" href="/finance/accounting/bookings">Abbrechen</a>' +
            (canManage ? '<button class="acc-btn acc-btn--secondary" type="button" id="saveBookingDraft">Als Entwurf speichern</button><button class="acc-btn acc-btn--primary" type="submit">Direkt verbuchen</button>' : '') +
            '</div><div id="bookingFormError" class="acc-form-error" role="alert"></div></form>' +
            card('Hinweis zur EÜR', '<p class="acc-muted">Einnahmen und Ausgaben werden erst anhand des tatsächlichen Zahlungsdatums steuerlich wirksam. Die Betragsfelder werden als Dezimalwerte verarbeitet; automatische Steuerwerte bleiben nachvollziehbar korrigierbar.</p>') +
            '</div>';
        bindBookingForm();
    }

    function field(type, name, label, options, value, extra) {
        var attrs = ' id="field_' + escapeHtml(name) + '" name="' + escapeHtml(name) + '" class="acc-' +
            (type === 'select' ? 'select' : type === 'textarea' ? 'textarea' : 'input') + '" ' + (extra || '');
        var control;
        if (type === 'select') control = '<select' + attrs + '>' + options + '</select>';
        else if (type === 'textarea') control = '<textarea' + attrs + '>' + escapeHtml(value || '') + '</textarea>';
        else control = '<input' + attrs + ' type="' + escapeHtml(type) + '" value="' + escapeHtml(value || '') + '">';
        return '<label class="acc-field' + (type === 'textarea' ? ' acc-field--full' : '') + '"><span class="acc-label">' +
            escapeHtml(label) + '</span>' + control + '</label>';
    }

    function activeAccount(account) { return Boolean(Number(account.is_active)); }
    function activeCategory(category) { return Boolean(Number(category.is_active)); }
    function optionAccount(account) {
        return '<option value="' + Number(account.id) + '" data-character="' + escapeHtml(account.account_character || '') + '">' +
            escapeHtml(account.account_number + ' · ' + account.name) + '</option>';
    }
    function optionCategory(category) {
        return '<option value="' + Number(category.id) + '">' + escapeHtml(category.code + ' · ' + category.name) + '</option>';
    }

    function accountFitsType(account, bookingType) {
        if (bookingType === 'INCOME') {
            return account.account_character === 'REVENUE' || Number(account.is_revenue_account) === 1;
        }
        if (bookingType === 'EXPENSE') {
            return account.account_character === 'EXPENSE' || Number(account.is_expense_account) === 1;
        }
        return true;
    }

    function bindBookingForm() {
        var form = document.getElementById('bookingForm');
        var net = document.getElementById('field_net_amount');
        var tax = document.getElementById('field_tax_amount');
        var gross = document.getElementById('field_gross_amount');
        var rate = document.getElementById('field_tax_rate');
        var account = document.getElementById('field_account_id');
        var category = document.getElementById('field_eur_category_id');
        var error = document.getElementById('bookingFormError');
        var type = document.getElementById('field_booking_type');
        var voucher = document.getElementById('field_voucher_id');
        if (!form) return;
        if (category.options.length <= 1) {
            category.disabled = true;
        }

        function updateAccountOptions() {
            var selected = account.value;
            account.innerHTML = '<option value="">Bitte auswählen</option>' + state.accounts.filter(function (item) {
                return activeAccount(item) && accountFitsType(item, type.value);
            }).map(optionAccount).join('');
            if (account.querySelector('option[value="' + selected + '"]')) account.value = selected;
            account.dispatchEvent(new Event('change'));
        }

        function calculate(source) {
            var netValue = Number(decimal(net.value));
            var taxRate = Number(String(rate.value).replace(',', '.'));
            var taxValue = Number(decimal(tax.value));
            if (source === 'gross' && Number.isFinite(Number(decimal(gross.value))) && Number.isFinite(taxRate)) {
                var grossValue = Number(decimal(gross.value));
                var base = grossValue / (1 + taxRate / 100);
                net.value = base.toFixed(2).replace('.', ',');
                tax.value = (grossValue - base).toFixed(2).replace('.', ',');
            } else if (Number.isFinite(netValue) && Number.isFinite(taxRate)) {
                taxValue = Math.round(netValue * taxRate) / 100;
                tax.value = taxValue.toFixed(2).replace('.', ',');
                gross.value = (netValue + taxValue).toFixed(2).replace('.', ',');
            }
        }
        net.addEventListener('input', function () { calculate('net'); });
        rate.addEventListener('input', function () { calculate('net'); });
        gross.addEventListener('input', function () { calculate('gross'); });
        type.addEventListener('change', updateAccountOptions);
        voucher.addEventListener('change', function () {
            applyVoucherDefaults(voucher.value, {
                type: type,
                voucherDate: document.getElementById('field_voucher_date'),
                bookingDate: document.getElementById('field_booking_date'),
                paymentDate: document.getElementById('field_payment_date'),
                description: document.getElementById('field_description'),
                account: account,
                category: category,
                net: net,
                tax: tax,
                gross: gross,
                invoiceLink: document.getElementById('field_invoice_link_id'),
                paymentHint: document.getElementById('voucherPaymentHint'),
                updateAccountOptions: updateAccountOptions
            });
        });
        account.addEventListener('change', function () {
            var selected = state.accounts.find(function (item) { return String(item.id) === account.value; });
            var hint = document.getElementById('accountHint');
            if (!selected) { hint.textContent = 'Bitte ein Konto wählen.'; return; }
            hint.textContent = selected.account_number + ' · ' + selected.name + ' · ' + (selected.account_class || 'Keine Kontenklasse');
            if (selected.eur_category_id) {
                category.value = String(selected.eur_category_id);
            } else {
                hint.textContent += '. Bitte EÜR-Kategorie separat auswählen.';
            }
        });

        async function save(status) {
            error.textContent = '';
            var payload = Object.fromEntries(new FormData(form).entries());
            payload.net_amount = decimal(payload.net_amount);
            payload.tax_amount = decimal(payload.tax_amount);
            payload.gross_amount = decimal(payload.gross_amount);
            payload.status = status;
            payload.currency_code = 'EUR';
            payload.account_id = integer(payload.account_id);
            payload.eur_category_id = integer(payload.eur_category_id);
            payload.voucher_id = payload.voucher_id ? integer(payload.voucher_id) : null;
            payload.invoice_link_id = payload.invoice_link_id ? integer(payload.invoice_link_id) : null;
            delete payload.tax_rate;
            delete payload.notes;
            var missing = [];
            if (!payload.description) missing.push('Beschreibung');
            if (!payload.account_id) missing.push('SKR04-Konto');
            if (!payload.eur_category_id) missing.push('EÜR-Kategorie');
            if (Number(payload.net_amount) < 0 || Number(payload.gross_amount) <= 0) missing.push('gültige Beträge');
            if (missing.length) {
                error.textContent = 'Bitte ergänzen: ' + missing.join(', ') + '.';
                return;
            }
            if (Number(payload.net_amount) + Number(payload.tax_amount) !== Number(payload.gross_amount)) {
                error.textContent = 'Brutto muss exakt Netto plus Umsatzsteuer entsprechen.';
                return;
            }
            try {
                var data = await request('bookings', { method: 'POST', body: payload });
                notify('success', status === 'POSTED' ? 'Buchung wurde erstellt und verbucht.' : 'Buchungsentwurf wurde gespeichert.');
                window.location.href = '/finance/accounting/bookings/' + Number(data.booking.id);
            } catch (requestError) { error.textContent = requestError.message; }
        }
        form.addEventListener('submit', function (event) { event.preventDefault(); save('POSTED'); });
        var draft = document.getElementById('saveBookingDraft');
        if (draft) draft.addEventListener('click', function () { save('DRAFT'); });
    }

    function applyVoucherDefaults(voucherId, fields) {
        var voucher = state.vouchers.find(function (item) {
            return String(item.id) === String(voucherId);
        });
        if (!voucher) {
            fields.invoiceLink.value = '';
            fields.paymentHint.hidden = true;
            setBookingSubmitEnabled(true);
            return;
        }
        var invoice = state.invoices.find(function (item) {
            if (voucher.source_type === 'invoice') {
                return String(item.id) === String(voucher.source_id);
            }
            return String(item.source_type) === String(voucher.source_type)
                && String(item.source_id) === String(voucher.source_id);
        });
        fields.voucherDate.value = String(voucher.voucher_date || '').slice(0, 10);
        if (!invoice) {
            fields.invoiceLink.value = '';
            fields.paymentHint.hidden = true;
            setBookingSubmitEnabled(true);
            notify('info', 'Beleg ausgewählt. Keine Rechnungsdaten für eine automatische Übernahme vorhanden.');
            return;
        }
        var incoming = invoice.invoice_direction === 'INCOMING';
        fields.type.value = incoming ? 'EXPENSE' : 'INCOME';
        fields.updateAccountOptions();
        fields.bookingDate.value = String(invoice.invoice_date || voucher.voucher_date || '').slice(0, 10);
        fields.paymentDate.value = '';
        fields.description.value = (incoming ? 'Eingangsrechnung' : 'Ausgangsrechnung') +
            ' ' + (invoice.invoice_number || voucher.reference) +
            (invoice.counterparty_name ? ' · ' + invoice.counterparty_name : '');
        fields.net.value = String(invoice.net_amount || '0.00').replace('.', ',');
        fields.tax.value = isVatLiable()
            ? String(invoice.tax_amount || '0.00').replace('.', ',')
            : '0,00';
        fields.gross.value = isVatLiable()
            ? String(invoice.gross_amount || '0.00').replace('.', ',')
            : String(invoice.gross_amount || invoice.net_amount || '0.00').replace('.', ',');
        fields.invoiceLink.value = String(invoice.id);
        if (invoice.account_id && fields.account.querySelector('option[value="' + invoice.account_id + '"]')) {
            fields.account.value = String(invoice.account_id);
            fields.account.dispatchEvent(new Event('change'));
        }
        if (invoice.eur_category_id && fields.category.querySelector('option[value="' + invoice.eur_category_id + '"]')) {
            fields.category.value = String(invoice.eur_category_id);
        }
        var payments = invoicePayments(invoice).filter(function (payment) {
            return payment.status === 'SETTLED';
        }).sort(function (a, b) {
            return String(b.payment_date).localeCompare(String(a.payment_date));
        });
        if (payments.length) {
            var latest = payments[0];
            var allocation = (latest.allocations || []).find(function (item) {
                return String(item.invoice_link_id) === String(invoice.id);
            });
            fields.paymentDate.value = String(latest.payment_date || '').slice(0, 10);
            var allocatedAmount = Number(allocation ? allocation.amount : latest.amount);
            var invoiceGross = Number(invoice.gross_amount || 0);
            var invoiceTax = Number(invoice.tax_amount || 0);
            var allocatedTax = invoiceGross > 0
                ? Math.round(invoiceTax * allocatedAmount / invoiceGross * 100) / 100
                : 0;
            fields.net.value = (allocatedAmount - allocatedTax).toFixed(2).replace('.', ',');
            fields.tax.value = (isVatLiable() ? allocatedTax : 0).toFixed(2).replace('.', ',');
            fields.gross.value = allocatedAmount.toFixed(2).replace('.', ',');
            fields.paymentHint.hidden = false;
            fields.paymentHint.className = 'acc-alert acc-alert--warning acc-field--full';
            fields.paymentHint.innerHTML = '<strong>' + payments.length + ' vorhandene Rechnungszahlung' +
                (payments.length === 1 ? '' : 'en') + '</strong><div style="margin-top:.45rem">' +
                payments.map(function (payment) {
                    var item = (payment.allocations || []).find(function (allocation) {
                        return String(allocation.invoice_link_id) === String(invoice.id);
                    });
                    var booking = state.bookings.find(function (candidate) {
                        return candidate.source_type === 'payment' && String(candidate.source_id) === String(payment.id)
                            && candidate.status !== 'CANCELLED';
                    });
                    return '<div class="acc-actions" style="justify-content:space-between;margin-top:.35rem"><span>' +
                        dateLabel(payment.payment_date) + ' · ' + money(item ? item.amount : payment.amount) + '</span>' +
                        (booking ? '<a class="acc-btn acc-btn--secondary acc-btn--small" href="/finance/accounting/bookings/' +
                            Number(booking.id) + '">Buchung ' + escapeHtml(booking.booking_number) + ' öffnen</a>' : '') +
                        '</div>';
                }).join('') + '</div><p style="margin:.55rem 0 0">Diese Zahlung ist bereits steuerlich verbucht. Eine zusätzliche manuelle Buchung wäre eine Doppelverbuchung.</p>';
            setBookingSubmitEnabled(false);
            notify('info', 'Vorhandene Rechnungszahlung übernommen und mit der Zahlungsbuchung verknüpft.');
        } else {
            fields.paymentDate.value = '';
            fields.paymentHint.hidden = true;
            setBookingSubmitEnabled(true);
            notify(
                'info',
                'Rechnungsdaten übernommen. Bitte Zahlungsdatum erst nach dem tatsächlichen Zahlungsfluss ergänzen.'
            );
        }
    }

    function setBookingSubmitEnabled(enabled) {
        var form = document.getElementById('bookingForm');
        if (!form) return;
        form.querySelectorAll('button[type="submit"], #saveBookingDraft').forEach(function (button) {
            button.disabled = !enabled;
            button.title = enabled ? '' : 'Für diese Rechnung besteht bereits eine Zahlungsbuchung.';
        });
    }

    function bookingDetail() {
        var bookingId = Number(config.booking_id);
        var booking = state.bookings.find(function (item) { return Number(item.id) === bookingId; });
        if (!booking) {
            view.innerHTML = emptyState('Buchung nicht gefunden', 'Die angeforderte Buchung ist nicht vorhanden oder wurde nicht geladen.');
            return;
        }
        var account = byId(state.accounts)[String(booking.account_id)];
        var category = byId(state.categories)[String(booking.eur_category_id)];
        var invoice = byId(state.invoices)[String(booking.invoice_link_id)];
        view.innerHTML = '<div class="acc-detail-header"><div><h2 class="acc-title">' + escapeHtml(booking.booking_number) +
            '</h2><p class="acc-muted">' + escapeHtml(booking.description) + '</p></div><div class="acc-inline">' +
            statusBadge(booking.status) + (booking.source_type === 'payment' ? '<span class="acc-badge acc-badge--info">Automatisch aus Zahlung</span>' : '') +
            '</div></div><div class="acc-grid acc-grid--details" style="margin-top:1rem">' +
            card('Buchungsdaten', definition([
                ['Buchungsdatum', dateLabel(booking.booking_date)],
                ['Zahlungsdatum', dateLabel(booking.payment_date)],
                ['Belegdatum', dateLabel(booking.voucher_date)],
                ['Leistungsdatum', dateLabel(booking.performance_date)],
                ['Konto', account ? account.account_number + ' · ' + account.name : 'Nicht zugeordnet'],
                ['EÜR-Kategorie', category ? category.name : 'Nicht zugeordnet'],
                ['Rechnung', invoice ? invoice.invoice_number : 'Keine Verknüpfung'],
                ['Quelle', booking.source_reference || 'Manuell']
            ])) +
            card('Beträge', definition([
                ['Netto', money(booking.net_amount)],
                ['Umsatzsteuer', money(booking.tax_amount)],
                ['Brutto', money(booking.gross_amount)],
                ['Währung', booking.currency_code || 'EUR']
            ])) +
            card('Buchungspositionen', booking.entries && booking.entries.length
                ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Pos.</th><th>Konto</th><th>Seite</th><th class="acc-money">Betrag</th><th>Kategorie</th></tr></thead><tbody>' +
                    booking.entries.map(function (entry) {
                        var entryAccount = byId(state.accounts)[String(entry.account_id)];
                        var entryCategory = byId(state.categories)[String(entry.eur_category_id)];
                        return '<tr><td>' + Number(entry.position) + '</td><td>' + escapeHtml(entryAccount ? entryAccount.account_number + ' · ' + entryAccount.name : entry.account_id) +
                            '</td><td>' + (entry.side === 'DEBIT' ? 'Soll' : 'Haben') + '</td><td class="acc-money">' + money(entry.amount) +
                            '</td><td>' + escapeHtml(entryCategory ? entryCategory.name : '–') + '</td></tr>';
                    }).join('') + '</tbody></table></div>'
                : emptyMini('Keine Positionen vorhanden.')) +
            card('Aktionen', '<div class="acc-actions">' + bookingActions(booking) +
                '<button class="acc-btn acc-btn--secondary" type="button" id="showBookingAudit">Auditprotokoll</button></div>' +
                (booking.status === 'POSTED' ? '<div class="acc-alert acc-alert--warning" style="margin-top:.75rem">Verbuchte Buchungen werden nicht überschrieben. Korrekturen erfolgen ausschließlich über Stornierungen.</div>' : '')) +
            '</div>';
        bindBookingActions();
        document.getElementById('showBookingAudit').addEventListener('click', function () { showAudit('booking', bookingId); });
    }

    function definition(rows) {
        return '<dl class="acc-definition">' + rows.map(function (row, index) {
            return '<dt' + (index === rows.length - 1 ? ' class="acc-total-row"' : '') + '>' + escapeHtml(row[0]) +
                '</dt><dd' + (index === rows.length - 1 ? ' class="acc-total-row"' : '') + '>' + escapeHtml(row[1]) + '</dd>';
        }).join('') + '</dl>';
    }

    async function showAudit(entity, id) {
        try {
            var data = await request('audit', { replacements: { entity_type: entity, id: id } });
            var entries = data.entries || [];
            adminOpenModal('Auditprotokoll', entries.length
                ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Zeitpunkt</th><th>Aktion</th><th>Quelle</th></tr></thead><tbody>' +
                    entries.map(function (item) {
                        return '<tr><td>' + escapeHtml(dateLabel(item.created_at) + ' ' + String(item.created_at).slice(11, 16)) +
                            '</td><td>' + escapeHtml(item.action) + '</td><td>' + escapeHtml(item.actor_type === 'internal' ? 'Intern' : 'Benutzer') + '</td></tr>';
                    }).join('') + '</tbody></table></div>'
                : '<p class="acc-muted">Keine Audit-Einträge vorhanden.</p>', { type: 'info' });
        } catch (error) { notify('error', error.message); }
    }

    function invoicesView() {
        var accounts = byId(state.accounts);
        var categories = byId(state.categories);
        var rows = state.invoices.slice().sort(function (a, b) {
            return String(b.invoice_date).localeCompare(String(a.invoice_date));
        });
        var page = paginated(rows);
        view.innerHTML = '<section class="acc-table-card"><div class="acc-card__header" style="padding:1rem 1rem 0"><div><h2 class="acc-card__title">Rechnungen</h2><span class="acc-card__meta">' +
            rows.length + ' verknüpfte Rechnungen</span></div>' +
            (canManage ? '<div class="acc-actions"><button class="acc-btn acc-btn--secondary" id="syncAllInvoices">Bestehende Rechnungen importieren</button>' +
                '<button class="acc-btn acc-btn--primary" id="incomingInvoiceCreate">Eingangsrechnung erfassen</button></div>' : '') +
            '</div>' + (rows.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr>' +
            '<th>Typ</th><th>Rechnungsnr.</th><th>Gegenpartei</th><th>Datum</th><th class="acc-money">Betrag</th><th class="acc-money">Bezahlt</th>' +
            '<th class="acc-money">Offen</th><th>Zahlungsstatus</th><th>Zuordnung</th><th>Aktionen</th></tr></thead><tbody>' +
            page.rows.map(function (invoice) {
                var paid = Number(invoice.gross_amount) - Number(invoice.open_amount);
                var account = accounts[String(invoice.account_id)];
                var category = categories[String(invoice.eur_category_id)];
                return '<tr><td>' + (invoice.invoice_direction === 'OUTGOING' ? 'Ausgangsrechnung' : 'Eingangsrechnung') +
                    '</td><td>' + escapeHtml(invoice.invoice_number) + '</td><td>' + escapeHtml(invoice.counterparty_name || '–') +
                    '</td><td>' + dateLabel(invoice.invoice_date) + '</td><td class="acc-money">' + money(invoice.gross_amount) +
                    '</td><td class="acc-money">' + money(paid) + '</td><td class="acc-money">' + money(invoice.open_amount) +
                    '</td><td>' + statusBadge(invoice.payment_status) + '</td><td>' +
                    (account ? escapeHtml(account.account_number) : '<span class="acc-badge acc-badge--warning">Konto fehlt</span>') +
                    '<div class="acc-muted">' + (category ? escapeHtml(category.name) : 'Kategorie fehlt') + '</div></td><td><div class="acc-actions">' +
                    (canManage ? '<button class="acc-btn acc-btn--secondary acc-btn--small" type="button" data-classify-invoice="' + Number(invoice.id) + '">Zuordnen</button>' : '') +
                    '<button class="acc-btn acc-btn--secondary acc-btn--small" type="button" data-invoice-detail="' + Number(invoice.id) + '">Details</button>' +
                    '</div></td></tr>';
            }).join('') + '</tbody></table></div>' : emptyState('Keine Rechnungen', 'Es wurden noch keine Rechnungen mit der Buchhaltung verknüpft.')) +
            pagination(page) + '</section>';
        bindPagination(invoicesView);
        bindInvoiceActions();
        var incoming = document.getElementById('incomingInvoiceCreate');
        if (incoming) incoming.addEventListener('click', incomingInvoiceModal);
        var syncAll = document.getElementById('syncAllInvoices');
        if (syncAll) syncAll.addEventListener('click', importExistingInvoices);
    }

    async function importExistingInvoices() {
        adminOpenModal(
            'Bestehende Rechnungen importieren?',
            '<p>Alle vorhandenen Ausgangsrechnungen werden mit der Buchhaltung und ihren PDF-Belegen synchronisiert. Bereits importierte Rechnungen werden nicht dupliziert. Fehlende PDFs werden aus den vorhandenen Rechnungsdaten neu erzeugt.</p>',
            {
                type: 'form',
                buttons: [
                    { label: 'Import starten', variant: 'primary', onClick: async function () {
                        try {
                            var result = await request('invoice_sync_all', { method: 'POST' });
                            adminCloseModal();
                            var message = result.imported + ' importiert, ' + result.unchanged + ' aktualisiert, ' + result.failed + ' fehlgeschlagen.';
                            notify(result.failed ? 'warning' : 'success', message);
                            if (result.failed && Array.isArray(result.results)) {
                                var failures = result.results.filter(function (item) { return item.status === 'failed'; });
                                adminOpenModal('Import mit Hinweisen', '<p>' + escapeHtml(message) + '</p><ul>' +
                                    failures.map(function (item) {
                                        return '<li>Rechnung ' + escapeHtml(item.invoice_number) + ': ' + escapeHtml(item.message || 'Unbekannter Fehler') + '</li>';
                                    }).join('') + '</ul>', { type: 'info' });
                            }
                            await reload();
                        } catch (error) {
                            notify('error', error.message);
                        }
                    } },
                    { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
                ]
            }
        );
    }

    function invoicePayments(invoice) {
        return state.payments.filter(function (payment) {
            return (payment.allocations || []).some(function (allocation) {
                return String(allocation.invoice_link_id) === String(invoice.id);
            });
        });
    }

    function bindInvoiceActions() {
        view.querySelectorAll('[data-classify-invoice]').forEach(function (button) {
            button.addEventListener('click', function () { classifyInvoice(Number(button.dataset.classifyInvoice)); });
        });
        view.querySelectorAll('[data-invoice-detail]').forEach(function (button) {
            button.addEventListener('click', function () {
                var invoice = state.invoices.find(function (item) { return Number(item.id) === Number(button.dataset.invoiceDetail); });
                if (invoice) showInvoiceDetails(invoice);
            });
        });
    }

    function classifyInvoice(id) {
        var invoice = state.invoices.find(function (item) { return Number(item.id) === id; });
        var body = '<div class="acc-modal-grid">' +
            selectField('classAccount', 'Hauptkonto', state.accounts.filter(activeAccount).map(optionAccount).join(''), invoice.account_id) +
            selectField('classCategory', 'EÜR-Kategorie', state.categories.filter(activeCategory).map(optionCategory).join(''), invoice.eur_category_id) +
            selectField('classTaxAccount', 'Steuerkonto', '<option value="">Nicht erforderlich</option>' + state.accounts.filter(activeAccount).map(optionAccount).join(''), invoice.tax_account_id) +
            selectField('classTaxCategory', 'Steuer-EÜR-Kategorie', '<option value="">Nicht erforderlich</option>' + state.categories.filter(activeCategory).map(optionCategory).join(''), invoice.tax_eur_category_id) +
            '</div><p class="acc-form-help">Bei einer steuerpflichtigen Rechnung müssen Steuerkonto und Steuerkategorie vor der Zahlungsverbuchung gesetzt werden.</p>';
        adminOpenModal('Rechnung zuordnen', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                try {
                    await request('invoice_classify', { method: 'PATCH', replacements: { id: id }, body: {
                        account_id: integer(document.getElementById('classAccount').value),
                        eur_category_id: integer(document.getElementById('classCategory').value),
                        tax_account_id: document.getElementById('classTaxAccount').value || null,
                        tax_eur_category_id: document.getElementById('classTaxCategory').value || null
                    } });
                    adminCloseModal();
                    notify('success', 'Rechnungszuordnung gespeichert.');
                    await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.getElementById('periodFrom').addEventListener('change', function () {
            var from = this.value;
            if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
                document.getElementById('periodYear').value = String(from).slice(0, 4);
                document.getElementById('periodTo').min = from;
            }
        });
    }

    function selectField(id, label, options, selected) {
        var selectedValue = String(selected || '');
        setTimeout(function () {
            var control = document.getElementById(id);
            if (control) control.value = selectedValue;
        }, 0);
        return '<label class="acc-field"><span class="acc-label">' + escapeHtml(label) + '</span><select class="acc-select" id="' +
            id + '">' + options + '</select></label>';
    }

    function showInvoiceDetails(invoice) {
        var payments = invoicePayments(invoice);
        var account = byId(state.accounts)[String(invoice.account_id)];
        var category = byId(state.categories)[String(invoice.eur_category_id)];
        var body = definition([
            ['Typ', invoice.invoice_direction === 'OUTGOING' ? 'Ausgangsrechnung' : 'Eingangsrechnung'],
            ['Kunde / Lieferant', invoice.counterparty_name || '–'],
            ['Rechnungsdatum', dateLabel(invoice.invoice_date)],
            ['Bruttobetrag', money(invoice.gross_amount)],
            ['Offener Betrag', money(invoice.open_amount)],
            ['Konto', account ? account.account_number + ' · ' + account.name : 'Nicht zugeordnet'],
            ['EÜR-Kategorie', category ? category.name : 'Nicht zugeordnet']
        ]) + '<h3 style="margin-top:1rem">Zahlungen</h3>' + (payments.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Datum</th><th class="acc-money">Betrag</th><th>Status</th></tr></thead><tbody>' +
            payments.map(function (payment) {
                var allocated = (payment.allocations || []).find(function (allocation) {
                    return String(allocation.invoice_link_id) === String(invoice.id);
                });
                return '<tr><td>' + dateLabel(payment.payment_date) + '</td><td class="acc-money">' + money(allocated ? allocated.amount : payment.amount) +
                    '</td><td>' + statusBadge(payment.status) + '</td></tr>';
            }).join('') + '</tbody></table></div>' : '<p class="acc-muted">Noch keine Zahlungen.</p>');
        var options = { type: canManage && Number(invoice.open_amount) > 0 ? 'form' : 'info' };
        if (options.type === 'form') {
            options.buttons = [
                { label: 'Zahlung erfassen', variant: 'primary', onClick: function () { recordPayment(invoice); } },
                { label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }
            ];
        }
        adminOpenModal('Rechnung ' + invoice.invoice_number, body, options);
    }

    function incomingInvoiceModal() {
        var vatLiable = isVatLiable();
        var body = '<div class="acc-modal-grid">' +
            modalInput('incomingReference', 'Stabile Quellreferenz') +
            modalInput('incomingNumber', 'Rechnungsnummer') +
            modalInput('incomingCounterparty', 'Lieferant') +
            modalDate('incomingInvoiceDate', 'Rechnungsdatum', today()) +
            modalDate('incomingDueDate', 'Fälligkeitsdatum', today()) +
            modalMoney('incomingNet', 'Netto', '0.00') +
            (vatLiable
                ? modalMoney('incomingTax', 'Umsatzsteuer', '0.00')
                : '<input type="hidden" id="incomingTax" value="0,00">') +
            modalMoney('incomingGross', 'Brutto', '0.00') +
            '<label class="acc-field"><span class="acc-label">Konto</span><select class="acc-select" id="incomingAccount"><option value="">Später zuordnen</option>' + state.accounts.filter(activeAccount).map(optionAccount).join('') + '</select></label>' +
            '<label class="acc-field"><span class="acc-label">EÜR-Kategorie</span><select class="acc-select" id="incomingCategory"><option value="">Später zuordnen</option>' + state.categories.filter(activeCategory).map(optionCategory).join('') + '</select></label>' +
            (vatLiable ? '' : '<p class="acc-alert acc-field--full">Kleinunternehmerregelung: Die Eingangsrechnung wird ohne Umsatzsteuer-/Vorsteuerkonto erfasst.</p>') +
            '</div>';
        adminOpenModal('Eingangsrechnung erfassen', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                try {
                    await request('incoming_invoices', { method: 'POST', body: {
                        source_reference: document.getElementById('incomingReference').value.trim(),
                        invoice_number: document.getElementById('incomingNumber').value.trim(),
                        counterparty_name: document.getElementById('incomingCounterparty').value.trim(),
                        invoice_date: document.getElementById('incomingInvoiceDate').value,
                        due_date: document.getElementById('incomingDueDate').value,
                        net_amount: decimal(document.getElementById('incomingNet').value),
                        tax_amount: decimal(document.getElementById('incomingTax').value),
                        gross_amount: decimal(document.getElementById('incomingGross').value),
                        currency_code: 'EUR',
                        account_id: integer(document.getElementById('incomingAccount').value),
                        eur_category_id: integer(document.getElementById('incomingCategory').value)
                    } });
                    adminCloseModal(); notify('success', 'Eingangsrechnung wurde übernommen.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function recordPayment(invoice) {
        var direction = invoice.invoice_direction === 'OUTGOING' ? 'INCOMING' : 'OUTGOING';
        var body = '<div class="acc-modal-grid">' +
            modalInput('paymentReference', 'Bank-/Quellreferenz') +
            modalDate('paymentDate', 'Zahlungsdatum', today()) +
            modalMoney('paymentAmount', 'Zahlungsbetrag', invoice.open_amount) +
            '<label class="acc-field"><span class="acc-label">Zahlungsart</span><select class="acc-select" id="paymentMethod"><option value="bank_transfer">Überweisung</option><option value="cash">Bar</option><option value="card">Karte</option><option value="manual">Sonstige</option></select></label>' +
            '</div><p class="acc-form-help">Die Zahlung wird nur dem ausgewählten Zahlungsfluss und dieser Rechnung zugeordnet. Eine Rechnung wird dadurch nicht mehrfach als EÜR-Buchung erfasst.</p>';
        adminOpenModal('Zahlung zu Rechnung ' + invoice.invoice_number, body, { type: 'form', buttons: [
            { label: 'Verbuchen', variant: 'primary', onClick: async function () {
                try {
                    await request('payments', { method: 'POST', body: {
                        source_reference: document.getElementById('paymentReference').value.trim(),
                        payment_date: document.getElementById('paymentDate').value,
                        amount: decimal(document.getElementById('paymentAmount').value),
                        currency_code: invoice.currency_code || 'EUR',
                        direction: direction,
                        payment_method: document.getElementById('paymentMethod').value,
                        allocations: [{
                            invoice_link_id: Number(invoice.id),
                            amount: decimal(document.getElementById('paymentAmount').value)
                        }]
                    } });
                    adminCloseModal(); notify('success', 'Zahlung wurde verbucht.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function accountsView() {
        var query = '';
        var chartFilter = '';
        var typeFilter = '';
        var render = function () {
            var rows = state.accounts.filter(function (account) {
                return (!query || [account.account_number, account.name, account.account_class].join(' ').toLocaleLowerCase('de-DE').includes(query.toLocaleLowerCase('de-DE')))
                    && (!chartFilter || String(account.chart_of_accounts_id) === chartFilter)
                    && (!typeFilter || account.account_type === typeFilter);
            });
            var page = paginated(rows);
            view.innerHTML = '<div class="acc-toolbar"><div class="acc-filters">' +
                '<label class="acc-field acc-field--wide"><span class="acc-label">Konten durchsuchen</span><input class="acc-input" id="accountSearch" value="' + escapeHtml(query) + '"></label>' +
                '<label class="acc-field"><span class="acc-label">Kontenrahmen</span><select class="acc-select" id="chartFilter"><option value="">Alle</option>' +
                state.charts.map(function (chart) { return '<option value="' + Number(chart.id) + '"' + (chartFilter === String(chart.id) ? ' selected' : '') + '>' + escapeHtml(chart.code) + '</option>'; }).join('') +
                '</select></label><label class="acc-field"><span class="acc-label">Kontotyp</span><select class="acc-select" id="accountTypeFilter"><option value="">Alle</option>' +
                '<option value="BALANCE">Bestandskonto</option><option value="SUCCESS">Erfolgskonto</option></select></label></div>' +
                (canManage ? '<div class="acc-inline"><button class="acc-btn acc-btn--secondary" type="button" id="importAccounts">SKR04 importieren</button><button class="acc-btn acc-btn--primary" type="button" id="createAccount">Konto anlegen</button></div>' : '') +
                '</div><section class="acc-table-card">' + (page.rows.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr>' +
                    '<th>Nummer</th><th>Bezeichnung</th><th>Klasse</th><th>Typ</th><th>EÜR-Kategorie</th><th>Steuer</th><th>Status</th><th>Aktionen</th>' +
                    '</tr></thead><tbody>' + page.rows.map(function (account) {
                        return '<tr><td class="acc-nowrap">' + escapeHtml(account.account_number) + '</td><td>' + escapeHtml(account.name) +
                            '</td><td>' + escapeHtml(account.account_class || '–') + '</td><td>' + (account.account_type === 'BALANCE' ? 'Bestandskonto' : 'Erfolgskonto') +
                            '</td><td>' + escapeHtml(account.eur_category_name || 'Nicht zugeordnet') + '</td><td>' + escapeHtml(account.is_vat_relevant ? 'USt-relevant' : 'Keine') +
                            '</td><td>' + statusBadge(Number(account.is_active) ? 'OPEN' : 'LOCKED') + '</td><td>' +
                            (canManage ? '<button class="acc-btn acc-btn--secondary acc-btn--small" type="button" data-edit-account="' + Number(account.id) + '">Bearbeiten</button>' : 'Nur Lesen') +
                            '</td></tr>';
                    }).join('') + '</tbody></table></div>' : emptyState('Keine Konten', 'Passen Sie die Filter an oder importieren Sie den SKR04-Kontenstamm.')) +
                pagination(page) + '</section>';
            var input = document.getElementById('accountSearch');
            input.addEventListener('change', function () { query = input.value.trim(); state.page = 1; render(); });
            document.getElementById('chartFilter').addEventListener('change', function () { chartFilter = this.value; state.page = 1; render(); });
            var typeControl = document.getElementById('accountTypeFilter');
            typeControl.value = typeFilter;
            typeControl.addEventListener('change', function () { typeFilter = this.value; state.page = 1; render(); });
            if (canManage) {
                document.getElementById('importAccounts').addEventListener('click', accountImport);
                document.getElementById('createAccount').addEventListener('click', function () { accountEdit(); });
            }
            bindPagination(render);
            view.querySelectorAll('[data-edit-account]').forEach(function (button) {
                button.addEventListener('click', function () {
                    accountEdit(state.accounts.find(function (item) { return Number(item.id) === Number(button.dataset.editAccount); }));
                });
            });
        };
        render();
    }

    function accountEdit(account) {
        var isEdit = Boolean(account);
        var body = '<div class="acc-modal-grid">' +
            (isEdit ? '' : '<label class="acc-field"><span class="acc-label">Kontenrahmen</span><select class="acc-select" id="accountChart">' +
                state.charts.map(function (chart) { return '<option value="' + Number(chart.id) + '">' + escapeHtml(chart.code) + '</option>'; }).join('') + '</select></label>') +
            '<label class="acc-field"><span class="acc-label">Kontonummer</span><input class="acc-input" id="accountNumber" value="' + escapeHtml(account ? account.account_number : '') + '"' + (isEdit ? ' disabled' : '') + '></label>' +
            '<label class="acc-field"><span class="acc-label">Bezeichnung</span><input class="acc-input" id="accountName" value="' + escapeHtml(account ? account.name : '') + '"></label>' +
            '<label class="acc-field"><span class="acc-label">Kontenklasse</span><input class="acc-input" id="accountClass" value="' + escapeHtml(account ? account.account_class : '') + '"></label>' +
            selectField('accountCategory', 'EÜR-Kategorie', '<option value="">Keine</option>' + state.categories.map(optionCategory).join(''), account ? account.eur_category_id : '') +
            selectField('accountTax', 'Steuerschlüssel', '<option value="">Keiner</option>' + state.taxKeys.map(function (key) {
                return '<option value="' + Number(key.id) + '">' + escapeHtml(key.code + ' · ' + key.name) + '</option>';
            }).join(''), account ? account.tax_key_id : '') +
            '<label class="acc-field"><span class="acc-label">Kontotyp</span><select class="acc-select" id="accountType"><option value="SUCCESS">Erfolgskonto</option><option value="BALANCE">Bestandskonto</option></select></label>' +
            '<label class="acc-inline" style="align-self:end"><input type="checkbox" id="accountActive"' + (!account || Number(account.is_active) ? ' checked' : '') + '> Aktiv</label>' +
            '</div>';
        adminOpenModal(isEdit ? 'Konto bearbeiten' : 'Konto anlegen', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                var payload = {
                    name: document.getElementById('accountName').value.trim(),
                    account_class: document.getElementById('accountClass').value.trim(),
                    eur_category_id: document.getElementById('accountCategory').value || null,
                    tax_key_id: document.getElementById('accountTax').value || null,
                    account_type: document.getElementById('accountType').value,
                    is_active: document.getElementById('accountActive').checked ? 1 : 0
                };
                if (!isEdit) {
                    payload.chart_of_accounts_id = integer(document.getElementById('accountChart').value);
                    payload.account_number = document.getElementById('accountNumber').value.trim();
                }
                try {
                    await request(isEdit ? 'account_update' : 'accounts', {
                        method: isEdit ? 'PATCH' : 'POST',
                        replacements: isEdit ? { id: account.id } : {},
                        body: payload
                    });
                    adminCloseModal();
                    notify('success', 'Konto gespeichert.');
                    await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        setTimeout(function () {
            var type = document.getElementById('accountType');
            if (type && account) type.value = account.account_type;
        }, 0);
    }

    function accountImport() {
        if (!state.charts.length) {
            notify('warning', 'Bitte zuerst einen Kontenrahmen anlegen.');
            return;
        }
        var body = '<div class="acc-form-grid"><label class="acc-field"><span class="acc-label">Kontenrahmen</span><select class="acc-select" id="importChart">' +
            state.charts.map(function (chart) { return '<option value="' + Number(chart.id) + '">' + escapeHtml(chart.code) + '</option>'; }).join('') +
            '</select></label><label class="acc-field acc-field--full"><span class="acc-label">CSV mit Semikolon-Trennung</span><textarea class="acc-textarea" id="importCsv" placeholder="account_number;name;account_class;account_type;eur_category_id;tax_key_id"></textarea></label></div>';
        adminOpenModal('SKR04-Konten importieren', body, { type: 'form', buttons: [
            { label: 'Importieren', variant: 'primary', onClick: async function () {
                try {
                    var data = await request('account_import', {
                        method: 'POST', replacements: { id: integer(document.getElementById('importChart').value) },
                        body: { csv: document.getElementById('importCsv').value, delimiter: ';' }
                    });
                    adminCloseModal();
                    notify('success', data.imported + ' Konten importiert.');
                    await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function periodsView() {
        var rows = state.periods.slice().sort(function (a, b) { return Number(b.year) - Number(a.year); });
        view.innerHTML = '<section class="acc-table-card">' + (canManage ? '<div class="acc-card__header" style="padding:1rem 1rem 0"><h2 class="acc-card__title">Geschäftsjahre</h2><button class="acc-btn acc-btn--primary" id="createPeriod">Periode anlegen</button></div>' : '') +
            (rows.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Jahr</th><th>Zeitraum</th><th>Status</th><th>Buchungen</th><th class="acc-money">Einnahmen</th><th class="acc-money">Ausgaben</th><th class="acc-money">Gewinn</th><th>Aktion</th></tr></thead><tbody>' +
                rows.map(function (period) {
                    var bookings = state.bookings.filter(function (booking) { return String(booking.period_id) === String(period.id) && booking.status === 'POSTED'; });
                    var income = bookings.filter(function (booking) { return booking.booking_type === 'INCOME'; }).reduce(function (sum, booking) { return sum + Number(booking.gross_amount); }, 0);
                    var expense = bookings.filter(function (booking) { return booking.booking_type === 'EXPENSE'; }).reduce(function (sum, booking) { return sum + Number(booking.gross_amount); }, 0);
                    return '<tr><td>' + Number(period.year) + '</td><td>' + dateLabel(period.start_date) + ' – ' + dateLabel(period.end_date) + '</td><td>' +
                        statusBadge(period.status) + '</td><td>' + bookings.length + '</td><td class="acc-money">' + money(income) + '</td><td class="acc-money">' +
                        money(expense) + '</td><td class="acc-money">' + money(income - expense) + '</td><td>' +
                        (canManage && period.status === 'OPEN' ? '<button class="acc-btn acc-btn--danger acc-btn--small" data-close-period="' + Number(period.id) + '">Abschließen</button>' : '<span class="acc-muted">Nur Lesen</span>') +
                        '</td></tr>';
                }).join('') + '</tbody></table></div>' : emptyState('Keine Perioden', 'Legen Sie für das Geschäftsjahr eine offene Buchungsperiode an.')) +
            '</section>';
        var create = document.getElementById('createPeriod');
        if (create) create.addEventListener('click', createPeriodModal);
        view.querySelectorAll('[data-close-period]').forEach(function (button) {
            button.addEventListener('click', function () { closePeriod(Number(button.dataset.closePeriod)); });
        });
    }

    function createPeriodModal() {
        if (!state.charts.length) { notify('warning', 'Bitte zuerst einen Kontenrahmen anlegen.'); return; }
        var year = Number(config.year || new Date().getFullYear());
        adminOpenModal('Buchungsperiode anlegen', '<div class="acc-modal-grid">' +
            '<label class="acc-field"><span class="acc-label">Bezeichnung Geschäftsjahr</span><input class="acc-input" id="periodYear" type="number" value="' + year + '"></label>' +
            '<label class="acc-field"><span class="acc-label">Kontenrahmen</span><select class="acc-select" id="periodChart">' +
                state.charts.map(function (chart) { return '<option value="' + Number(chart.id) + '">' + escapeHtml(chart.code) + '</option>'; }).join('') +
            '</select></label><label class="acc-field"><span class="acc-label">Von</span><input class="acc-input" type="date" id="periodFrom" value="' + year + '-01-01"></label>' +
            '<label class="acc-field"><span class="acc-label">Bis</span><input class="acc-input" type="date" id="periodTo" value="' + year + '-12-31"></label>' +
            '<p class="acc-alert acc-field--full">Verkürzte Geschäftsjahre und Rumpfperioden sind zulässig, z. B. 01.08.2026 bis 31.12.2026. Überschneidungen mit vorhandenen Perioden sind nicht erlaubt.</p></div>', { type: 'form', buttons: [
            { label: 'Anlegen', variant: 'primary', onClick: async function () {
                try {
                    var periodFrom = document.getElementById('periodFrom').value;
                    var periodTo = document.getElementById('periodTo').value;
                    if (!periodFrom || !periodTo || periodFrom > periodTo) {
                        notify('error', 'Das Enddatum muss am oder nach dem Startdatum liegen.');
                        return;
                    }
                    await request('periods', { method: 'POST', body: {
                        year: integer(document.getElementById('periodYear').value),
                        chart_of_accounts_id: integer(document.getElementById('periodChart').value),
                        start_date: periodFrom,
                        end_date: periodTo,
                        status: 'OPEN'
                    } });
                    adminCloseModal(); notify('success', 'Buchungsperiode angelegt.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function closePeriod(id) {
        adminOpenModal('Buchungsperiode abschließen?', '<p>Nach dem Abschluss können keine normalen Buchungen mehr für diesen Zeitraum erfasst werden.</p>', {
            type: 'form', buttons: [
                { label: 'Abschließen', variant: 'danger', onClick: async function () {
                    try {
                        await request('period_update', { method: 'PATCH', replacements: { id: id }, body: { status: 'CLOSED' } });
                        adminCloseModal(); notify('success', 'Periode geschlossen.'); await reload();
                    } catch (error) { notify('error', error.message); }
                } },
                { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
            ]
        });
    }

    function vouchersView() {
        var rows = state.vouchers.slice().sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
        view.innerHTML = '<section class="acc-table-card"><div class="acc-card__header" style="padding:1rem 1rem 0"><h2 class="acc-card__title">Belege</h2>' +
            (canManage ? '<button class="acc-btn acc-btn--primary" id="uploadVoucher">Beleg hochladen</button>' : '') +
            '</div>' + (rows.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Referenz</th><th>Datei</th><th>Belegdatum</th><th>Typ</th><th>Quelle</th><th>Upload</th><th>Aktion</th></tr></thead><tbody>' +
                rows.map(function (voucher) {
                    return '<tr><td>' + escapeHtml(voucher.reference) + '</td><td>' + escapeHtml(voucher.file_path ? String(voucher.file_path).split(/[\\\\/]/).pop() : 'Metadatenbeleg') +
                        '</td><td>' + dateLabel(voucher.voucher_date) + '</td><td>' + escapeHtml(voucherSourceLabel(voucher)) +
                        '</td><td>' + escapeHtml(voucher.source_id || 'Nicht zugeordnet') + '</td><td>' + dateLabel(voucher.created_at) +
                        '</td><td>' + (voucher.file_path ? '<div class="acc-actions"><button class="acc-btn acc-btn--primary acc-btn--small" type="button" data-preview-voucher="' +
                            Number(voucher.id) + '">Anzeigen</button><a class="acc-btn acc-btn--secondary acc-btn--small" href="' +
                            endpoint('voucher_download', { id: voucher.id }) + '" download>Download</a></div>' : '<span class="acc-muted">Keine Datei</span>') +
                        '</td></tr>';
                }).join('') + '</tbody></table></div>' : emptyState('Keine Belege', 'Laden Sie den ersten Beleg hoch oder erstellen Sie einen Belegdatensatz.')) + '</section>';
        var upload = document.getElementById('uploadVoucher');
        if (upload) upload.addEventListener('click', uploadVoucher);
        view.querySelectorAll('[data-preview-voucher]').forEach(function (button) {
            button.addEventListener('click', function () {
                var voucher = state.vouchers.find(function (item) {
                    return Number(item.id) === Number(button.dataset.previewVoucher);
                });
                if (voucher) previewVoucher(voucher);
            });
        });
    }

    function voucherSourceLabel(voucher) {
        if (voucher.source_type === 'outgoing_invoice') return 'Ausgangsrechnung';
        if (voucher.source_type === 'incoming_invoice') return 'Eingangsrechnung';
        if (voucher.source_type === 'booking') return 'Buchung';
        return 'Manuell';
    }

    function previewVoucher(voucher) {
        var url = endpoint('voucher_download', { id: voucher.id });
        var mime = String(voucher.mime_type || '');
        var body = mime === 'application/pdf'
            ? '<iframe class="acc-pdf-preview" src="' + escapeHtml(url) + '" title="PDF-Vorschau des Belegs"></iframe>'
            : mime.startsWith('image/')
                ? '<img class="acc-image-preview" src="' + escapeHtml(url) + '" alt="Vorschau des Belegs">'
                : '<p class="acc-muted">Für diesen Dateityp ist keine Vorschau verfügbar.</p>';
        adminOpenModal('Beleg ' + voucher.reference, body, {
            type: 'info',
            buttons: [
                { label: 'Download', variant: 'primary', onClick: function () { window.open(url, '_blank', 'noopener'); } },
                { label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }
            ]
        });
    }

    function uploadVoucher() {
        var body = '<div class="acc-modal-grid"><label class="acc-field"><span class="acc-label">Belegnummer</span><input class="acc-input" id="voucherReference"></label>' +
            '<label class="acc-field"><span class="acc-label">Belegdatum</span><input class="acc-input" id="voucherDate" type="date" value="' + today() + '"></label>' +
            '<label class="acc-field"><span class="acc-label">Zuordnung</span><select class="acc-select" id="voucherTarget"><option value="">Nicht zugeordnet</option>' +
            '<optgroup label="Buchungen">' + state.bookings.map(function (booking) { return '<option value="booking:' + Number(booking.id) + '">' +
                escapeHtml(booking.booking_number + ' · ' + booking.description) + '</option>'; }).join('') + '</optgroup>' +
            '<optgroup label="Rechnungen">' + state.invoices.map(function (invoice) { return '<option value="invoice:' + Number(invoice.id) + '">' +
                escapeHtml(invoice.invoice_number + ' · ' + (invoice.counterparty_name || '')) + '</option>'; }).join('') + '</optgroup></select></label>' +
            '<label class="acc-field acc-field--full"><span class="acc-label">Datei</span><input class="acc-input" id="voucherFile" type="file" accept=".pdf,image/png,image/jpeg"></label></div>';
        adminOpenModal('Beleg hochladen', body, { type: 'form', buttons: [
            { label: 'Hochladen', variant: 'primary', onClick: async function () {
                var file = document.getElementById('voucherFile').files[0];
                var reference = document.getElementById('voucherReference').value.trim();
                if (!file || !reference) { notify('error', 'Belegnummer und Datei sind erforderlich.'); return; }
                var form = new FormData();
                form.append('reference', reference);
                form.append('voucher_date', document.getElementById('voucherDate').value);
                form.append('file', file);
                var target = document.getElementById('voucherTarget').value.split(':');
                if (target.length === 2) {
                    form.append('source_type', target[0]);
                    form.append('source_id', target[1]);
                }
                try {
                    await request('vouchers', { method: 'POST', body: form });
                    adminCloseModal(); notify('success', 'Beleg wurde hochgeladen.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function eurView() {
        var totals = aggregateEur();
        var categories = state.categories.filter(function (category) { return Number(totals[String(category.id)] || 0) !== 0; });
        var rows = filteredBookings().filter(function (booking) { return booking.status === 'POSTED' && booking.payment_date; });
        var sections = [
            ['BUSINESS_INCOME', 'Betriebseinnahmen'],
            ['VAT_PAYMENT', 'Umsatzsteuer'],
            ['OPERATING_EXPENSE', 'Betriebsausgaben'],
            ['INPUT_VAT', 'Vorsteuer'],
            ['DEPRECIATION', 'Abschreibungen'],
            ['NON_DEDUCTIBLE_EXPENSE', 'Nicht abzugsfähige Betriebsausgaben'],
            ['PRIVATE_DEPOSIT', 'Privateinlagen'],
            ['PRIVATE_WITHDRAWAL', 'Privatentnahmen'],
            ['ADJUSTMENT', 'Steuerliche Korrekturen']
        ];
        var sectionRows = sections.map(function (section) {
            return [section[1], categories.filter(function (category) { return category.section === section[0]; })
                .reduce(function (sum, category) { return sum + Number(totals[String(category.id)] || 0); }, 0), section[0]];
        });
        var income = sectionRows.filter(function (row) { return ['BUSINESS_INCOME', 'VAT_PAYMENT', 'PRIVATE_DEPOSIT'].includes(row[2]); }).reduce(function (sum, row) { return sum + row[1]; }, 0);
        var expense = sectionRows.filter(function (row) { return ['OPERATING_EXPENSE', 'INPUT_VAT', 'DEPRECIATION', 'NON_DEDUCTIBLE_EXPENSE', 'PRIVATE_WITHDRAWAL', 'ADJUSTMENT'].includes(row[2]); }).reduce(function (sum, row) { return sum + row[1]; }, 0);
        view.innerHTML = filtersHtml({ dates: true }) + '<div class="acc-grid acc-grid--details">' +
            card('EÜR-Struktur', definition(sectionRows.map(function (row) { return [row[0], money(row[1])]; }).concat([['Vorläufiger Gewinn', money(income - expense)]]))) +
            card('Zugrunde liegende Vorgänge', '<p class="acc-muted">' + rows.length + ' zahlungswirksame, verbuchte Buchungen. Nicht bezahlte Rechnungen sind ausgeschlossen.</p>' +
                '<div class="acc-bar-list" style="margin-top:1rem">' + categories.map(function (category) {
                    return '<div class="acc-bar-row"><span>' + escapeHtml(category.code + ' · ' + category.name) + '</span><span class="acc-bar-track"><span class="acc-bar-fill" style="width:100%"></span></span><strong class="acc-money">' +
                        money(totals[String(category.id)]) + '</strong></div>';
                }).join('') + '</div>') + '</div><section class="acc-table-card" style="margin-top:1rem"><div class="acc-card__header" style="padding:1rem 1rem 0"><h2 class="acc-card__title">Buchungen der Auswertung</h2></div>' +
            bookingCompactTable(rows) + '</section>';
        bindFilters(eurView);
    }

    function bookingCompactTable(rows) {
        if (!rows.length) return emptyState('Keine zahlungswirksamen Buchungen', 'Die EÜR enthält nur verbuchte Vorgänge mit Zahlungsdatum.');
        return '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Nummer</th><th>Zahlungsdatum</th><th>Beschreibung</th><th>Typ</th><th class="acc-money">Netto</th><th class="acc-money">Steuer</th><th class="acc-money">Brutto</th></tr></thead><tbody>' +
            rows.map(function (booking) {
                return '<tr><td><a href="/finance/accounting/bookings/' + Number(booking.id) + '">' + escapeHtml(booking.booking_number) +
                    '</a></td><td>' + dateLabel(booking.payment_date) + '</td><td>' + escapeHtml(booking.description) + '</td><td>' +
                    escapeHtml(bookingType(booking)) + '</td><td class="acc-money">' + money(booking.net_amount) + '</td><td class="acc-money">' +
                    money(booking.tax_amount) + '</td><td class="acc-money">' + money(booking.gross_amount) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
    }

    function settingsView() {
        view.innerHTML = '<div class="acc-grid acc-grid--details">' +
            card('Kontenrahmen und Umsatzsteuerstatus', state.charts.length ? state.charts.map(function (chart) {
                return '<div class="acc-actions" style="justify-content:space-between;border-bottom:1px solid var(--border);padding:.55rem 0"><strong>' + escapeHtml(chart.code + ' · ' + chart.name) +
                    '</strong><span class="acc-badge ' + ((Number(chart.is_vat_liable)) ? 'acc-badge--info' : 'acc-badge--warning') + '">' +
                    (Number(chart.is_vat_liable) ? 'USt-pflichtig' : 'Kleinunternehmer § 19 UStG') + '</span>' +
                    (canManage ? '<button class="acc-btn acc-btn--secondary acc-btn--small" data-edit-vat-regime="' + Number(chart.id) + '">Ändern</button>' : '') +
                    '</div>';
            }).join('') : emptyMini('Noch kein Kontenrahmen vorhanden.')) +
            card('Steuerschlüssel', state.taxKeys.length ? state.taxKeys.map(function (key) {
                return '<div style="padding:.55rem 0;border-bottom:1px solid var(--border)"><strong>' + escapeHtml(key.code + ' · ' + key.name) +
                    '</strong><div class="acc-muted">' + (Number(key.is_vat_relevant) ? 'Umsatzsteuerrelevant · ' : '') +
                    (Number(key.is_input_tax_deductible) ? 'Vorsteuer abziehbar' : 'Keine Vorsteuer') + '</div></div>';
            }).join('') : emptyMini('Keine Steuerschlüssel konfiguriert.')) +
            card('EÜR-Kategorien', state.categories.map(function (category) {
                return '<div style="padding:.55rem 0;border-bottom:1px solid var(--border)"><strong>' + escapeHtml(category.code + ' · ' + category.name) +
                    '</strong><div class="acc-muted">' + escapeHtml(category.section) + ' · ' + (category.report_side === 'CREDIT' ? 'Haben' : 'Soll') + '</div></div>';
            }).join('') || emptyMini('Keine EÜR-Kategorien konfiguriert.')) +
            card('Buchungsvorlagen', state.templates.length ? state.templates.map(function (template) {
                return '<div style="padding:.55rem 0;border-bottom:1px solid var(--border)"><strong>' + escapeHtml(template.name) +
                    '</strong><div class="acc-muted">' + escapeHtml(template.booking_type) + '</div></div>';
            }).join('') : emptyMini('Keine Vorlagen vorhanden.')) +
            '</div><div class="acc-alert acc-alert--warning" style="margin-top:1rem">Steuerliche Klassifikationen und Kontenstämme sollten nur nach fachlicher Prüfung geändert werden. Die Oberfläche verwendet ausschließlich konfigurierbare Daten und keine hart codierten SKR04-Konten.</div>';
        if (canManage) {
            var actions = document.createElement('div');
            actions.className = 'acc-actions';
            actions.style.marginTop = '1rem';
            actions.innerHTML = '<button class="acc-btn acc-btn--primary" type="button" data-setting="chart">Kontenrahmen anlegen</button>' +
                '<button class="acc-btn acc-btn--secondary" type="button" data-setting="category">EÜR-Kategorie anlegen</button>' +
                '<button class="acc-btn acc-btn--secondary" type="button" data-setting="tax-key">Steuerschlüssel anlegen</button>';
            view.appendChild(actions);
            actions.querySelectorAll('[data-setting]').forEach(function (button) {
                button.addEventListener('click', function () { createSetting(button.dataset.setting); });
            });
        }
        view.querySelectorAll('[data-edit-vat-regime]').forEach(function (button) {
            button.addEventListener('click', function () { editVatRegime(Number(button.dataset.editVatRegime)); });
        });
    }

    function assetsView() {
        var year = Number(state.filters.year);
        var active = state.assets.filter(function (asset) { return asset.status === 'ACTIVE'; });
        var costs = state.assets.reduce(function (sum, asset) { return sum + Number(asset.depreciable_basis || 0); }, 0);
        var accumulated = state.assets.reduce(function (sum, asset) { return sum + Number(asset.accumulated_depreciation || 0); }, 0);
        var bookValue = state.assets.reduce(function (sum, asset) {
            return sum + Number(asset.current_book_value == null ? asset.opening_book_value : asset.current_book_value);
        }, 0);
        view.innerHTML = '<div class="acc-grid acc-grid--kpi">' +
            kpi('Aktive Wirtschaftsgüter', String(active.length), 'Im ausgewählten Kontenrahmen', '') +
            kpi('Anschaffungskosten', money(costs), 'Aktivierungsfähige Basis', '') +
            kpi('Kumulierte AfA', money(accumulated), 'Abgeschlossene AfA-Vorgänge', 'warning') +
            kpi('Restbuchwert', money(bookValue), 'Steuerlicher Anlagenbestand', 'positive') +
            kpi('AfA ' + year, money(state.assets.reduce(function (sum, asset) {
                return sum + (Number(asset.acquisition_date.slice(0, 4)) <= year ? 0 : 0);
            }, 0)), 'Über AfA-Vorschau ermitteln', '') +
            kpi('GWG', String(state.assets.filter(function (asset) { return asset.depreciation_method === 'IMMEDIATE_GWG'; }).length), 'Sofortabschreibungen', '') +
            kpi('Sammelposten', String(state.assetPools.length), 'Steuerjahresbezogene Pools', '') +
            kpi('Prüffälle', String(state.assets.filter(function (asset) { return asset.status === 'REVIEW'; }).length), 'Manuelle steuerliche Prüfung', 'warning') +
            '</div><div class="acc-toolbar" style="margin-top:1rem"><div class="acc-filters">' +
            '<label class="acc-field acc-field--wide"><span class="acc-label">Suche</span><input class="acc-input" id="assetSearch" placeholder="Anlage, Nummer oder Kategorie"></label>' +
            '<label class="acc-field"><span class="acc-label">Status</span><select class="acc-select" id="assetStatus"><option value="">Alle</option><option value="ACTIVE">Aktiv</option><option value="FULLY_DEPRECIATED">Vollständig abgeschrieben</option><option value="DISPOSED">Abgegangen</option><option value="REVIEW">Prüfung</option></select></label></div>' +
            '<div class="acc-actions">' +
            (canManage ? '<button class="acc-btn acc-btn--secondary" id="assetCategoryCreate">Kategorien verwalten</button><button class="acc-btn acc-btn--secondary" id="assetDepreciationRun">AfA-Lauf</button>' : '') +
            '<button class="acc-btn acc-btn--secondary" data-asset-export="pdf">PDF</button><button class="acc-btn acc-btn--secondary" data-asset-export="csv">CSV</button><button class="acc-btn acc-btn--secondary" data-asset-export="xlsx">XLSX</button>' +
            (canManage ? '<button class="acc-btn acc-btn--primary" id="assetCreate">Anlage erfassen</button>' : '') +
            '</div></div><section class="acc-table-card" id="assetTable"></section>';
        renderAssetTable(state.assets);
        document.getElementById('assetSearch').addEventListener('input', function () { renderAssetTable(filterAssets()); });
        document.getElementById('assetStatus').addEventListener('change', function () { renderAssetTable(filterAssets()); });
        var create = document.getElementById('assetCreate');
        if (create) create.addEventListener('click', createAsset);
        var categoryCreate = document.getElementById('assetCategoryCreate');
        if (categoryCreate) categoryCreate.addEventListener('click', createAssetCategory);
        var run = document.getElementById('assetDepreciationRun');
        if (run) run.addEventListener('click', depreciationRunDialog);
        view.querySelectorAll('[data-asset-export]').forEach(function (button) {
            button.addEventListener('click', function () {
                window.open(endpoint('asset_export') + '?chart_id=' + state.taxChartId + '&year=' + year +
                    '&format=' + button.dataset.assetExport + '&kind=REGISTER', '_blank', 'noopener');
            });
        });
    }

    function filterAssets() {
        var query = document.getElementById('assetSearch').value.toLocaleLowerCase('de-DE');
        var status = document.getElementById('assetStatus').value;
        return state.assets.filter(function (asset) {
            return (!status || asset.status === status) && (!query ||
                [asset.asset_number, asset.name, asset.category_name].join(' ').toLocaleLowerCase('de-DE').includes(query));
        });
    }

    function renderAssetTable(rows) {
        var root = document.getElementById('assetTable');
        if (!root) return;
        root.innerHTML = rows.length
            ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Nummer</th><th>Bezeichnung</th><th>Kategorie</th><th>Anschaffung</th><th>Methode</th><th>ND</th><th class="acc-money">Basis</th><th class="acc-money">AfA</th><th class="acc-money">Restbuchwert</th><th>Status</th><th>Aktion</th></tr></thead><tbody>' +
                rows.map(function (asset) {
                    return '<tr><td>' + escapeHtml(asset.asset_number) + '</td><td>' + escapeHtml(asset.name) +
                        '</td><td>' + escapeHtml(asset.category_name) + '</td><td>' + dateLabel(asset.acquisition_date) +
                        '</td><td>' + assetMethodLabel(asset.depreciation_method) + '</td><td>' + Number(asset.useful_life_months) +
                        ' Mon.</td><td class="acc-money">' + money(asset.depreciable_basis) + '</td><td class="acc-money">' +
                        money(asset.accumulated_depreciation || 0) + '</td><td class="acc-money">' +
                        money(asset.current_book_value == null ? asset.opening_book_value : asset.current_book_value) +
                        '</td><td>' + statusBadge(asset.status) + '</td><td><button class="acc-btn acc-btn--secondary acc-btn--small" data-asset-detail="' +
                        Number(asset.id) + '">Details</button></td></tr>';
                }).join('') + '</tbody></table></div>'
            : emptyState('Keine Anlagen', 'Für die aktuelle Auswahl sind keine Anlagen vorhanden.');
        root.querySelectorAll('[data-asset-detail]').forEach(function (button) {
            button.addEventListener('click', function () { assetDetail(Number(button.dataset.assetDetail)); });
        });
    }

    function assetMethodLabel(method) {
        return {
            LINEAR: 'Lineare AfA',
            IMMEDIATE_GWG: 'GWG sofort',
            POOL: 'Sammelposten',
            IMMEDIATE_SPECIAL: 'Computer 1 Jahr'
        }[method] || method;
    }

    function createAsset() {
        var categories = state.assetCategories.filter(function (category) { return Number(category.is_active); });
        var voucherOptions = '<option value="">Kein Beleg</option>' + state.vouchers.map(function (voucher) {
            return '<option value="' + Number(voucher.id) + '">' + escapeHtml(voucher.reference + ' · ' + dateLabel(voucher.voucher_date)) + '</option>';
        }).join('');
        var invoiceOptions = '<option value="">Keine Rechnung</option>' + state.invoices.filter(function (invoice) {
            return invoice.invoice_direction === 'INCOMING';
        }).map(function (invoice) {
            return '<option value="' + Number(invoice.id) + '">' + escapeHtml(invoice.invoice_number + ' · ' + (invoice.counterparty_name || '')) + '</option>';
        }).join('');
        var categoryList = state.assetCategories.map(function (category) {
            return '<button class="acc-btn acc-btn--secondary acc-btn--small" type="button" data-edit-asset-category="' +
                Number(category.id) + '">' + escapeHtml(category.name) + '</button>';
        }).join('');
        var body = '<div class="acc-actions" style="margin-bottom:.75rem">' + categoryList + '</div><div class="acc-modal-grid">' +
            modalInput('assetName', 'Anlagenbezeichnung') +
            '<label class="acc-field"><span class="acc-label">Kategorie</span><select class="acc-select" id="assetCategory">' +
                categories.map(function (category) { return '<option value="' + Number(category.id) + '">' + escapeHtml(category.name) + '</option>'; }).join('') +
            '</select></label>' + modalDate('assetAcquisition', 'Anschaffungsdatum', today()) +
            modalDate('assetCommissioning', 'Inbetriebnahme', today()) +
            modalInput('assetLocation', 'Standort') + modalInput('assetSerial', 'Seriennummer') +
            modalInput('assetManufacturer', 'Hersteller') + modalInput('assetSupplier', 'Lieferant') +
            '<label class="acc-field"><span class="acc-label">Eingangsrechnung</span><select class="acc-select" id="assetInvoice">' + invoiceOptions + '</select></label>' +
            '<label class="acc-field"><span class="acc-label">Bestehende Buchung</span><select class="acc-select" id="assetSourceBooking"><option value="">Keine</option>' +
                state.bookings.filter(function (booking) { return booking.booking_type === 'EXPENSE'; }).map(function (booking) {
                    return '<option value="' + Number(booking.id) + '">' + escapeHtml(booking.booking_number + ' · ' + booking.description + ' · ' + booking.status) + '</option>';
                }).join('') + '</select></label>' +
            '<label class="acc-field"><span class="acc-label">Beleg</span><select class="acc-select" id="assetVoucher">' + voucherOptions + '</select></label>' +
            modalMoney('assetNet', 'Anschaffung netto', '0.00') + modalMoney('assetIncidental', 'Anschaffungsnebenkosten', '0.00') +
            modalMoney('assetDiscount', 'Rabatte/Preisnachlässe', '0.00') + modalMoney('assetDeductibleTax', 'Abziehbare Vorsteuer', '0.00') +
            modalMoney('assetNonDeductibleTax', 'Nicht abziehbare Vorsteuer', '0.00') + modalMoney('assetGross', 'Brutto', '0.00') +
            '<label class="acc-inline"><input type="checkbox" id="assetIndependent" checked> Selbständig nutzbar</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetMovable" checked> Bewegliches Wirtschaftsgut</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetDepreciable" checked> Abnutzbar</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetComputerRule"> 1-Jahresregel Computer/Software anwenden</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetPool"> Sammelpostenwahl</label>' +
            '<label class="acc-field"><span class="acc-label">Behandlung</span><select class="acc-select" id="assetMethod"><option value="LINEAR">Reguläre AfA</option><option value="IMMEDIATE_GWG">GWG-Sofortabschreibung</option><option value="POOL">Sammelposten</option><option value="IMMEDIATE_SPECIAL">Computer-/Software-Regel 1 Jahr</option></select></label>' +
            modalInput('assetLife', 'Nutzungsdauer Monate') +
            '<label class="acc-field acc-field--full"><span class="acc-label">Beschreibung / AfA-Grundlage</span><textarea class="acc-textarea" id="assetDescription"></textarea></label>' +
            '</div><div class="acc-alert acc-field--full" id="assetProposal">Kosten eingeben und „Steuerliche Prüfung“ ausführen.</div>';
        adminOpenModal('Wirtschaftsgut erfassen', body, { type: 'form', buttons: [
            { label: 'Steuerliche Prüfung', variant: 'secondary', onClick: async function () { await calculateAssetProposal(); } },
            { label: 'Anlage speichern', variant: 'primary', onClick: async function () { await saveAsset(); } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.getElementById('assetInvoice').addEventListener('change', applyInvoiceToAsset);
        document.getElementById('assetSourceBooking').addEventListener('change', applyBookingToAsset);
    }

    function applyInvoiceToAsset() {
        var invoice = state.invoices.find(function (item) {
            return String(item.id) === document.getElementById('assetInvoice').value;
        });
        if (!invoice) return;
        document.getElementById('assetAcquisition').value = String(invoice.invoice_date || '').slice(0, 10);
        document.getElementById('assetNet').value = String(invoice.net_amount || '0.00').replace('.', ',');
        document.getElementById('assetGross').value = String(invoice.gross_amount || '0.00').replace('.', ',');
        document.getElementById('assetDeductibleTax').value = '0,00';
        document.getElementById('assetNonDeductibleTax').value = String(invoice.tax_amount || '0.00').replace('.', ',');
    }

    function applyBookingToAsset() {
        var booking = state.bookings.find(function (item) {
            return String(item.id) === document.getElementById('assetSourceBooking').value;
        });
        if (!booking) return;
        document.getElementById('assetAcquisition').value = String(booking.payment_date || booking.booking_date || '').slice(0, 10);
        document.getElementById('assetNet').value = String(booking.net_amount || '0.00').replace('.', ',');
        document.getElementById('assetGross').value = String(booking.gross_amount || '0.00').replace('.', ',');
        document.getElementById('assetDeductibleTax').value = String(booking.tax_amount || '0.00').replace('.', ',');
        document.getElementById('assetName').value = String(booking.description || '');
    }

    function assetInput() {
        return {
            chart_of_accounts_id: state.taxChartId,
            name: document.getElementById('assetName').value.trim(),
            description: document.getElementById('assetDescription').value.trim(),
            category_id: integer(document.getElementById('assetCategory').value),
            invoice_link_id: document.getElementById('assetInvoice').value || null,
            source_booking_id: document.getElementById('assetSourceBooking').value || null,
            voucher_id: document.getElementById('assetVoucher').value || null,
            acquisition_date: document.getElementById('assetAcquisition').value,
            commissioning_date: document.getElementById('assetCommissioning').value,
            location: document.getElementById('assetLocation').value.trim(),
            serial_number: document.getElementById('assetSerial').value.trim(),
            manufacturer: document.getElementById('assetManufacturer').value.trim(),
            acquisition_cost_net: decimal(document.getElementById('assetNet').value),
            acquisition_incidental_costs: decimal(document.getElementById('assetIncidental').value),
            discounts: decimal(document.getElementById('assetDiscount').value),
            deductible_input_tax: decimal(document.getElementById('assetDeductibleTax').value),
            non_deductible_input_tax: decimal(document.getElementById('assetNonDeductibleTax').value),
            acquisition_cost_gross: decimal(document.getElementById('assetGross').value),
            is_independently_usable: document.getElementById('assetIndependent').checked,
            is_movable: document.getElementById('assetMovable').checked,
            is_depreciable: document.getElementById('assetDepreciable').checked,
            computer_rule_applied: document.getElementById('assetComputerRule').checked,
            use_pool: document.getElementById('assetPool').checked,
            depreciation_method: document.getElementById('assetMethod').value,
            useful_life_months: integer(document.getElementById('assetLife').value)
        };
    }

    async function calculateAssetProposal() {
        var preview = document.getElementById('assetProposal');
        preview.textContent = 'Prüfung läuft…';
        try {
            var data = await request('asset_proposal', { method: 'POST', body: assetInput() });
            document.getElementById('assetMethod').value = data.proposal.recommendation.recommended_method;
            document.getElementById('assetLife').value = data.proposal.recommendation.recommended_method === 'IMMEDIATE_SPECIAL'
                ? data.proposal.rule.computer_useful_life_months
                : document.getElementById('assetLife').value;
            preview.innerHTML = '<strong>' + escapeHtml(data.proposal.recommendation.recommended_method) +
                '</strong><div>' + escapeHtml(data.proposal.recommendation.reason) + '</div><div>Abschreibungsgrundlage: ' +
                money(data.proposal.depreciable_basis) + ' · Regel ' + escapeHtml(data.proposal.rule.version) + '</div>';
        } catch (error) { preview.textContent = error.message; }
    }

    async function saveAsset() {
        try {
            await request('assets', { method: 'POST', body: assetInput() });
            adminCloseModal(); notify('success', 'Wirtschaftsgut wurde erfasst.'); await reload();
        } catch (error) { notify('error', error.message); }
    }

    async function assetDetail(id) {
        try {
            var data = await requestWithUrl(endpoint('assets') + '/' + encodeURIComponent(id));
            var asset = data.asset;
            adminOpenModal(asset.asset_number + ' · ' + asset.name, definition([
                ['Kategorie', asset.category_name],
                ['Anschaffung', dateLabel(asset.acquisition_date)],
                ['Inbetriebnahme', dateLabel(asset.commissioning_date)],
                ['Anschaffungskosten', money(asset.depreciable_basis)],
                ['Methode', assetMethodLabel(asset.depreciation_method)],
                ['Nutzungsdauer', asset.useful_life_months + ' Monate'],
                ['Restbuchwert', money((asset.acquisitions || []).length ? asset.opening_book_value : asset.depreciable_basis)],
                ['Status', asset.status],
                ['Regelbasis', asset.source_rule_reference || 'Nicht dokumentiert']
            ]) + '<h3 style="margin-top:1rem">AfA-Verlauf</h3>' +
                ((asset.depreciations || []).length ? '<ul>' + asset.depreciations.map(function (item) {
                    return '<li>' + Number(item.fiscal_year) + ' · ' + money(item.depreciation_amount) + ' · Rest ' + money(item.book_value) + '</li>';
                }).join('') + '</ul>' : '<p class="acc-muted">Noch keine AfA gebucht.</p>'), {
                type: 'form',
                buttons: canManage && asset.status !== 'DISPOSED' ? [
                    { label: 'Anlagenabgang', variant: 'danger', onClick: function () { disposalDialog(asset); } },
                    { label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }
                ] : [{ label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }]
            });
        } catch (error) { notify('error', error.message); }
    }

    function createAssetCategory() {
        var body = '<div class="acc-modal-grid">' +
            modalInput('assetCategoryCode', 'Code') + modalInput('assetCategoryName', 'Bezeichnung') +
            modalInput('assetCategoryLife', 'Standard-Nutzungsdauer Monate') + modalInput('assetCategoryAfa', 'AfA-Tabellenreferenz') +
            '<label class="acc-inline"><input type="checkbox" id="assetCategoryMovable" checked> Beweglich</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetCategoryDepreciable" checked> Abnutzbar</label>' +
            '<label class="acc-inline"><input type="checkbox" id="assetCategoryComputer"> Computer-Sonderregel möglich</label>' +
            selectField('assetCategoryAccount', 'AfA-Konto', state.accounts.filter(activeAccount).map(optionAccount).join(''), '') +
            selectField('assetCategoryEur', 'AfA-EÜR-Kategorie', state.categories.filter(activeCategory).map(optionCategory).join(''), '') +
            selectField('assetCategoryDisposalAccount', 'Abgangskonto', state.accounts.filter(activeAccount).map(optionAccount).join(''), '') +
            selectField('assetCategoryDisposalGain', 'EÜR-Kategorie Veräußerungsgewinn', state.categories.filter(activeCategory).map(optionCategory).join(''), '') +
            selectField('assetCategoryDisposalLoss', 'EÜR-Kategorie Veräußerungsverlust', state.categories.filter(activeCategory).map(optionCategory).join(''), '') +
            '</div>';
        adminOpenModal('Anlagenkategorie anlegen', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                try {
                    await request('asset_categories', { method: 'POST', body: {
                        code: document.getElementById('assetCategoryCode').value.trim(),
                        name: document.getElementById('assetCategoryName').value.trim(),
                        default_useful_life_months: document.getElementById('assetCategoryLife').value || null,
                        afa_table_reference: document.getElementById('assetCategoryAfa').value.trim(),
                        account_id: integer(document.getElementById('assetCategoryAccount').value),
                        depreciation_eur_category_id: integer(document.getElementById('assetCategoryEur').value),
                        disposal_account_id: integer(document.getElementById('assetCategoryDisposalAccount').value),
                        disposal_gain_eur_category_id: integer(document.getElementById('assetCategoryDisposalGain').value),
                        disposal_loss_eur_category_id: integer(document.getElementById('assetCategoryDisposalLoss').value),
                        is_movable: document.getElementById('assetCategoryMovable').checked ? 1 : 0,
                        is_depreciable: document.getElementById('assetCategoryDepreciable').checked ? 1 : 0,
                        supports_computer_rule: document.getElementById('assetCategoryComputer').checked ? 1 : 0
                    } });
                    adminCloseModal(); notify('success', 'Anlagenkategorie gespeichert.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.querySelectorAll('[data-edit-asset-category]').forEach(function (button) {
            button.addEventListener('click', function () {
                var category = state.assetCategories.find(function (item) {
                    return Number(item.id) === Number(button.dataset.editAssetCategory);
                });
                if (category) editAssetCategory(category);
            });
        });
    }

    function editAssetCategory(category) {
        var body = '<div class="acc-modal-grid">' +
            '<label class="acc-field"><span class="acc-label">Bezeichnung</span><input class="acc-input" id="editAssetCategoryName" value="' + escapeHtml(category.name) + '"></label>' +
            '<label class="acc-field"><span class="acc-label">Standard-Nutzungsdauer Monate</span><input class="acc-input" id="editAssetCategoryLife" value="' + escapeHtml(category.default_useful_life_months || '') + '"></label>' +
            selectField('editAssetCategoryAccount', 'AfA-Konto', '<option value="">Nicht zugeordnet</option>' + state.accounts.filter(activeAccount).map(optionAccount).join(''), category.account_id) +
            selectField('editAssetCategoryEur', 'AfA-EÜR-Kategorie', '<option value="">Nicht zugeordnet</option>' + state.categories.filter(activeCategory).map(optionCategory).join(''), category.depreciation_eur_category_id) +
            selectField('editAssetDisposalAccount', 'Abgangskonto', '<option value="">Nicht zugeordnet</option>' + state.accounts.filter(activeAccount).map(optionAccount).join(''), category.disposal_account_id) +
            selectField('editAssetDisposalGain', 'Gewinnkategorie', '<option value="">Nicht zugeordnet</option>' + state.categories.filter(activeCategory).map(optionCategory).join(''), category.disposal_gain_eur_category_id) +
            selectField('editAssetDisposalLoss', 'Verlustkategorie', '<option value="">Nicht zugeordnet</option>' + state.categories.filter(activeCategory).map(optionCategory).join(''), category.disposal_loss_eur_category_id) +
            '</div>';
        adminOpenModal('Anlagenkategorie bearbeiten', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                try {
                    await request('asset_category_update', { method: 'PATCH', replacements: { id: category.id }, body: {
                        name: document.getElementById('editAssetCategoryName').value.trim(),
                        default_useful_life_months: document.getElementById('editAssetCategoryLife').value || null,
                        account_id: document.getElementById('editAssetCategoryAccount').value || null,
                        depreciation_eur_category_id: document.getElementById('editAssetCategoryEur').value || null,
                        disposal_account_id: document.getElementById('editAssetDisposalAccount').value || null,
                        disposal_gain_eur_category_id: document.getElementById('editAssetDisposalGain').value || null,
                        disposal_loss_eur_category_id: document.getElementById('editAssetDisposalLoss').value || null
                    } });
                    adminCloseModal(); notify('success', 'Anlagenkategorie aktualisiert.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    async function depreciationRunDialog() {
        var year = Number(state.filters.year);
        var body = '<div class="acc-field"><span class="acc-label">Steuerjahr</span><input class="acc-input" id="assetRunYear" type="number" value="' + year + '"></div><div id="assetRunPreview" class="acc-alert" style="margin-top:.75rem">AfA-Lauf berechnen und Vorschau prüfen.</div>';
        adminOpenModal('AfA-Lauf', body, { type: 'form', buttons: [
            { label: 'Vorschau', variant: 'secondary', onClick: async function () {
                try {
                    var data = await requestWithUrl(endpoint('asset_depreciation_preview') + '?chart_id=' + state.taxChartId + '&year=' + document.getElementById('assetRunYear').value);
                    document.getElementById('assetRunPreview').innerHTML = '<strong>' + data.items.length + ' Positionen · ' + money(data.total_amount) + '</strong>' +
                        (data.errors.length ? '<ul><li class="acc-negative">' + data.errors.map(function (item) { return escapeHtml(item.message); }).join('</li><li class="acc-negative">') +
                            '</li></ul><button type="button" class="acc-btn acc-btn--secondary acc-btn--small" id="openAssetCategoryMappings">Kategorien zuordnen</button>' : '<p class="acc-positive">Keine blockierenden Fehler.</p>');
                    var mappingButton = document.getElementById('openAssetCategoryMappings');
                    if (mappingButton) mappingButton.addEventListener('click', createAssetCategory);
                } catch (error) { document.getElementById('assetRunPreview').textContent = error.message; }
            } },
            { label: 'Abschließen & buchen', variant: 'primary', onClick: async function () {
                var selectedYear = Number(document.getElementById('assetRunYear').value);
                adminOpenModal('AfA-Lauf abschließen?', '<p>Die AfA-Buchungen werden einmalig erzeugt. Wiederholungen werden erkannt.</p>', { type: 'form', buttons: [
                    { label: 'Abschließen', variant: 'primary', onClick: async function () {
                        try {
                            await request('asset_depreciation_post', { method: 'POST', body: {
                                chart_id: state.taxChartId,
                                year: selectedYear
                            } });
                            adminCloseModal(); notify('success', 'AfA-Lauf abgeschlossen.'); await reload();
                        } catch (error) { notify('error', error.message); }
                    } },
                    { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
                ] });
            } },
            { label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function disposalDialog(asset) {
        var body = '<div class="acc-modal-grid">' + modalDate('disposalDate', 'Abgangsdatum', today()) +
            '<label class="acc-field"><span class="acc-label">Abgangsart</span><select class="acc-select" id="disposalType"><option value="SALE">Verkauf</option><option value="SCRAP">Verschrottung</option><option value="LOSS">Verlust</option><option value="PRIVATE_WITHDRAWAL">Private Entnahme</option><option value="OTHER">Sonstiger Abgang</option></select></label>' +
            modalMoney('disposalProceeds', 'Veräußerungserlös', '0.00') +
            '<label class="acc-inline"><input type="checkbox" id="disposalVatReviewed"> USt-Folgen geprüft</label></div><div id="disposalPreview" class="acc-alert">Abgangsvorschau prüfen.</div>';
        adminOpenModal('Anlagenabgang', body, { type: 'form', buttons: [
            { label: 'Vorschau', variant: 'secondary', onClick: async function () {
                try {
                    var data = await request('asset_disposal_preview', { method: 'POST', replacements: { id: asset.id }, body: disposalInput() });
                    document.getElementById('disposalPreview').textContent =
                        'Restbuchwert ' + money(data.disposal.book_value) + ' · Rest-AfA ' + money(data.disposal.final_depreciation_amount) +
                        ' · Gewinn/Verlust ' + money(data.disposal.gain_loss_amount);
                } catch (error) { document.getElementById('disposalPreview').textContent = error.message; }
            } },
            { label: 'Abgang buchen', variant: 'danger', onClick: async function () {
                try {
                    await request('asset_dispose', { method: 'POST', replacements: { id: asset.id }, body: disposalInput() });
                    adminCloseModal(); notify('success', 'Anlagenabgang wurde erfasst.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function disposalInput() {
        return {
            disposal_date: document.getElementById('disposalDate').value,
            disposal_type: document.getElementById('disposalType').value,
            disposal_proceeds: decimal(document.getElementById('disposalProceeds').value),
            vat_effects_reviewed: document.getElementById('disposalVatReviewed').checked
        };
    }

    function taxExportsView() {
            var year = Number(state.filters.year);
            var chartOptions = state.charts.map(function (chart) {
                return '<option value="' + Number(chart.id) + '"' +
                    (Number(chart.id) === Number(state.taxChartId) ? ' selected' : '') + '>' +
                    escapeHtml(chart.code + ' · ' + chart.name) + '</option>';
            }).join('');
            var yearOptions = Array.from(new Set(state.taxYears.concat([year]))).sort(function (a, b) { return b - a; }).map(function (item) {
                return '<option value="' + Number(item) + '"' + (Number(item) === year ? ' selected' : '') + '>' +
                    Number(item) + '</option>';
            }).join('');
            view.innerHTML = '<div class="acc-toolbar"><div class="acc-filters">' +
                '<label class="acc-field"><span class="acc-label">Kontenrahmen</span><select class="acc-select" id="taxExportChart">' +
                    chartOptions + '</select></label>' +
                '<label class="acc-field"><span class="acc-label">Steuerjahr</span><select class="acc-select" id="taxExportYear">' +
                    yearOptions + '</select></label></div>' +
                (canManage ? '<button class="acc-btn acc-btn--secondary" id="taxProfileEdit">Steuerliche Stammdaten</button>' : '') +
                '</div><div class="acc-alert acc-alert--warning" style="margin-bottom:1rem">Die Exporte sind Vorbereitungsdateien. Eine erfolgreiche technische Prüfung ist keine steuerliche Vollständigkeitsbestätigung und keine Übermittlung an ELSTER.</div>' +
                '<div class="acc-grid acc-grid--kpi">' + state.taxTypes.map(function (type) {
                    return '<article class="acc-card"><div class="acc-card__header"><h2 class="acc-card__title">' +
                        escapeHtml(type.label) + '</h2><span class="acc-badge ' +
                        (type.enabled ? 'acc-badge--success' : 'acc-badge--danger') + '">' +
                        (type.enabled ? 'Verfügbar' : 'Deaktiviert') + '</span></div>' +
                        '<p class="acc-muted">' + escapeHtml(type.disabled_reason || (
                            type.xml_official ? 'Offizielle XML-Version konfiguriert.' : 'XML: interner strukturierter Datenaustausch.'
                        )) + '</p><p class="acc-muted">' + escapeHtml(
                            type.pdf_official ? 'Amtlicher PDF-Vordruck konfiguriert.' : 'PDF: markierte Vorbereitungsunterlage.'
                        ) + '</p>' + (canManage
                            ? '<button class="acc-btn acc-btn--primary acc-btn--small" type="button" data-tax-type="' +
                                escapeHtml(type.type) + '"' + (type.enabled ? '' : ' disabled') + '>Validieren & exportieren</button>'
                            : '<span class="acc-badge">Nur Lesen</span>') + '</article>';
                }).join('') + '</div><section class="acc-table-card" style="margin-top:1rem"><div class="acc-card__header" style="padding:1rem 1rem 0">' +
                '<h2 class="acc-card__title">Exporthistorie</h2><span class="acc-card__meta">' + state.taxExports.length + ' Exporte</span></div>' +
                (state.taxExports.length ? '<div class="acc-table-scroll"><table class="acc-table"><thead><tr><th>Zeitpunkt</th><th>Steuerart</th><th>Jahr</th><th>Format</th><th>Status</th><th>Version</th><th>Aktion</th></tr></thead><tbody>' +
                    state.taxExports.map(function (item) {
                        return '<tr><td>' + escapeHtml(dateLabel(item.created_at) + ' ' + String(item.created_at).slice(11, 16)) +
                            '</td><td>' + escapeHtml(item.tax_type) + '</td><td>' + Number(item.tax_year) + '</td><td>' +
                            escapeHtml(item.export_format) + '</td><td>' + statusBadge(item.status === 'CREATED' ? 'POSTED' : item.status) +
                            '</td><td>' + escapeHtml(item.schema_version || item.form_version || 'Arbeitsversion') +
                            '</td><td><a class="acc-btn acc-btn--secondary acc-btn--small" href="' +
                            endpoint('tax_export_download', { id: item.id }) + '">Download</a></td></tr>';
                    }).join('') + '</tbody></table></div>' : emptyState('Noch keine Exporte', 'Validiere und exportiere zuerst eine Steuerart.')) +
                '</section>';
            document.getElementById('taxExportChart').addEventListener('change', async function () {
                state.taxChartId = Number(this.value);
                await loadTaxExportMeta();
                taxExportsView();
            });
            document.getElementById('taxExportYear').addEventListener('change', async function () {
                state.filters.year = this.value;
                await loadTaxExportMeta();
                taxExportsView();
            });
            var profileButton = document.getElementById('taxProfileEdit');
            if (profileButton) profileButton.addEventListener('click', editTaxProfile);
            view.querySelectorAll('[data-tax-type]').forEach(function (button) {
                button.addEventListener('click', function () { taxExportDialog(button.dataset.taxType); });
            });
        }

        function editTaxProfile() {
            var profile = state.taxProfile || {};
            var body = '<div class="acc-modal-grid">' +
                modalInputValue('taxpayerName', 'Name des Steuerpflichtigen', profile.taxpayer_name) +
                modalInputValue('legalForm', 'Rechtsform', profile.legal_form) +
                selectField('profitMethod', 'Gewinnermittlungsart', '<option value="EUR">EÜR</option><option value="BALANCE">Bilanz</option>', profile.profit_determination || 'EUR') +
                modalInputValue('taxNumber', 'Steuernummer', profile.tax_number) +
                modalInputValue('vatId', 'USt-IdNr.', profile.vat_id) +
                modalInputValue('taxOffice', 'Finanzamt', profile.tax_office) +
                modalInputValue('taxStreet', 'Straße', profile.street) +
                modalInputValue('taxPostalCode', 'PLZ', profile.postal_code) +
                modalInputValue('taxCity', 'Ort', profile.city) +
                modalInputValue('taxMunicipality', 'Gemeinde', profile.municipality) +
                selectField('ustvaCycle', 'UStVA-Zyklus', '<option value="NONE">Keine Voranmeldungspflicht</option><option value="MONTHLY">Monatlich</option><option value="QUARTERLY">Vierteljährlich</option><option value="ANNUAL">Jährlich</option>', profile.ustva_cycle || 'NONE') +
                modalInputValue('tradeAllowance', 'Gewerbesteuerlicher Freibetrag', profile.trade_tax_allowance) +
                modalInputValue('tradeAdditionRate', 'Steuermesszahl (dezimal)', profile.trade_tax_addition_rate) +
                modalInputValue('municipalityRate', 'Hebesatz % (nur Prognose)', profile.municipality_trade_tax_rate) +
                '</div>';
            adminOpenModal('Steuerliche Stammdaten', body, { type: 'form', buttons: [
                { label: 'Speichern', variant: 'primary', onClick: async function () {
                    try {
                        await request('tax_export_profile', { method: 'POST', body: {
                            chart_of_accounts_id: state.taxChartId,
                            taxpayer_name: document.getElementById('taxpayerName').value.trim(),
                            legal_form: document.getElementById('legalForm').value.trim(),
                            profit_determination: document.getElementById('profitMethod').value,
                            tax_number: document.getElementById('taxNumber').value.trim(),
                            vat_id: document.getElementById('vatId').value.trim(),
                            tax_office: document.getElementById('taxOffice').value.trim(),
                            street: document.getElementById('taxStreet').value.trim(),
                            postal_code: document.getElementById('taxPostalCode').value.trim(),
                            city: document.getElementById('taxCity').value.trim(),
                            municipality: document.getElementById('taxMunicipality').value.trim(),
                            ustva_cycle: document.getElementById('ustvaCycle').value,
                            trade_tax_allowance: document.getElementById('tradeAllowance').value || null,
                            trade_tax_addition_rate: document.getElementById('tradeAdditionRate').value || null,
                            municipality_trade_tax_rate: document.getElementById('municipalityRate').value || null
                        } });
                        adminCloseModal(); notify('success', 'Steuerliche Stammdaten gespeichert.');
                        await reload();
                    } catch (error) { notify('error', error.message); }
                } },
                { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
            ] });
        }

        function modalInputValue(id, label, value) {
            return '<label class="acc-field"><span class="acc-label">' + escapeHtml(label) +
                '</span><input class="acc-input" id="' + id + '" value="' + escapeHtml(value || '') + '"></label>';
        }

        async function taxExportDialog(type) {
            var year = Number(state.filters.year);
            var periods = state.periods.filter(function (item) {
                return Number(item.year) === year && Number(item.chart_of_accounts_id) === Number(state.taxChartId);
            });
            var selections = taxPeriodSelections(type, periods);
            var body = '<div class="acc-field"><label class="acc-label" for="taxPeriodSelection">Periode</label>' +
                '<select class="acc-select" id="taxPeriodSelection">' + selections.map(function (selection) {
                    return '<option value="' + escapeHtml(selection.value) + '">' + escapeHtml(selection.label) + '</option>';
                }).join('') + '</select></div>' +
                '<div id="taxValidationPreview" class="acc-alert" style="margin-top:.75rem">Klicke auf „Validieren“, um die Datenbasis und offenen Angaben zu prüfen.</div>';
            adminOpenModal('Steuerexport ' + escapeHtml(type), body, { type: 'form', buttons: [
                { label: 'Validieren', variant: 'secondary', onClick: async function () { await validateTaxExport(type); } },
                { label: 'PDF erzeugen', variant: 'primary', onClick: async function () { await createTaxExport(type, 'PDF'); } },
                { label: 'XML erzeugen', variant: 'primary', onClick: async function () { await createTaxExport(type, 'XML'); } },
                { label: 'Schließen', variant: 'secondary', onClick: adminCloseModal }
            ] });
        }

        function taxExportPayload(type) {
            var selection = document.getElementById('taxPeriodSelection').value.split('|');
            return {
                chart_id: state.taxChartId,
                tax_year: Number(state.filters.year),
                from: selection[0],
                to: selection[1],
                tax_type: type
            };
        }

        function taxPeriodSelections(type, periods) {
            var values = [];
            periods.forEach(function (period) {
                var start = String(period.start_date);
                var end = String(period.end_date);
                var fullLabel = 'Geschäftsperiode ' + dateLabel(start) + ' – ' + dateLabel(end);
                if (type !== 'USTVA') {
                    values.push({ value: start + '|' + end, label: fullLabel });
                    return;
                }
                var cycle = String((state.taxProfile && state.taxProfile.ustva_cycle) || 'QUARTERLY');
                if (cycle === 'ANNUAL') {
                    values.push({ value: start + '|' + end, label: fullLabel + ' · Jahres-UStVA' });
                    return;
                }
                var step = cycle === 'MONTHLY' ? 1 : 3;
                var cursor = new Date(start + 'T00:00:00');
                var periodEnd = new Date(end + 'T23:59:59');
                while (cursor <= periodEnd) {
                    var segmentStart = new Date(cursor);
                    var segmentEnd = new Date(segmentStart.getFullYear(), segmentStart.getMonth() + step, 0);
                    if (segmentEnd > periodEnd) segmentEnd = new Date(periodEnd);
                    values.push({
                        value: formatIsoDate(segmentStart) + '|' + formatIsoDate(segmentEnd),
                        label: (step === 1
                            ? segmentStart.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
                            : 'Q' + (Math.floor(segmentStart.getMonth() / 3) + 1) + ' ' + segmentStart.getFullYear()) +
                            ' · ' + dateLabel(formatIsoDate(segmentStart)) + ' – ' + dateLabel(formatIsoDate(segmentEnd))
                    });
                    cursor = new Date(segmentEnd.getFullYear(), segmentEnd.getMonth() + 1, 1);
                }
            });
            if (!values.length) {
                var fallbackYear = Number(state.filters.year);
                values.push({
                    value: fallbackYear + '-01-01|' + fallbackYear + '-12-31',
                    label: 'Kalenderjahr ' + fallbackYear
                });
            }
            return values;
        }

        function formatIsoDate(date) {
            return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') +
                '-' + String(date.getDate()).padStart(2, '0');
        }

        async function validateTaxExport(type) {
            var preview = document.getElementById('taxValidationPreview');
            preview.textContent = 'Daten werden geprüft…';
            try {
                var data = await request('tax_export_validate', {
                    method: 'POST', replacements: { type: type }, body: taxExportPayload(type)
                });
                preview.innerHTML = validationHtml(data);
            } catch (error) { preview.textContent = error.message; }
        }

        async function createTaxExport(type, format) {
            try {
                var payload = taxExportPayload(type);
                payload.format = format;
                var data = await request('tax_export_create', {
                    method: 'POST', replacements: { type: type }, body: payload
                });
                adminCloseModal();
                notify('success', format + '-Export wurde erstellt. Es erfolgte keine Übermittlung.');
                if (data.export && data.export.id) {
                    window.open(endpoint('tax_export_download', { id: data.export.id }), '_blank', 'noopener');
                }
                await reload();
            } catch (error) { notify('error', error.message); }
        }

        function validationHtml(data) {
            var rows = (data.validations || []).map(function (item) {
                var css = item.severity === 'ERROR' ? 'acc-negative' : item.severity === 'WARNING' ? 'acc-warning' : 'acc-muted';
                return '<li class="' + css + '"><strong>' + escapeHtml(item.severity) + ':</strong> ' +
                    escapeHtml(item.message) + (item.field_reference ? ' <span class="acc-muted">[' +
                        escapeHtml(item.field_reference) + ']</span>' : '') + '</li>';
            }).join('');
            var values = Object.keys(data.preview || {}).map(function (key) {
                var value = data.preview[key];
                if (typeof value === 'object' && value !== null) return '';
                return '<tr><th>' + escapeHtml(key) + '</th><td class="acc-money">' +
                    escapeHtml(String(key).endsWith('_minor') ? money(Number(value) / 100) : value) + '</td></tr>';
            }).join('');
            return '<p><strong>' + (data.can_export ? 'Export technisch möglich.' : 'Export durch Fehler blockiert.') +
                '</strong></p><table class="acc-table">' + values + '</table><ul style="margin:.75rem 0 0;padding-left:1.1rem">' +
                rows + '</ul>';
    }

    function editVatRegime(chartId) {
        var chart = state.charts.find(function (item) { return Number(item.id) === chartId; });
        if (!chart) return;
        var body = '<label class="acc-field"><span class="acc-label">Umsatzsteuerstatus</span>' +
            '<select class="acc-select" id="chartVatRegime"><option value="STANDARD">Regelbesteuerung / Umsatzsteuer ausweisen</option>' +
            '<option value="SMALL_BUSINESS">Kleinunternehmerregelung nach § 19 UStG</option></select></label>' +
            '<p class="acc-alert acc-alert--warning">Bei Kleinunternehmerregelung bleiben Steuerbeträge auf 0,00 EUR. Vorhandene Steuerbuchungen werden nicht gelöscht oder verändert.</p>';
        adminOpenModal('Umsatzsteuerstatus ändern', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                var regime = document.getElementById('chartVatRegime').value;
                try {
                    await request('chart_update', { method: 'PATCH', replacements: { id: chartId }, body: {
                        vat_regime: regime,
                        is_vat_liable: regime === 'STANDARD' ? 1 : 0
                    } });
                    adminCloseModal(); notify('success', 'Umsatzsteuerstatus gespeichert.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.getElementById('chartVatRegime').value = chart.vat_regime || 'STANDARD';
    }

    function createSetting(type) {
        if (type === 'chart') {
            openCreateModal('Kontenrahmen anlegen', '<div class="acc-modal-grid">' + modalInput('settingCode', 'Code') + modalInput('settingName', 'Bezeichnung') +
                modalInput('settingVersion', 'Version') + '</div>', 'charts', function () {
                return { code: document.getElementById('settingCode').value.trim(), name: document.getElementById('settingName').value.trim(), version: document.getElementById('settingVersion').value.trim() };
            });
        } else if (type === 'category') {
            var body = '<div class="acc-modal-grid">' + modalInput('settingCode', 'Code') + modalInput('settingName', 'Bezeichnung') +
                modalInput('settingSection', 'Steuerlicher Abschnitt') +
                '<label class="acc-field"><span class="acc-label">Vorzeichen / Buchungsseite</span><select class="acc-select" id="settingSide"><option value="CREDIT">Haben</option><option value="DEBIT">Soll</option></select></label></div>';
            openCreateModal('EÜR-Kategorie anlegen', body, 'eur_categories', function () {
                return { code: document.getElementById('settingCode').value.trim(), name: document.getElementById('settingName').value.trim(), section: document.getElementById('settingSection').value.trim(), report_side: document.getElementById('settingSide').value, is_deductible: 1 };
            });
        } else {
            var taxBody = '<div class="acc-modal-grid">' + modalInput('settingCode', 'Steuerkennzeichen') + modalInput('settingName', 'Bezeichnung') +
                '<label class="acc-inline"><input type="checkbox" id="settingVat"> Umsatzsteuerrelevant</label><label class="acc-inline"><input type="checkbox" id="settingDeductible"> Vorsteuer abziehbar</label></div>';
            openCreateModal('Steuerschlüssel anlegen', taxBody, 'tax_keys', function () {
                return { code: document.getElementById('settingCode').value.trim(), name: document.getElementById('settingName').value.trim(), is_vat_relevant: document.getElementById('settingVat').checked ? 1 : 0, is_input_tax_deductible: document.getElementById('settingDeductible').checked ? 1 : 0 };
            });
        }
    }

    function modalInput(id, label) {
        return '<label class="acc-field"><span class="acc-label">' + escapeHtml(label) + '</span><input class="acc-input" id="' + id + '"></label>';
    }

    function openCreateModal(title, body, apiName, payloadFactory) {
        adminOpenModal(title, body, { type: 'form', buttons: [
            { label: 'Anlegen', variant: 'primary', onClick: async function () {
                try {
                    await request(apiName, { method: 'POST', body: payloadFactory() });
                    adminCloseModal(); notify('success', 'Daten wurden gespeichert.'); await reload();
                } catch (error) { notify('error', error.message); }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
    }

    function render() {
        switch (section) {
            case 'dashboard': dashboard(); break;
            case 'bookings': if (config.booking_id) bookingDetail(); else bookingTable(); break;
            case 'bookings/create': bookingForm(); break;
            case 'income': bookingTable('INCOME'); break;
            case 'expenses': bookingTable('EXPENSE'); break;
            case 'invoices': invoicesView(); break;
            case 'assets': assetsView(); break;
            case 'accounts': accountsView(); break;
            case 'periods': periodsView(); break;
            case 'vouchers': vouchersView(); break;
            case 'euer': eurView(); break;
            case 'tax-exports': taxExportsView(); break;
            case 'settings': settingsView(); break;
            default: view.innerHTML = emptyState('Bereich nicht verfügbar', 'Dieser Buchhaltungsbereich ist nicht freigeschaltet.');
        }
        loading.hidden = true;
        errorRoot.hidden = true;
        view.hidden = false;
    }

    async function reload() {
        loading.hidden = false;
        errorRoot.hidden = true;
        view.hidden = true;
        try {
            await loadShared();
            await loadExtras();
            render();
        } catch (error) {
            loading.hidden = true;
            view.hidden = true;
            errorRoot.hidden = false;
            errorRoot.innerHTML = '<strong>Buchhaltungsdaten konnten nicht geladen werden.</strong><span>' + escapeHtml(error.message) + '</span>';
            notify('error', error.message);
        }
    }

    document.getElementById('accountingRefresh').addEventListener('click', reload);
    reload();
}());
