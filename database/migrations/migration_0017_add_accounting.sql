-- Accounting module. EÜR is the active reporting method; debit/credit lines and
-- balance/success account metadata keep the model ready for later accrual accounting.

CREATE TABLE IF NOT EXISTS accounting_chart_of_accounts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(180) NOT NULL,
    version VARCHAR(40) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_chart_code (code),
    INDEX idx_accounting_chart_active (is_active),
    CONSTRAINT fk_accounting_chart_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_eur_categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(80) NOT NULL,
    name VARCHAR(180) NOT NULL,
    section VARCHAR(80) NOT NULL,
    report_side ENUM('DEBIT', 'CREDIT') NOT NULL,
    is_deductible BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    configuration JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_eur_code (code),
    INDEX idx_accounting_eur_section (section),
    INDEX idx_accounting_eur_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_tax_keys (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(180) NOT NULL,
    is_vat_relevant BOOLEAN NOT NULL DEFAULT FALSE,
    is_input_tax_deductible BOOLEAN NOT NULL DEFAULT FALSE,
    tax_category VARCHAR(80) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_tax_key_code (code),
    INDEX idx_accounting_tax_key_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_tax_rates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tax_key_id INT NOT NULL,
    rate_percent DECIMAL(6,3) NOT NULL,
    valid_from DATE NOT NULL,
    valid_until DATE NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_tax_rate_period (tax_key_id, valid_from),
    INDEX idx_accounting_tax_rate_valid (valid_from, valid_until),
    CONSTRAINT fk_accounting_tax_rate_key
        FOREIGN KEY (tax_key_id) REFERENCES accounting_tax_keys(id) ON DELETE RESTRICT,
    CONSTRAINT chk_accounting_tax_rate_nonnegative CHECK (rate_percent >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_accounts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    account_number VARCHAR(20) NOT NULL,
    name VARCHAR(255) NOT NULL,
    account_class VARCHAR(40) NOT NULL DEFAULT '',
    account_group VARCHAR(80) NULL,
    account_type ENUM('BALANCE', 'SUCCESS') NOT NULL DEFAULT 'SUCCESS',
    account_character ENUM('ASSET', 'LIABILITY', 'EXPENSE', 'REVENUE', 'EQUITY', 'NEUTRAL') NOT NULL DEFAULT 'NEUTRAL',
    eur_category_id INT NULL,
    tax_key_id INT NULL,
    is_vat_relevant BOOLEAN NOT NULL DEFAULT FALSE,
    is_asset_account BOOLEAN NOT NULL DEFAULT FALSE,
    is_liability_account BOOLEAN NOT NULL DEFAULT FALSE,
    is_expense_account BOOLEAN NOT NULL DEFAULT FALSE,
    is_revenue_account BOOLEAN NOT NULL DEFAULT FALSE,
    tax_properties JSON NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_account_number (chart_of_accounts_id, account_number),
    INDEX idx_accounting_account_class (account_class),
    INDEX idx_accounting_account_type (account_type),
    INDEX idx_accounting_account_active (is_active),
    CONSTRAINT fk_accounting_account_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_account_eur
        FOREIGN KEY (eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_account_tax
        FOREIGN KEY (tax_key_id) REFERENCES accounting_tax_keys(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_account_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_periods (
    id INT AUTO_INCREMENT PRIMARY KEY,
    year SMALLINT UNSIGNED NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status ENUM('OPEN', 'CLOSING', 'CLOSED', 'LOCKED') NOT NULL DEFAULT 'OPEN',
    chart_of_accounts_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_accounting_period_year (year),
    INDEX idx_accounting_period_dates (start_date, end_date),
    CONSTRAINT fk_accounting_period_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT chk_accounting_period_order CHECK (end_date >= start_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_vouchers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    reference VARCHAR(180) NOT NULL,
    voucher_date DATE NOT NULL,
    file_path VARCHAR(1000) NULL,
    mime_type VARCHAR(120) NULL,
    file_size BIGINT UNSIGNED NULL,
    checksum_sha256 CHAR(64) NULL,
    source_type VARCHAR(40) NOT NULL DEFAULT 'manual',
    source_id BIGINT UNSIGNED NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_accounting_voucher_date (voucher_date),
    INDEX idx_accounting_voucher_source (source_type, source_id),
    UNIQUE KEY uq_accounting_voucher_checksum (checksum_sha256),
    CONSTRAINT fk_accounting_voucher_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_booking_templates (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(180) NOT NULL,
    description TEXT NULL,
    booking_type ENUM('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT') NOT NULL,
    definition JSON NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_template_name (name),
    INDEX idx_accounting_template_active (is_active),
    CONSTRAINT fk_accounting_template_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_invoice_links (
    id INT AUTO_INCREMENT PRIMARY KEY,
    source_type VARCHAR(40) NOT NULL,
    source_reference VARCHAR(255) NOT NULL,
    source_id BIGINT UNSIGNED NULL,
    invoice_direction ENUM('OUTGOING', 'INCOMING') NOT NULL,
    invoice_number VARCHAR(100) NOT NULL,
    invoice_date DATE NOT NULL,
    due_date DATE NOT NULL,
    performance_date DATE NULL,
    counterparty_name VARCHAR(255) NULL,
    net_amount DECIMAL(15,2) NOT NULL,
    tax_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    gross_amount DECIMAL(15,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EUR',
    status ENUM('OPEN', 'CANCELLED', 'CORRECTED') NOT NULL DEFAULT 'OPEN',
    payment_status ENUM('OPEN', 'PARTIALLY_PAID', 'PAID') NOT NULL DEFAULT 'OPEN',
    open_amount DECIMAL(15,2) NOT NULL,
    account_id INT NULL,
    eur_category_id INT NULL,
    tax_account_id INT NULL,
    tax_eur_category_id INT NULL,
    invoice_snapshot JSON NULL,
    sync_status ENUM('SYNCED', 'PENDING', 'FAILED') NOT NULL DEFAULT 'SYNCED',
    sync_error VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_invoice_source (source_type, source_reference),
    INDEX idx_accounting_invoice_source_id (source_type, source_id),
    INDEX idx_accounting_invoice_dates (invoice_date, due_date),
    INDEX idx_accounting_invoice_status (status, payment_status),
    CONSTRAINT fk_accounting_invoice_account
        FOREIGN KEY (account_id) REFERENCES accounting_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_invoice_eur
        FOREIGN KEY (eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_invoice_tax_account
        FOREIGN KEY (tax_account_id) REFERENCES accounting_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_invoice_tax_eur
        FOREIGN KEY (tax_eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT chk_accounting_invoice_open CHECK (open_amount >= 0 AND open_amount <= gross_amount)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_booking_sequences (
    year SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
    next_number BIGINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_bookings (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    booking_number VARCHAR(30) NOT NULL,
    booking_date DATE NOT NULL,
    voucher_date DATE NOT NULL,
    performance_date DATE NULL,
    payment_date DATE NULL,
    description VARCHAR(1000) NOT NULL,
    booking_type ENUM('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT') NOT NULL,
    status ENUM('DRAFT', 'POSTED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    net_amount DECIMAL(15,2) NOT NULL,
    tax_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
    gross_amount DECIMAL(15,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EUR',
    tax_key_id INT NULL,
    account_id INT NULL,
    eur_category_id INT NULL,
    period_id INT NOT NULL,
    voucher_id INT NULL,
    invoice_link_id INT NULL,
    source_type VARCHAR(40) NOT NULL DEFAULT 'manual',
    source_id BIGINT UNSIGNED NULL,
    source_reference VARCHAR(255) NULL,
    reverses_booking_id BIGINT UNSIGNED NULL,
    cancellation_reason VARCHAR(1000) NULL,
    created_by INT NULL,
    posted_by INT NULL,
    posted_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_booking_number (booking_number),
    UNIQUE KEY uq_accounting_booking_source (source_type, source_reference),
    INDEX idx_accounting_booking_dates (booking_date, payment_date),
    INDEX idx_accounting_booking_status (status),
    INDEX idx_accounting_booking_period (period_id),
    INDEX idx_accounting_booking_invoice (invoice_link_id),
    CONSTRAINT fk_accounting_booking_tax
        FOREIGN KEY (tax_key_id) REFERENCES accounting_tax_keys(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_booking_account
        FOREIGN KEY (account_id) REFERENCES accounting_accounts(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_booking_eur
        FOREIGN KEY (eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_booking_period
        FOREIGN KEY (period_id) REFERENCES accounting_periods(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_booking_voucher
        FOREIGN KEY (voucher_id) REFERENCES accounting_vouchers(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_booking_invoice
        FOREIGN KEY (invoice_link_id) REFERENCES accounting_invoice_links(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_booking_reverse
        FOREIGN KEY (reverses_booking_id) REFERENCES accounting_bookings(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_booking_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_booking_posted_by
        FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_booking_entries (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    booking_id BIGINT UNSIGNED NOT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 1,
    account_id INT NOT NULL,
    side ENUM('DEBIT', 'CREDIT') NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EUR',
    tax_key_id INT NULL,
    eur_category_id INT NULL,
    description VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_entry_position (booking_id, position),
    INDEX idx_accounting_entry_account (account_id),
    INDEX idx_accounting_entry_category (eur_category_id),
    CONSTRAINT fk_accounting_entry_booking
        FOREIGN KEY (booking_id) REFERENCES accounting_bookings(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_entry_account
        FOREIGN KEY (account_id) REFERENCES accounting_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_entry_tax
        FOREIGN KEY (tax_key_id) REFERENCES accounting_tax_keys(id) ON DELETE SET NULL,
    CONSTRAINT fk_accounting_entry_eur
        FOREIGN KEY (eur_category_id) REFERENCES accounting_eur_categories(id) ON DELETE SET NULL,
    CONSTRAINT chk_accounting_entry_positive CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_payments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    source_reference VARCHAR(255) NOT NULL,
    external_reference VARCHAR(255) NULL,
    payment_date DATE NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EUR',
    direction ENUM('INCOMING', 'OUTGOING') NOT NULL,
    payment_method VARCHAR(80) NOT NULL DEFAULT 'manual',
    status ENUM('PENDING', 'SETTLED', 'FAILED', 'REVERSED') NOT NULL DEFAULT 'SETTLED',
    metadata JSON NULL,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_payment_source (source_reference),
    INDEX idx_accounting_payment_date (payment_date),
    INDEX idx_accounting_payment_direction (direction),
    CONSTRAINT fk_accounting_payment_created_by
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_accounting_payment_positive CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_payment_allocations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    payment_id BIGINT UNSIGNED NOT NULL,
    invoice_link_id INT NOT NULL,
    amount DECIMAL(15,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EUR',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_payment_allocation (payment_id, invoice_link_id),
    INDEX idx_accounting_allocation_invoice (invoice_link_id),
    CONSTRAINT fk_accounting_allocation_payment
        FOREIGN KEY (payment_id) REFERENCES accounting_payments(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_allocation_invoice
        FOREIGN KEY (invoice_link_id) REFERENCES accounting_invoice_links(id) ON DELETE RESTRICT,
    CONSTRAINT chk_accounting_allocation_positive CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_audit_log (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    entity_type VARCHAR(80) NOT NULL,
    entity_id BIGINT UNSIGNED NOT NULL,
    action VARCHAR(80) NOT NULL,
    before_data JSON NULL,
    after_data JSON NULL,
    actor_type ENUM('user', 'internal') NOT NULL,
    actor_user_id INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_accounting_audit_entity (entity_type, entity_id),
    INDEX idx_accounting_audit_created (created_at),
    CONSTRAINT fk_accounting_audit_actor
        FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO permissions (name, slug, description) VALUES
    ('Finanzbuchhaltung anzeigen', 'finance.view', 'Can view accounting data, bookings, payments and EÜR reports'),
    ('Finanzbuchhaltung verwalten', 'finance.manage', 'Can manage, post, reverse and import accounting data');
