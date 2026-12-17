-- Introduce role-based permissions and migrate the legacy bit mask without
-- losing the permissions already assigned to existing users.

CREATE TABLE IF NOT EXISTS roles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_roles_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INT NOT NULL,
    permission_id INT NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
    user_id INT NOT NULL,
    role_id INT NOT NULL,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Direct per-user permission grants, in addition to whatever the user's
-- roles already provide.
CREATE TABLE IF NOT EXISTS user_permissions (
    user_id INT NOT NULL,
    permission_id INT NOT NULL,
    PRIMARY KEY (user_id, permission_id),
    CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_user_permissions_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `henz_software_main`.`users` 
DROP COLUMN `role_mask`;

ALTER TABLE `henz_software_main`.`permissions` 
DROP COLUMN `bit_value`,
DROP INDEX `idx_bit_value` ,
DROP INDEX `bit_value` ;

UPDATE permissions SET slug = CASE slug
    WHEN 'view_appointments' THEN 'booking.view'
    WHEN 'manage_appointments' THEN 'booking.manage'
    WHEN 'storno_appointment' THEN 'booking.cancel'
    WHEN 'delete_appointment' THEN 'booking.delete'
    WHEN 'view_analytics' THEN 'analytics.view'
    WHEN 'view_projects' THEN 'project.view'
    WHEN 'manage_projects' THEN 'project.manage'
    WHEN 'delete_projects' THEN 'project.delete'
    WHEN 'manage_openings' THEN 'availability.manage'
    WHEN 'manage_holidays' THEN 'availability.manage_holidays'
    WHEN 'view_services' THEN 'service.view'
    WHEN 'manage_services' THEN 'service.manage'
    WHEN 'delete_services' THEN 'service.delete'
    WHEN 'view_media' THEN 'media.view'
    WHEN 'manage_media' THEN 'media.manage'
    WHEN 'view_clients' THEN 'client.view'
    WHEN 'manage_clients' THEN 'client.manage'
    WHEN 'delete_clients' THEN 'client.delete'
    WHEN 'view_payments' THEN 'payment.view'
    WHEN 'manage_payments' THEN 'payment.manage'
    WHEN 'view_users' THEN 'user.view'
    WHEN 'manage_users' THEN 'user.manage'
    WHEN 'view_finances' THEN 'finance.view'
    WHEN 'manage_finances' THEN 'finance.manage'
    WHEN 'view_settings' THEN 'setting.view'
    WHEN 'manage_settings' THEN 'setting.manage'
    ELSE slug
END;

INSERT IGNORE INTO permissions (name, slug, description) VALUES
    ('Administrator-Einstellungen verwalten', 'admin_setting.manage', 'Can manage roles and security-sensitive administration settings'),
    ('Formularvorlagen verwalten', 'form_template.manage', 'Can manage form templates'),
    ('Formularvorlagen für Klienten verwenden', 'form_template.use_for_clients', 'Can use form templates for clients'),
    ('Menü anzeigen', 'menu.view', 'Can view menu management'),
    ('Menü verwalten', 'menu.manage', 'Can manage menus'),
    ('Inhalte anzeigen', 'article.view', 'Can view articles'),
    ('Inhalte verwalten', 'article.manage', 'Can manage articles');
