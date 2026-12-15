/* global adminOpenModal, adminCloseModal */
(function () {
    'use strict';

    var cfg = window.__ADMIN_ROLES_CONFIG || {};
    var rolesUrl = cfg.roles_url || '/roles/data';
    var roles = Array.isArray(cfg.role_catalog) ? cfg.role_catalog : [];
    var permissions = Array.isArray(cfg.permission_catalog) ? cfg.permission_catalog : [];
    var root = document.getElementById('adminRolesRoot');
    var permissionsRoot = document.getElementById('adminPermissionsRoot');
    if (!root || !permissionsRoot) return;

    function esc(value) {
        return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function render() {
        root.innerHTML = roles.length ? '<table class="admin-users-table"><thead><tr><th>Rolle</th><th>Beschreibung</th><th>Permissions</th><th>Aktionen</th></tr></thead><tbody>' +
            roles.map(function (role) {
                return '<tr><td>' + esc(role.name) + '</td><td>' + esc(role.description) + '</td><td>' +
                    esc((role.permissions || []).map(function (permission) { return permission.name; }).join(', ') || 'Keine Permissions') +
                    '</td><td><button type="button" class="admin-users-action-btn" data-edit-role="' + Number(role.id) + '">Bearbeiten</button></td></tr>';
            }).join('') + '</tbody></table>' : '<p class="admin-users-empty">Keine Rollen vorhanden.</p>';
        root.querySelectorAll('[data-edit-role]').forEach(function (button) {
            button.addEventListener('click', function () {
                openRoleModal(roles.find(function (role) { return Number(role.id) === Number(button.getAttribute('data-edit-role')); }));
            });
        });
        permissionsRoot.innerHTML = permissions.length ? '<table class="admin-users-table"><thead><tr><th>Permission</th><th>Slug</th><th>Beschreibung</th></tr></thead><tbody>' +
            permissions.map(function (permission) {
                return '<tr><td>' + esc(permission.name) + '</td><td>' + esc(permission.slug) + '</td><td>' + esc(permission.description) + '</td></tr>';
            }).join('') + '</tbody></table>' : '<p class="admin-users-empty">Keine Permissions vorhanden.</p>';
    }

    function field(id, label, value) {
        return '<div class="admin-users-field"><label class="admin-users-label" for="' + id + '">' + label +
            '</label><input id="' + id + '" class="admin-users-input" value="' + esc(value) + '" /></div>';
    }

    function responseError(json) {
        var errors = json.errors || {};
        if (Object.keys(errors).some(function (fieldName) { return errors[fieldName].indexOf('already_exists') !== -1; })) {
            return 'Name oder Slug ist bereits vergeben.';
        }
        if (errors.slug) return 'Bitte einen gültigen Slug angeben.';
        if (errors.permission_ids) return 'Bitte gültige Permissions auswählen.';
        return json.message || 'Speichern fehlgeschlagen.';
    }

    async function save(url, method, payload) {
        var response = await fetch(url, {
            method: method, credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload)
        });
        var json = await response.json();
        if (!response.ok || !json.success) throw new Error(responseError(json));
        return json.data;
    }

    function selectedPermissions() {
        return Array.from(document.querySelectorAll('[data-role-permission]:checked')).map(function (input) { return Number(input.value); });
    }

    function showError(id, error) {
        var alert = document.getElementById(id);
        if (alert) alert.textContent = error.message || 'Netzwerkfehler. Bitte erneut versuchen.';
    }

    function openRoleModal(role) {
        role = role || { name: '', slug: '', description: '', permissions: [] };
        var selectedIds = (role.permissions || []).map(function (permission) { return Number(permission.id); });
        var saving = false;
        var body = field('roleName', 'Name', role.name) + field('roleSlug', 'Slug', role.slug) + field('roleDescription', 'Beschreibung', role.description) +
            (role.id ? '<p class="admin-users-permission-helper">Änderungen gelten für alle Benutzer mit dieser Rolle.</p>' : '') +
            '<div class="admin-users-permission-list">' + permissions.map(function (permission) {
                return '<label class="admin-users-permission-item"><input type="checkbox" data-role-permission value="' + Number(permission.id) + '"' +
                    (selectedIds.indexOf(Number(permission.id)) !== -1 ? ' checked' : '') + ' /><span class="admin-users-permission-label">' + esc(permission.name) +
                    '</span><span class="admin-users-permission-desc">' + esc(permission.slug) + '</span></label>';
            }).join('') + '</div><button type="button" id="newRolePermission" class="admin-users-action-btn">Permission erstellen</button>' +
            '<div id="roleAlert" class="admin-users-alert" role="alert"></div>';

        adminOpenModal(role.id ? 'Rolle bearbeiten' : 'Rolle erstellen', body, { type: 'form', buttons: [
            { label: 'Speichern', variant: 'primary', onClick: async function () {
                if (saving) return;
                saving = true;
                try {
                    var data = await save(rolesUrl + (role.id ? '/' + Number(role.id) : ''), role.id ? 'PATCH' : 'POST', {
                        name: document.getElementById('roleName').value.trim(),
                        slug: document.getElementById('roleSlug').value.trim(),
                        description: document.getElementById('roleDescription').value.trim(),
                        permission_ids: selectedPermissions()
                    });
                    roles = roles.filter(function (item) { return Number(item.id) !== Number(data.role.id); });
                    roles.push(data.role);
                    render();
                    adminCloseModal();
                } catch (error) { showError('roleAlert', error); }
                finally { saving = false; }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: adminCloseModal }
        ] });
        document.getElementById('newRolePermission').addEventListener('click', function () {
            var draft = Object.assign({}, role, {
                name: document.getElementById('roleName').value,
                slug: document.getElementById('roleSlug').value,
                description: document.getElementById('roleDescription').value,
                permissions: selectedPermissions().map(function (id) { return { id: id }; })
            });
            openPermissionModal(function (permission) {
                if (permission) draft.permissions.push(permission);
                openRoleModal(draft);
            });
        });
    }

    function openPermissionModal(onDone) {
        var saving = false;
        var body = field('permissionName', 'Name', '') + field('permissionSlug', 'Slug (objekt.aktion)', '') + field('permissionDescription', 'Beschreibung', '') +
            '<div id="permissionAlert" class="admin-users-alert" role="alert"></div>';
        adminOpenModal('Permission erstellen', body, { type: 'form', buttons: [
            { label: 'Erstellen', variant: 'primary', onClick: async function () {
                if (saving) return;
                saving = true;
                try {
                    var data = await save(rolesUrl + '/permissions', 'POST', {
                        name: document.getElementById('permissionName').value.trim(),
                        slug: document.getElementById('permissionSlug').value.trim(),
                        description: document.getElementById('permissionDescription').value.trim()
                    });
                    permissions.push(data.permission);
                    render();
                    if (onDone) onDone(data.permission);
                    else adminCloseModal();
                } catch (error) { showError('permissionAlert', error); }
                finally { saving = false; }
            } },
            { label: 'Abbrechen', variant: 'secondary', onClick: function () { if (onDone) onDone(null); else adminCloseModal(); } }
        ] });
    }

    render();
    document.getElementById('openCreateRole').addEventListener('click', function () { openRoleModal(); });
    document.getElementById('openCreatePermission').addEventListener('click', function () { openPermissionModal(); });
}());