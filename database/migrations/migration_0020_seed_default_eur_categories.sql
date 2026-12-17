-- Configurable baseline EÜR categories. These are tax report categories, not SKR04 accounts.
START TRANSACTION;

INSERT INTO accounting_eur_categories
    (code, name, section, report_side, is_deductible, is_active, configuration, created_at, updated_at)
VALUES
    ('BUSINESS_INCOME', 'Betriebseinnahmen', 'BUSINESS_INCOME', 'CREDIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('VAT_PAYMENT', 'Umsatzsteuerzahlungen und Umsatzsteuererstattungen', 'VAT_PAYMENT', 'CREDIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('OPERATING_EXPENSE', 'Betriebsausgaben', 'OPERATING_EXPENSE', 'DEBIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('INPUT_VAT', 'Vorsteuer', 'INPUT_VAT', 'DEBIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('DEPRECIATION', 'Abschreibungen', 'DEPRECIATION', 'DEBIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('NON_DEDUCTIBLE_EXPENSE', 'Nicht abzugsfähige Betriebsausgaben', 'NON_DEDUCTIBLE_EXPENSE', 'DEBIT', FALSE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('PRIVATE_WITHDRAWAL', 'Privatentnahmen', 'PRIVATE_WITHDRAWAL', 'DEBIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('PRIVATE_DEPOSIT', 'Privateinlagen', 'PRIVATE_DEPOSIT', 'CREDIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('OTHER_TAX_RELEVANT', 'Sonstige steuerlich relevante Vorgänge', 'ADJUSTMENT', 'DEBIT', TRUE, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    section = VALUES(section),
    report_side = VALUES(report_side),
    is_deductible = VALUES(is_deductible),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;

COMMIT;
