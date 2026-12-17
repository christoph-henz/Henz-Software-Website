-- Add explicit VAT regime support without changing existing accounting charts.
ALTER TABLE accounting_chart_of_accounts
    ADD COLUMN vat_regime ENUM('STANDARD', 'SMALL_BUSINESS') NOT NULL DEFAULT 'STANDARD' AFTER version,
    ADD COLUMN is_vat_liable BOOLEAN NOT NULL DEFAULT TRUE AFTER vat_regime;
