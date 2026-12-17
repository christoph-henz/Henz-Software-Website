CREATE TABLE IF NOT EXISTS accounting_asset_categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(80) NOT NULL,
    name VARCHAR(180) NOT NULL,
    description VARCHAR(1000) NULL,
    default_useful_life_months INT NULL,
    afa_table_reference VARCHAR(180) NULL,
    account_id INT NULL,
    depreciation_eur_category_id INT NULL,
    disposal_account_id INT NULL,
    disposal_gain_eur_category_id INT NULL,
    disposal_loss_eur_category_id INT NULL,
    is_movable BOOLEAN NOT NULL DEFAULT TRUE,
    is_depreciable BOOLEAN NOT NULL DEFAULT TRUE,
    supports_computer_rule BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_asset_category_code (code),
    INDEX idx_accounting_asset_category_active (is_active),
    CONSTRAINT fk_accounting_asset_category_account
        FOREIGN KEY (account_id) REFERENCES accounting_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_category_eur
        FOREIGN KEY (depreciation_eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_category_disposal_account
        FOREIGN KEY (disposal_account_id) REFERENCES accounting_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_category_disposal_gain
        FOREIGN KEY (disposal_gain_eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_category_disposal_loss
        FOREIGN KEY (disposal_loss_eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_depreciation_rules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tax_year SMALLINT UNSIGNED NOT NULL,
    rule_code VARCHAR(80) NOT NULL,
    name VARCHAR(180) NOT NULL,
    gwg_limit DECIMAL(15,2) NULL,
    pool_lower_limit DECIMAL(15,2) NULL,
    pool_upper_limit DECIMAL(15,2) NULL,
    pool_useful_life_months INT NULL,
    recording_limit DECIMAL(15,2) NULL,
    computer_useful_life_months INT NULL,
    legal_reference VARCHAR(500) NULL,
    source_url VARCHAR(1000) NULL,
    version VARCHAR(80) NOT NULL,
    configuration JSON NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_depreciation_rule (tax_year, rule_code, version),
    INDEX idx_accounting_depreciation_rule_year (tax_year, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_assets (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    asset_number VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT NULL,
    category_id INT NOT NULL,
    location VARCHAR(180) NULL,
    serial_number VARCHAR(180) NULL,
    manufacturer VARCHAR(180) NULL,
    supplier_id INT NULL,
    invoice_link_id INT NULL,
    voucher_id INT NULL,
    source_booking_id BIGINT UNSIGNED NULL,
    rule_id INT NULL,
    acquisition_date DATE NOT NULL,
    commissioning_date DATE NULL,
    invoice_number VARCHAR(100) NULL,
    acquisition_cost_net DECIMAL(15,2) NOT NULL,
    acquisition_incidental_costs DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    discounts DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    input_tax_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    deductible_input_tax DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    non_deductible_input_tax DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    acquisition_cost_gross DECIMAL(15,2) NOT NULL,
    depreciable_basis DECIMAL(15,2) NOT NULL,
    depreciation_start_date DATE NOT NULL,
    depreciation_method ENUM('LINEAR', 'IMMEDIATE_GWG', 'POOL', 'IMMEDIATE_SPECIAL') NOT NULL,
    useful_life_months INT NOT NULL,
    is_movable BOOLEAN NOT NULL DEFAULT TRUE,
    is_depreciable BOOLEAN NOT NULL DEFAULT TRUE,
    is_independently_usable BOOLEAN NOT NULL DEFAULT TRUE,
    is_asset_treatment BOOLEAN NOT NULL DEFAULT TRUE,
    computer_rule_applied BOOLEAN NOT NULL DEFAULT FALSE,
    tax_basis_note VARCHAR(1000) NULL,
    source_rule_reference VARCHAR(500) NULL,
    opening_book_value DECIMAL(15,2) NOT NULL,
    status ENUM('ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED', 'REVIEW') NOT NULL DEFAULT 'ACTIVE',
    disposal_date DATE NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_asset_number (chart_of_accounts_id, asset_number),
    INDEX idx_accounting_asset_category (category_id),
    INDEX idx_accounting_asset_acquisition (acquisition_date),
    INDEX idx_accounting_asset_status (status),
    CONSTRAINT fk_accounting_asset_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_category
        FOREIGN KEY (category_id) REFERENCES accounting_asset_categories(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_invoice
        FOREIGN KEY (invoice_link_id) REFERENCES accounting_invoice_links(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_voucher
        FOREIGN KEY (voucher_id) REFERENCES accounting_vouchers(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_source_booking
        FOREIGN KEY (source_booking_id) REFERENCES accounting_bookings(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_rule
        FOREIGN KEY (rule_id) REFERENCES accounting_depreciation_rules(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_accounting_asset_amounts CHECK (
        acquisition_cost_net >= 0 AND acquisition_cost_gross >= 0 AND depreciable_basis >= 0
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_acquisitions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    asset_id INT NOT NULL,
    acquisition_date DATE NOT NULL,
    description VARCHAR(500) NOT NULL,
    amount_net DECIMAL(15,2) NOT NULL,
    deductible_input_tax DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    non_deductible_input_tax DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    incidental_costs DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    discount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    capitalizable_amount DECIMAL(15,2) NOT NULL,
    invoice_link_id INT NULL,
    voucher_id INT NULL,
    booking_id BIGINT UNSIGNED NULL,
    source_reference VARCHAR(255) NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_accounting_asset_acquisition_asset (asset_id),
    CONSTRAINT fk_accounting_asset_acquisition_asset
        FOREIGN KEY (asset_id) REFERENCES accounting_assets(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_acquisition_invoice
        FOREIGN KEY (invoice_link_id) REFERENCES accounting_invoice_links(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_acquisition_voucher
        FOREIGN KEY (voucher_id) REFERENCES accounting_vouchers(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_acquisition_booking
        FOREIGN KEY (booking_id) REFERENCES accounting_bookings(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_acquisition_user
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_pools (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    pool_number VARCHAR(50) NOT NULL,
    fiscal_year SMALLINT UNSIGNED NOT NULL,
    name VARCHAR(180) NOT NULL,
    rule_id INT NOT NULL,
    total_basis DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    status ENUM('OPEN', 'DEPRECIATING', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_asset_pool (chart_of_accounts_id, pool_number),
    UNIQUE KEY uq_accounting_asset_pool_year (chart_of_accounts_id, fiscal_year),
    CONSTRAINT fk_accounting_asset_pool_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_pool_rule
        FOREIGN KEY (rule_id) REFERENCES accounting_depreciation_rules(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_pool_user
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_pool_entries (
    asset_id INT NOT NULL,
    pool_id INT NOT NULL,
    entry_date DATE NOT NULL,
    source_basis DECIMAL(15,2) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (asset_id, pool_id),
    CONSTRAINT fk_accounting_asset_pool_entry_asset
        FOREIGN KEY (asset_id) REFERENCES accounting_assets(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_pool_entry_pool
        FOREIGN KEY (pool_id) REFERENCES accounting_asset_pools(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_depreciation_runs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    fiscal_year SMALLINT UNSIGNED NOT NULL,
    status ENUM('PREVIEW', 'POSTED', 'CANCELLED') NOT NULL DEFAULT 'PREVIEW',
    run_reference VARCHAR(80) NOT NULL,
    calculated_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    posted_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    warning_count INT UNSIGNED NOT NULL DEFAULT 0,
    error_count INT UNSIGNED NOT NULL DEFAULT 0,
    calculation_snapshot JSON NULL,
    created_by INT NULL,
    posted_by INT NULL,
    posted_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_depreciation_run (chart_of_accounts_id, fiscal_year),
    CONSTRAINT fk_accounting_depreciation_run_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_depreciation_run_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_depreciation_run_posted_by
        FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_depreciations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    asset_id INT NULL,
    pool_id INT NULL,
    run_id INT NULL,
    fiscal_year SMALLINT UNSIGNED NOT NULL,
    depreciation_date DATE NOT NULL,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    depreciation_type ENUM('TAX_LINEAR', 'GWG_IMMEDIATE', 'POOL', 'SPECIAL_IMMEDIATE', 'DISPOSAL') NOT NULL,
    calculation_basis DECIMAL(15,2) NOT NULL,
    depreciation_amount DECIMAL(15,2) NOT NULL,
    accumulated_depreciation DECIMAL(15,2) NOT NULL,
    book_value DECIMAL(15,2) NOT NULL,
    booking_id BIGINT UNSIGNED NULL,
    source_reference VARCHAR(255) NOT NULL,
    status ENUM('PREVIEW', 'POSTED', 'CANCELLED') NOT NULL DEFAULT 'PREVIEW',
    calculation_data JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_asset_depreciation_source (source_reference),
    INDEX idx_accounting_asset_depreciation_year (fiscal_year, status),
    INDEX idx_accounting_asset_depreciation_asset (asset_id),
    INDEX idx_accounting_asset_depreciation_pool (pool_id),
    CONSTRAINT fk_accounting_asset_depreciation_asset
        FOREIGN KEY (asset_id) REFERENCES accounting_assets(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_depreciation_pool
        FOREIGN KEY (pool_id) REFERENCES accounting_asset_pools(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_depreciation_run
        FOREIGN KEY (run_id) REFERENCES accounting_depreciation_runs(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_depreciation_booking
        FOREIGN KEY (booking_id) REFERENCES accounting_bookings(id) ON DELETE SET NULL,
    CONSTRAINT chk_accounting_asset_depreciation_values CHECK (
        depreciation_amount >= 0 AND accumulated_depreciation >= 0 AND book_value >= 0
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_disposals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    asset_id INT NOT NULL,
    disposal_type ENUM('SALE', 'SCRAP', 'LOSS', 'PRIVATE_WITHDRAWAL', 'OTHER') NOT NULL,
    disposal_date DATE NOT NULL,
    disposal_proceeds DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    book_value DECIMAL(15,2) NOT NULL,
    final_depreciation_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    gain_loss_amount DECIMAL(15,2) NOT NULL,
    tax_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    booking_id BIGINT UNSIGNED NULL,
    notes TEXT NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_asset_disposal (asset_id),
    CONSTRAINT fk_accounting_asset_disposal_asset
        FOREIGN KEY (asset_id) REFERENCES accounting_assets(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_asset_disposal_booking
        FOREIGN KEY (booking_id) REFERENCES accounting_bookings(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_asset_disposal_user
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_asset_audit_log (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(80) NOT NULL,
    entity_id BIGINT UNSIGNED NOT NULL,
    action VARCHAR(80) NOT NULL,
    before_data JSON NULL,
    after_data JSON NULL,
    actor_type ENUM('user', 'internal') NOT NULL,
    actor_user_id INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_accounting_asset_audit_entity (entity_type, entity_id),
    CONSTRAINT fk_accounting_asset_audit_user
        FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO accounting_depreciation_rules
    (tax_year, rule_code, name, gwg_limit, pool_lower_limit, pool_upper_limit,
     pool_useful_life_months, recording_limit, computer_useful_life_months,
     legal_reference, source_url, version, configuration, is_active)
VALUES
    (
        2026, 'DE_DEFAULT_2026', 'Deutschland EStG 2026',
        800.00, 250.01, 1000.00, 60, 250.00, 12,
        '§ 6 Abs. 2 und 2a EStG; § 7 EStG; BMF IV C 3 - S 2190/21/10002 :013',
        'https://www.gesetze-im-internet.de/estg/__6.html',
        '2026.1',
        JSON_OBJECT('gwg_net_basis', TRUE, 'computer_rule_opt_in', TRUE, 'monthly_proration', TRUE),
        TRUE
    )
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    gwg_limit = VALUES(gwg_limit),
    pool_lower_limit = VALUES(pool_lower_limit),
    pool_upper_limit = VALUES(pool_upper_limit),
    pool_useful_life_months = VALUES(pool_useful_life_months),
    recording_limit = VALUES(recording_limit),
    computer_useful_life_months = VALUES(computer_useful_life_months),
    legal_reference = VALUES(legal_reference),
    source_url = VALUES(source_url),
    configuration = VALUES(configuration),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;

INSERT INTO accounting_asset_categories
    (code, name, default_useful_life_months, afa_table_reference, is_movable,
     is_depreciable, supports_computer_rule, is_active)
VALUES
    ('IT_HARDWARE', 'Server und IT-Hardware', NULL, 'BMF 22.02.2022 bzw. amtliche AfA-Tabelle prüfen', TRUE, TRUE, TRUE, TRUE),
    ('IT_PERIPHERAL', 'Computer und Peripheriegeräte', NULL, 'BMF 22.02.2022 bzw. amtliche AfA-Tabelle prüfen', TRUE, TRUE, TRUE, TRUE),
    ('NETWORK', 'Netzwerkhardware', NULL, 'Manuelle AfA-Tabellenprüfung erforderlich', TRUE, TRUE, FALSE, TRUE),
    ('SOFTWARE', 'Software und Lizenzen', NULL, 'BMF 22.02.2022 bzw. amtliche AfA-Tabelle prüfen', TRUE, TRUE, TRUE, TRUE),
    ('OFFICE', 'Büroausstattung', NULL, 'Amtliche AfA-Tabelle, Einzelprüfung', TRUE, TRUE, FALSE, TRUE),
    ('FURNITURE', 'Möbel', NULL, 'Amtliche AfA-Tabelle, Einzelprüfung', TRUE, TRUE, FALSE, TRUE),
    ('MACHINERY', 'Maschinen und technische Anlagen', NULL, 'Amtliche AfA-Tabelle, Branchen-ND', TRUE, TRUE, FALSE, TRUE),
    ('VEHICLES', 'Fahrzeuge', NULL, 'AfA-Tabelle Fahrzeuge/Einzelfall', TRUE, TRUE, FALSE, TRUE),
    ('TOOLS', 'Werkzeuge', NULL, 'Amtliche AfA-Tabelle, Einzelprüfung', TRUE, TRUE, FALSE, TRUE),
    ('OTHER', 'Sonstige Betriebsausstattung', NULL, 'Manuelle Prüfung erforderlich', TRUE, TRUE, FALSE, TRUE)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    default_useful_life_months = VALUES(default_useful_life_months),
    afa_table_reference = VALUES(afa_table_reference),
    is_movable = VALUES(is_movable),
    is_depreciable = VALUES(is_depreciable),
    supports_computer_rule = VALUES(supports_computer_rule),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;
