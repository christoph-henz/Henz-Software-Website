START TRANSACTION;

SET @skr04_id = (SELECT id FROM accounting_chart_of_accounts WHERE code = 'SKR04' LIMIT 1);
SET @eur_depreciation_id = (SELECT id FROM accounting_eur_categories WHERE code = 'DEPRECIATION' LIMIT 1);
SET @afa_standard_id = (SELECT id FROM accounting_accounts WHERE chart_of_accounts_id = @skr04_id AND account_number = '6220' LIMIT 1);
SET @afa_vehicle_id = (SELECT id FROM accounting_accounts WHERE chart_of_accounts_id = @skr04_id AND account_number = '6222' LIMIT 1);

UPDATE accounting_asset_categories
SET account_id = @afa_standard_id,
    depreciation_eur_category_id = @eur_depreciation_id
WHERE code <> 'VEHICLES';

UPDATE accounting_asset_categories
SET account_id = COALESCE(@afa_vehicle_id, @afa_standard_id),
    depreciation_eur_category_id = @eur_depreciation_id
WHERE code = 'VEHICLES';

COMMIT;
