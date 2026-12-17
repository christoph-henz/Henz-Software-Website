-- SKR04 account seed generated from docs/Kontenrahmen.txt.
-- Uses SKR04 numbers (third tab-separated column). The source SKR03 numbers are not imported.
-- EÜR categories and tax keys are intentionally not assigned; configure them explicitly in the UI.

START TRANSACTION;

INSERT INTO accounting_chart_of_accounts (code, name, version, is_active, created_by, created_at, updated_at)
VALUES ('SKR04', 'Standardkontenrahmen SKR04', '', TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;

SET @skr04_chart_id = (SELECT id FROM accounting_chart_of_accounts WHERE code = 'SKR04' LIMIT 1);

INSERT INTO accounting_accounts (
    chart_of_accounts_id, account_number, name, account_class, account_group,
    account_type, account_character, eur_category_id, tax_key_id, is_vat_relevant,
    is_asset_account, is_liability_account, is_expense_account, is_revenue_account,
    tax_properties, is_active, created_by, created_at, updated_at
) VALUES
    -- Küchengeräte, Produktionsmaschinen
    (@skr04_chart_id, '0440', 'Maschinen', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Sammelkonto Ausstattung
    (@skr04_chart_id, '0500', 'Andere Anlagen, Betriebs- und Geschäftsausstattung', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Firmenwagen
    (@skr04_chart_id, '0520', 'Pkw', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Lieferwagen über 3,5 t, Transporter je nach Kanzlei
    (@skr04_chart_id, '0540', 'Lkw', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Theke, Vitrine, Gastraummöbel
    (@skr04_chart_id, '0640', 'Ladeneinrichtung', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Schreibtisch, Regale, Bürostuhl
    (@skr04_chart_id, '0650', 'Büroeinrichtung', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Anschaffung bis 800 Euro netto
    (@skr04_chart_id, '0670', 'Geringwertige Wirtschaftsgüter', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- 250,01 bis 1.000 Euro netto, 5 Jahre
    (@skr04_chart_id, '0675', 'Sammelposten Wirtschaftsgüter', 'Anlagevermögen', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Inventurwert Material
    (@skr04_chart_id, '1000', 'Bestand Roh-, Hilfs- und Betriebsstoffe', 'Vorräte', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Inventurwert Waren zum Stichtag
    (@skr04_chart_id, '1140', 'Bestand Waren', 'Vorräte', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Offene Ausgangsrechnungen
    (@skr04_chart_id, '1200', 'Forderungen aus Lieferungen und Leistungen', 'Finanzkonten', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Fremde Gelder, z. B. verauslagte Gebühren
    (@skr04_chart_id, '1370', 'Durchlaufende Posten', 'Finanzkonten', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Lebensmittel, Bücher
    (@skr04_chart_id, '1401', 'Abziehbare Vorsteuer 7 %', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'ASSET', NULL, NULL, 1, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Getränke, Dienstleistungen, Geräte
    (@skr04_chart_id, '1406', 'Abziehbare Vorsteuer 19 %', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'ASSET', NULL, NULL, 1, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Bankeinzahlung aus der Kasse
    (@skr04_chart_id, '1460', 'Geldtransit', 'Finanzkonten', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Bargeld, Kassenbuch, Kassenbericht
    (@skr04_chart_id, '1600', 'Kasse', 'Finanzkonten', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Geschäftskonto
    (@skr04_chart_id, '1800', 'Bank', 'Finanzkonten', NULL, 'BALANCE', 'ASSET', NULL, NULL, 0, 1, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Geld oder Waren für private Zwecke
    (@skr04_chart_id, '2100', 'Privatentnahmen allgemein', 'Privatkonten', NULL, 'BALANCE', 'EQUITY', NULL, NULL, 0, 0, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Privates Geld in den Betrieb
    (@skr04_chart_id, '2180', 'Privateinlagen', 'Privatkonten', NULL, 'BALANCE', 'EQUITY', NULL, NULL, 0, 0, 0, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Darlehen der Bank
    (@skr04_chart_id, '3150', 'Verbindlichkeiten gegenüber Kreditinstituten', 'Verbindlichkeiten', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 0, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Offene Eingangsrechnungen
    (@skr04_chart_id, '3300', 'Verbindlichkeiten aus Lieferungen und Leistungen', 'Verbindlichkeiten', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 0, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Noch nicht ausgezahlte Löhne
    (@skr04_chart_id, '3720', 'Verbindlichkeiten aus Lohn und Gehalt', 'Verbindlichkeiten', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 0, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Verrechnung der Lohnbuchhaltung
    (@skr04_chart_id, '3790', 'Lohn- und Gehaltsverrechnung', 'Verbindlichkeiten', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 0, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Speisen, ermäßigte Umsätze
    (@skr04_chart_id, '3801', 'Umsatzsteuer 7 %', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 1, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Regelumsätze
    (@skr04_chart_id, '3806', 'Umsatzsteuer 19 %', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 1, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Zahllast laut Voranmeldung
    (@skr04_chart_id, '3820', 'Umsatzsteuer-Vorauszahlungen', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 1, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Abschlusskonto
    (@skr04_chart_id, '3840', 'Umsatzsteuer laufendes Jahr', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 1, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Nachzahlung oder Erstattung Vorjahr
    (@skr04_chart_id, '3841', 'Umsatzsteuer Vorjahr', 'Umsatzsteuer und Vorsteuer', NULL, 'BALANCE', 'LIABILITY', NULL, NULL, 1, 0, 1, 0, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Lieferung an Unternehmer in der EU
    (@skr04_chart_id, '4125', 'Steuerfreie innergemeinschaftliche Lieferungen', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 0, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Umsätze ohne Umsatzsteuer
    (@skr04_chart_id, '4185', 'Erlöse als Kleinunternehmer nach § 19 UStG', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Speisen, ermäßigte Umsätze
    (@skr04_chart_id, '4300', 'Erlöse 7 % USt', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Reverse Charge
    (@skr04_chart_id, '4337', 'Erlöse nach § 13b UStG (Steuerschuld beim Empfänger)', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Getränke, Regelumsätze
    (@skr04_chart_id, '4400', 'Erlöse 19 % USt', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Sammelkonto Entnahmen mit USt
    (@skr04_chart_id, '4600', 'Unentgeltliche Wertabgaben', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 0, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Waren für den Privatbedarf
    (@skr04_chart_id, '4620', 'Entnahme von Waren durch den Unternehmer 19 % USt', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Private Nutzung
    (@skr04_chart_id, '4640', 'Verwendung von Gegenständen außerhalb des Unternehmens 19 % USt', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Skonto an Kunden
    (@skr04_chart_id, '4736', 'Gewährte Skonti 19 % USt', 'Erlöse', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 1, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Lebensmittel vom Großmarkt
    (@skr04_chart_id, '5300', 'Wareneingang 7 % Vorsteuer', 'Wareneingang', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 1, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Getränke, Non-Food
    (@skr04_chart_id, '5400', 'Wareneingang 19 % Vorsteuer', 'Wareneingang', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 1, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Fracht, Verpackung beim Einkauf
    (@skr04_chart_id, '5800', 'Bezugsnebenkosten', 'Wareneingang', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Differenz Inventur zum Vorjahr
    (@skr04_chart_id, '5880', 'Bestandsveränderungen Roh-, Hilfs- und Betriebsstoffe, Waren', 'Vorräte', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Subunternehmer
    (@skr04_chart_id, '5900', 'Fremdleistungen', 'Wareneingang', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Gewerbliche Arbeitnehmer
    (@skr04_chart_id, '6010', 'Löhne', 'Personal', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Angestellte
    (@skr04_chart_id, '6020', 'Gehälter', 'Personal', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Minijobs, Aushilfen
    (@skr04_chart_id, '6030', 'Aushilfslöhne', 'Personal', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Pauschalsteuer Minijob
    (@skr04_chart_id, '6040', 'Pauschale Steuer für Aushilfen', 'Personal', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Arbeitgeberanteile Sozialversicherung
    (@skr04_chart_id, '6110', 'Gesetzliche soziale Aufwendungen', 'Personal', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Jährliche AfA
    (@skr04_chart_id, '6220', 'Abschreibungen auf Sachanlagen (ohne Kfz und Gebäude)', 'Abschreibungen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- AfA Firmenwagen
    (@skr04_chart_id, '6222', 'Abschreibungen auf Kfz', 'Abschreibungen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- GWG bis 800 Euro netto
    (@skr04_chart_id, '6260', 'Sofortabschreibung geringwertiger Wirtschaftsgüter', 'Abschreibungen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- GWG über Anlagekonto
    (@skr04_chart_id, '6262', 'Abschreibungen auf aktivierte geringwertige Wirtschaftsgüter', 'Abschreibungen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Laden, Büro, Lager
    (@skr04_chart_id, '6310', 'Miete (unbewegliche Wirtschaftsgüter)', 'Raumkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Energie der Betriebsräume
    (@skr04_chart_id, '6325', 'Gas, Strom, Wasser', 'Raumkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Reinigungsfirma, Reinigungsmittel
    (@skr04_chart_id, '6330', 'Reinigung', 'Raumkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Reparaturen am Laden
    (@skr04_chart_id, '6335', 'Instandhaltung betrieblicher Räume', 'Raumkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Betriebshaftpflicht, Inhalt
    (@skr04_chart_id, '6400', 'Versicherungen', 'Versicherungen, Beiträge, Abgaben', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- IHK, Verbände
    (@skr04_chart_id, '6420', 'Beiträge', 'Versicherungen, Beiträge, Abgaben', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Säumniszuschläge
    (@skr04_chart_id, '6436', 'Steuerlich abzugsfähige Verspätungszuschläge und Zwangsgelder', 'Versicherungen, Beiträge, Abgaben', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- IT-Wartung, Updates
    (@skr04_chart_id, '6495', 'Wartungskosten für Hard- und Software', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Haftpflicht, Kasko
    (@skr04_chart_id, '6520', 'Kfz-Versicherungen', 'Fahrzeugkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Kraftstoff, Wäsche, Parken
    (@skr04_chart_id, '6530', 'Laufende Kfz-Betriebskosten', 'Fahrzeugkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Werkstatt, Inspektion
    (@skr04_chart_id, '6540', 'Kfz-Reparaturen', 'Fahrzeugkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Anzeigen, Flyer, Online-Werbung
    (@skr04_chart_id, '6600', 'Werbekosten', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Bis 50 Euro je Empfänger und Jahr
    (@skr04_chart_id, '6610', 'Geschenke abzugsfähig', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Über 50 Euro je Empfänger und Jahr
    (@skr04_chart_id, '6620', 'Geschenke nicht abzugsfähig', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- 70 % der Geschäftsbewirtung
    (@skr04_chart_id, '6640', 'Bewirtungskosten', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- 30 % der Geschäftsbewirtung
    (@skr04_chart_id, '6644', 'Nicht abzugsfähige Bewirtungskosten', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Dienstreisen der Mitarbeiter
    (@skr04_chart_id, '6650', 'Reisekosten Arbeitnehmer', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Übernachtung, Nebenkosten
    (@skr04_chart_id, '6670', 'Reisekosten Unternehmer', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Bahn, Flug, Kilometerpauschale
    (@skr04_chart_id, '6673', 'Reisekosten Unternehmer, Fahrtkosten', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Pauschalen 14 und 28 Euro
    (@skr04_chart_id, '6674', 'Reisekosten Unternehmer, Verpflegungsmehraufwand', 'Werbung, Bewirtung, Reisen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Briefmarken, Versand
    (@skr04_chart_id, '6800', 'Porto', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Festnetz, Mobilfunk
    (@skr04_chart_id, '6805', 'Telefon', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Internetanschluss
    (@skr04_chart_id, '6810', 'Telefax und Internetkosten', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Papier, Toner
    (@skr04_chart_id, '6815', 'Bürobedarf', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Fachliteratur
    (@skr04_chart_id, '6820', 'Zeitschriften, Bücher', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Seminare, Kurse
    (@skr04_chart_id, '6821', 'Fortbildungskosten', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Anwalt, Steuerberatung
    (@skr04_chart_id, '6825', 'Rechts- und Beratungskosten', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Jahresabschluss
    (@skr04_chart_id, '6827', 'Abschluss- und Prüfungskosten', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Laufende Buchhaltung der Kanzlei
    (@skr04_chart_id, '6830', 'Buchführungskosten', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Leasing Kasse, Kaffeemaschine
    (@skr04_chart_id, '6835', 'Mieten für Einrichtungen (bewegliche Wirtschaftsgüter)', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Kleinmaterial
    (@skr04_chart_id, '6850', 'Sonstiger Betriebsbedarf', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Kontoführung, Kartengebühren
    (@skr04_chart_id, '6855', 'Nebenkosten des Geldverkehrs', 'Verwaltung', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Guthabenzinsen
    (@skr04_chart_id, '7100', 'Sonstige Zinsen und ähnliche Erträge', 'Zinsen', NULL, 'SUCCESS', 'REVENUE', NULL, NULL, 0, 0, 0, 0, 1, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Darlehenszinsen
    (@skr04_chart_id, '7300', 'Zinsen und ähnliche Aufwendungen', 'Zinsen', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Nicht als Betriebsausgabe abziehbar
    (@skr04_chart_id, '7610', 'Gewerbesteuer', 'Versicherungen, Beiträge, Abgaben', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- Steuer für Firmenfahrzeuge
    (@skr04_chart_id, '7685', 'Kfz-Steuer', 'Fahrzeugkosten', NULL, 'SUCCESS', 'EXPENSE', NULL, NULL, 0, 0, 0, 1, 0, NULL, TRUE, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    account_class = VALUES(account_class),
    account_type = VALUES(account_type),
    account_character = VALUES(account_character),
    is_vat_relevant = VALUES(is_vat_relevant),
    is_asset_account = VALUES(is_asset_account),
    is_liability_account = VALUES(is_liability_account),
    is_expense_account = VALUES(is_expense_account),
    is_revenue_account = VALUES(is_revenue_account),
    is_active = TRUE,
    updated_at = CURRENT_TIMESTAMP;

COMMIT;
