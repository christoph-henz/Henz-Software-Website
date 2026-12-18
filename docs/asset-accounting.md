# Anlagenverzeichnis und AfA

## Umfang

Das Anlagenmodul ist in `Finanzverwaltung → Buchhaltung → Anlagen` integriert.
Es unterstützt konfigurierbare Kategorien, lineare AfA, GWG-Sofortabschreibung,
Sammelposten, die optional dokumentierte Einjahresregel für bestimmte
Computerhardware/Software, Anlagenabgänge, AfA-Läufe, EÜR-Buchungen und
PDF-/CSV-/XLSX-Exporte.

## Offizielle steuerliche Grundlagen

Die 2026-Regelkonfiguration verwendet:

- GWG bis 800 EUR: <https://www.gesetze-im-internet.de/estg/__6.html>
- § 6 Abs. 2a EStG, Sammelposten 250,01–1.000 EUR:
  <https://www.gesetze-im-internet.de/estg/__6.html>
- Lineare AfA: <https://www.gesetze-im-internet.de/estg/__7.html>
- Gesonderte Aufzeichnung über 250 EUR: <https://www.gesetze-im-internet.de/estg/__9b.html>
- BMF zur Nutzungsdauer von Computerhardware und Software:
  <https://usth.bundesfinanzministerium.de/esth/2022/C-Anhaenge/Anhang-01/V/anhang-1-V.html>
- AfA-Tabellen:
  <https://www.bundesfinanzministerium.de/Web/DE/Themen/Steuern/Steuerverwaltungu-Steuerrecht/Betriebspruefung/AfA_Tabellen/afa_tabellen.html>

Regeln werden mit Steuerjahr, Versionskennung und Quelle gespeichert. Beim
Erstellen einer Anlage wird die aktive Regel-ID fest an die Anlage gebunden.
Spätere Regeländerungen verändern bestehende Anlagen nicht.

## AfA-Berechnung

Die aktivierungsfähige Grundlage ist:

`Netto + Anschaffungsnebenkosten + nicht abziehbare Vorsteuer - Rabatte`

Abziehbare Vorsteuer ist nicht Teil der Abschreibungsgrundlage. Geldwerte werden
intern in Cent berechnet.

Lineare AfA wird monatlich im Anschaffungsjahr proratisiert. Der verbleibende
Centrest wird im letzten Abschreibungsjahr ausgeglichen. Im letzten
Abschreibungsjahr kann der Buchwert nicht unter null fallen.

GWG wird nur empfohlen, wenn das Wirtschaftsgut beweglich, abnutzbar,
selbständig nutzbar und als Anlagevermögen behandelt wird und die Basis
800 EUR nicht überschreitet. Die Wahl des Sammelpostens für 250,01–1.000 EUR
übersteuert die GWG-Empfehlung nur nach ausdrücklicher Bestätigung.

Sammelposten werden mit 20 % im Bildungsjahr und in den vier Folgejahren
aufgelöst. Ein Abgang vor Ende des Fünfjahreszeitraums beendet die Pool-AfA
nicht.

Die Einjahresregel für Computerhardware und Software ist kein allgemeiner
GWG-Abzug. Sie muss je Anlage ausdrücklich bestätigt und die begünstigte
Komponente sowie die BMF-Voraussetzungen müssen dokumentiert werden.

## EÜR-Integration

Ein AfA-Lauf erzeugt je Anlage eine eindeutige Quelle
`asset:{asset_id}:{year}:{method}`. Wiederholte Verarbeitung wird durch die
Quelle erkannt. Jede gebuchte AfA verwendet Konto und EÜR-Kategorie der
Anlagenkategorie und läuft über den bestehenden `AccountingService`.

Bei expliziter Aktivierung vorhandener Eingangsrechnungen oder Buchungen werden
bereits gebuchte Betriebsausgabezahlungen durch eine
eindeutige Gegenbuchung umklassifiziert. Zahlung und Rechnungsstatus bleiben
erhalten; zukünftige Zahlungen der aktivierten Rechnung werden nicht mehr als
Betriebsausgabe gebucht. Der historische Vorgang wird dabei nicht stillschweigend
überschrieben.

## AfA-Lauf

1. Perioden und Anlagen werden für Kontenrahmen und Steuerjahr ermittelt.
2. GWG, Sonderregel, lineare AfA oder Pool-Anteil wird berechnet.
3. Fehlende Konto-/EÜR-Zuordnungen blockieren den Abschluss.
4. Eine Vorschau wird gespeichert.
5. Der Abschluss erzeugt EÜR-Buchungen und Abschreibungsvorgänge in einer
   Transaktion.
6. Ein abgeschlossener Lauf kann nicht erneut gebucht werden.

## Abgänge

Unterstützt werden Verkauf, Verschrottung, Verlust, private Entnahme und
sonstiger Abgang. Die Vorschau enthält Restbuchwert, AfA bis Abgang und
Gewinn/Verlust. Poolabgänge beeinträchtigen den laufenden fünfjährigen
Sammelposten nicht.

Umsatzsteuerliche Folgen eines Verkaufs sind sichtbar als Prüfpunkt, werden
aber nicht automatisch als vollständige Umsatzsteuerbehandlung behauptet.
Anlagenabgänge löschen keine historischen Daten.

## Datenbank

`migration_0022_add_accounting_assets.sql` erstellt:

- `accounting_asset_categories`
- `accounting_depreciation_rules`
- `accounting_assets`
- `accounting_asset_acquisitions`
- `accounting_asset_pools`
- `accounting_asset_pool_entries`
- `accounting_depreciation_runs`
- `accounting_asset_depreciations`
- `accounting_asset_disposals`
- `accounting_asset_audit_log`

`migration_0023_map_asset_categories.sql` ordnet die Standardkategorien
idempotent den vorhandenen SKR04-AfA-Konten 6220/6222 und der EÜR-Kategorie
`DEPRECIATION` zu. GWG verwendet beim AfA-Lauf Konto 6260, Sammelposten 6262.

## API

Unter `/v1/admin/accounting/assets`:

- `GET /`
- `GET /categories`
- `POST /categories`
- `GET /rules`
- `POST /proposal`
- `POST /`
- `GET /{id}`
- `GET /pools`
- `GET /runs/preview`
- `POST /runs/post`
- `POST /{id}/disposal-preview`
- `POST /{id}/dispose`
- `GET /export`

Alle Lesezugriffe verwenden `finance.view`; Erstellung, Kategorien, Abgang und
AfA-Läufe verwenden `finance.manage`.

## Exporte

- Anlagenverzeichnis: PDF, CSV, XLSX
- AfA-Spiegel: PDF, CSV, XLSX
- GWG-Verzeichnis: PDF, CSV, XLSX
- Sammelpostenübersicht: PDF, CSV, XLSX

XLSX wird ohne zusätzliche Bibliothek als Open-XML-Arbeitsmappe erzeugt.

## Noch manuell zu prüfende Fälle

- Konkrete amtliche AfA-Tabellenposition und Sondernutzungsdauer jeder Anlage
- Branchen-AfA-Tabellen und sachliche Abweichungen
- Degressive AfA und weitere temporäre Regelungen
- Außerplanmäßige Abschreibung
- Betriebsgebäude und unbewegliches Vermögen
- Herstellungskosten, Teilwertabschreibungen und komplexe Zuschüsse
- Umsatzsteuerkorrekturen bei Veräußerung oder Entnahme
- Vollständige handelsrechtliche AfA parallel zur steuerlichen AfA

Diese Fälle werden nicht automatisch angenommen. Das System kann sie als
`REVIEW` markieren und zur dokumentierten manuellen Prüfung ausgeben.
