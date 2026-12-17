CREATE TABLE IF NOT EXISTS accounting_tax_profiles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    taxpayer_name VARCHAR(255) NOT NULL,
    legal_form VARCHAR(80) NOT NULL,
    profit_determination ENUM('EUR', 'BALANCE') NOT NULL DEFAULT 'EUR',
    tax_number VARCHAR(80) NULL,
    vat_id VARCHAR(40) NULL,
    tax_office VARCHAR(180) NULL,
    street VARCHAR(180) NULL,
    postal_code VARCHAR(20) NULL,
    city VARCHAR(120) NULL,
    municipality VARCHAR(120) NULL,
    ustva_cycle ENUM('NONE', 'MONTHLY', 'QUARTERLY', 'ANNUAL') NOT NULL DEFAULT 'NONE',
    trade_tax_allowance DECIMAL(15,2) NULL,
    trade_tax_addition_rate DECIMAL(8,5) NULL,
    municipality_trade_tax_rate DECIMAL(8,3) NULL,
    configuration JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_tax_profile_chart (chart_of_accounts_id),
    INDEX idx_accounting_tax_profile_profit (profit_determination),
    CONSTRAINT fk_accounting_tax_profile_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_tax_form_versions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tax_type ENUM('EUER', 'USTVA', 'UST', 'GEWST') NOT NULL,
    tax_year SMALLINT UNSIGNED NOT NULL,
    schema_version VARCHAR(100) NULL,
    form_version VARCHAR(100) NULL,
    schema_path VARCHAR(1000) NULL,
    pdf_template_path VARCHAR(1000) NULL,
    mapping_path VARCHAR(1000) NULL,
    supports_official_xml BOOLEAN NOT NULL DEFAULT FALSE,
    supports_official_pdf BOOLEAN NOT NULL DEFAULT FALSE,
    official_source_url VARCHAR(1000) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    configuration JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_accounting_tax_form_version (tax_type, tax_year, schema_version, form_version),
    INDEX idx_accounting_tax_form_active (tax_type, tax_year, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_tax_exports (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    chart_of_accounts_id INT NOT NULL,
    tax_type ENUM('EUER', 'USTVA', 'UST', 'GEWST') NOT NULL,
    tax_year SMALLINT UNSIGNED NOT NULL,
    period_from DATE NOT NULL,
    period_to DATE NOT NULL,
    export_format ENUM('XML', 'PDF') NOT NULL,
    schema_version VARCHAR(100) NULL,
    form_version VARCHAR(100) NULL,
    data_basis VARCHAR(64) NOT NULL DEFAULT 'posted_payment_flows',
    is_official_format BOOLEAN NOT NULL DEFAULT FALSE,
    status ENUM('VALIDATED', 'CREATED', 'FAILED') NOT NULL,
    file_path VARCHAR(1000) NULL,
    checksum_sha256 CHAR(64) NULL,
    source_snapshot JSON NULL,
    warnings_count INT UNSIGNED NOT NULL DEFAULT 0,
    errors_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_by INT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_accounting_tax_export_type_year (tax_type, tax_year),
    INDEX idx_accounting_tax_export_created (created_at),
    INDEX idx_accounting_tax_export_chart (chart_of_accounts_id),
    CONSTRAINT fk_accounting_tax_export_chart
        FOREIGN KEY (chart_of_accounts_id) REFERENCES accounting_chart_of_accounts(id) ON DELETE RESTRICT,
    CONSTRAINT fk_accounting_tax_export_user
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_tax_export_validations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    export_id BIGINT UNSIGNED NOT NULL,
    validation_type ENUM('TECHNICAL', 'FORMAL', 'PLAUSIBILITY', 'COMPLETENESS') NOT NULL,
    severity ENUM('ERROR', 'WARNING', 'INFO') NOT NULL,
    error_code VARCHAR(100) NOT NULL,
    message VARCHAR(1000) NOT NULL,
    field_reference VARCHAR(180) NULL,
    source_reference VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_accounting_tax_validation_export (export_id),
    INDEX idx_accounting_tax_validation_severity (severity),
    CONSTRAINT fk_accounting_tax_validation_export
        FOREIGN KEY (export_id) REFERENCES accounting_tax_exports(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Form version records are intentionally configuration-only. Insert official
-- versions only after the corresponding source files have been verified.
INSERT INTO accounting_tax_form_versions (
    tax_type, tax_year, schema_version, form_version, schema_path, pdf_template_path,
    mapping_path, supports_official_xml, supports_official_pdf, official_source_url,
    is_active, configuration, created_at, updated_at
) VALUES
    (
        'EUER', 2026, NULL, 'BMF 01.09.2026', NULL,
        'app/Accounting/Exports/Elster/Forms/2026/anlage-euer-2026.pdf',
        'app/Accounting/Exports/Elster/Mappings/TaxPositionMapper.php',
        FALSE, FALSE,
        'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-09-01-anlage-EUER-2026.html',
        TRUE, JSON_OBJECT('official_template_present', TRUE, 'fillable_fields', FALSE), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    ),
    (
        'USTVA', 2026, NULL, 'BMF 29.12.2025', NULL,
        'app/Accounting/Exports/Elster/Forms/2026/ust-voranmeldung-2026.pdf',
        'app/Accounting/Exports/Elster/Mappings/TaxPositionMapper.php',
        FALSE, FALSE,
        'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/2025-12-29-vordruckmuster-USt-voranmeldung-2026.pdf',
        TRUE, JSON_OBJECT('official_template_present', TRUE, 'fillable_fields', FALSE), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    ),
    (
        'UST', 2026, NULL, 'BMF 29.12.2025', NULL,
        'app/Accounting/Exports/Elster/Forms/2026/ust-erklaerung-2026.pdf',
        'app/Accounting/Exports/Elster/Mappings/TaxPositionMapper.php',
        FALSE, FALSE,
        'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/2025-12-29-muster-USt-erklaerung-2026.html',
        TRUE, JSON_OBJECT('official_template_present', TRUE, 'fillable_fields', FALSE), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    ),
    (
        'GEWST', 2026, NULL, 'OFFICIAL-FORM-PENDING', NULL, NULL,
        'app/Accounting/Exports/Elster/Mappings/TaxPositionMapper.php',
        FALSE, FALSE,
        'https://www.elster.de/eportal/formulare-leistungen/alleformulare/gewst',
        TRUE, JSON_OBJECT('official_template_present', FALSE), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    )
ON DUPLICATE KEY UPDATE
    form_version = VALUES(form_version),
    schema_path = VALUES(schema_path),
    pdf_template_path = VALUES(pdf_template_path),
    mapping_path = VALUES(mapping_path),
    supports_official_xml = VALUES(supports_official_xml),
    supports_official_pdf = VALUES(supports_official_pdf),
    official_source_url = VALUES(official_source_url),
    configuration = VALUES(configuration),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;
