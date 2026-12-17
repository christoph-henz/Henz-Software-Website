# Buchhaltungsmodul

Die Steuerexport-Architektur, offiziellen 2026-Quellen und bewusst nicht als
amtlich behaupteten Ausgabewege sind in [elster-tax-exports.md](./elster-tax-exports.md)
dokumentiert.

Anlagenverzeichnis, AfA, GWG und Sammelposten sind in
[asset-accounting.md](./asset-accounting.md) dokumentiert.

## Umfang

Das Modul bildet aktuell EÜR-Buchungen nach tatsächlichem Zahlungszufluss bzw.
Zahlungsabfluss ab. Das Erstellen oder Synchronisieren einer Rechnung erzeugt
keine Einnahme oder Ausgabe; erst ein verknüpfter, tatsächlich erfasster
Zahlungsvorgang erzeugt eine gebuchte Zahlung.

Je Kontenrahmen kann zwischen Regelbesteuerung und Kleinunternehmerregelung
nach § 19 UStG gewählt werden. Bei der Kleinunternehmerregelung sind
Umsatzsteuerbeträge unzulässig, werden in der Erfassungsoberfläche ausgeblendet
und die Bruttobeträge vollständig als zahlungswirksame EÜR-Einnahme oder
EÜR-Ausgabe behandelt. Bestehende steuerliche Buchungen werden durch eine
spätere Statusänderung weder gelöscht noch verändert.

Das Datenmodell verwendet Soll-/Haben-Positionen, Bestands-/Erfolgskonten,
Buchungsperioden und eine periodengerechte Datentrennung. Bilanz, GuV,
Anlagenbuchhaltung und Abschlussbuchungen sind bewusst noch nicht erzeugt.

## Klassen

- `AccountingAccessContext`: kontrolliert Benutzer- und interne Ausführung.
- `Account`, `ChartOfAccounts`, `AccountingPeriod`: Konten- und Periodenmodell.
- `TaxKey`, `TaxRate`: Steuerschlüssel und zeitabhängige Steuersätze.
- `EurCategory`: konfigurierbare steuerliche EÜR-Zuordnung.
- `Booking`, `BookingEntry`: Buchung und Soll-/Haben-Positionen.
- `Money`: dezimalgenaue, ganzzahlbasierte Geldrepräsentation.
- `Payment`, `PaymentAllocation`, `InvoiceLink`: Zahlung und Rechnungsteilzuordnung.
- `Voucher`, `BookingTemplate`: Beleg und Buchungsvorlage.
- Enums `BookingType`, `BookingStatus`, `DebitCredit`.

Die Repositories kapseln den SQL-Zugriff:

- `AccountingRepository`
- `AccountingCatalogRepository`
- `BookingRepository`
- `PaymentRepository`
- `InvoiceLinkRepository`
- `AccountingAuditRepository`

Services enthalten die Geschäftslogik:

- `AccountingService`: Validierung, Kontenimport, Buchung, Verbuchung,
  Stornierung.
- `PaymentService`: idempotente Zahlungen, Teilzahlungen, Netto-/Steuer-
  Aufteilung und EÜR-Buchungen.
- `InvoiceAccountingService`: idempotente Ausgangsrechnungssynchronisation,
  Eingangsrechnungsimport und Schutz abgeschlossener Buchungen.

`AccountingAdminController` stellt die HTTP-Endpunkte bereit und übersetzt
Admin-Sessions in kontrollierte Buchhaltungszugriffskontexte.
`FinanceAccountingPageController` rendert die Operationpanel-Oberfläche.

## Benutzeroberfläche

Die Buchhaltung ist vollständig in die bestehende Operations-Shell integriert.
Sie verwendet die bestehende Sidebar, die globalen Admin-Modals, Toasts und
Design-Tokens sowie das vorhandene Tailwind-/CSS-Setup ohne neue Bibliotheken.

Neue UI-Dateien:

- `app/Controllers/Operations/FinanceAccountingPageController.php`
- `public/ui/_config/operations/admin-accounting.php`
- `public/ui/_templates/operations/admin-accounting-page.php`
- `public/ui/_assets/js/admin-accounting.js`
- `public/ui/_assets/css/admin-accounting.css`
- `tests/AccountingUiSchemaTest.php`

Geändert wurden die bestehende Admin-Navigation, `routes/admin.php`,
`routes/api.php` und `AccountingAdminController` für Seitenrouting sowie die
benötigten Perioden-, Entwurfs- und Belegaktionen.

Operationpanel-Routen:

- `/finance/accounting`
- `/finance/accounting/bookings`
- `/finance/accounting/bookings/create`
- `/finance/accounting/bookings/{id}`
- `/finance/accounting/income`
- `/finance/accounting/expenses`
- `/finance/accounting/invoices`
- `/finance/accounting/accounts`
- `/finance/accounting/periods`
- `/finance/accounting/vouchers`
- `/finance/accounting/euer`
- `/finance/accounting/settings`

Die Oberfläche lädt Buchungen, Zahlungen, Rechnungen, Konten, Kategorien,
Perioden und Belege über `/v1/admin/accounting`. Tabellenfilterung und
Pagination erfolgen clientseitig auf den bereits geladenen Daten. Diagramme
werden mit den vorhandenen Design-Tokens und CSS-Balken dargestellt, ohne eine
zusätzliche Chart-Bibliothek einzuführen. Beträge und Datumswerte werden im
deutschen Format ausgegeben.

Die UI stellt Entwurfsbearbeitung, Verbuchung, Stornierung, Teilzahlungen,
Eingangsrechnungserfassung, Kontoklassifizierung, SKR04-CSV-Import,
Periodenabschluss, Beleg-Upload/-Download und EÜR-Kategorien bereit. Belege
werden mit PDF/JPEG/PNG-Prüfung und einer Größenbegrenzung unter
`storage/accounting/vouchers` gespeichert; Downloadpfade werden serverseitig
geprüft.

Erstellte Ausgangsrechnungen erzeugen nach erfolgreicher PDF-Erstellung
automatisch einen verknüpften Buchungsbeleg. Eine erneute Synchronisation
aktualisiert diesen Beleg idempotent anhand von `source_type=outgoing_invoice`
und der Rechnungs-ID. In der Belegübersicht können PDFs und Bilder direkt im
bestehenden Admin-Modal angezeigt und zusätzlich heruntergeladen werden.

Bestehende Ausgangsrechnungen können unter „Rechnungen“ gesammelt über
**Bestehende Rechnungen importieren** nachgezogen werden. Der Import erzeugt
fehlende PDFs, synchronisiert Rechnungsdaten und Belegverknüpfung und meldet
Fehler je Rechnung, ohne den Import der übrigen Rechnungen abzubrechen.

Beim Auswählen eines Rechnungsbelegs im Buchungsformular werden Buchungstyp,
Beleg- und Buchungsdatum, Beschreibung, Netto, Steuer, Brutto sowie vorhandene
Konto-, EÜR- und Rechnungsverknüpfungen übernommen. Das Zahlungsdatum bleibt
absichtlich leer und muss mit dem tatsächlichen Zahlungsfluss ergänzt werden.
Der Server prüft bei einer Rechnungsverknüpfung Währung, Datum und Beträge.
Sind für die ausgewählte Rechnung bereits Zahlungen vorhanden, wird die neueste
Zahlung mit Zahlungsdatum, zugeordnetem Betrag und proportionalem Netto-/Steuer-
Anteil eingelesen. Mehrere Teilzahlungen werden einzeln mit Links zu ihren
vorhandenen Zahlungsbuchungen angezeigt. Da diese Zahlungen bereits eine
EÜR-Buchung erzeugt haben, deaktiviert die Oberfläche die manuelle Speicherung
und der Server verhindert zusätzlich eine Doppelverbuchung.

Backendseitig weiterhin bewusst nicht vorhanden ist ein persistent unzugeordneter
Zahlungseingang sowie ein serverseitiger Export-Endpunkt. Die UI simuliert dafür
keine Daten und bietet nur tatsächlich verfügbare Export-/Zuordnungsaktionen an.

## API

Alle Endpunkte liegen unter `/v1/admin/accounting` und verwenden die bestehende
Admin-Session:

| Methode | Endpunkt | Funktion |
| --- | --- | --- |
| GET/POST | `/charts` | Kontenrahmen |
| PATCH | `/charts/{id}` | Kontenrahmen und Umsatzsteuerstatus |
| POST | `/charts/{id}/accounts/import` | JSON- oder CSV-Kontenimport |
| GET/POST | `/accounts` | Konten |
| PATCH | `/accounts/{id}` | Konto ändern |
| GET/POST | `/eur-categories` | EÜR-Kategorien |
| GET/POST | `/tax-keys` | Steuerschlüssel |
| GET/POST | `/tax-rates` | Steuerzeiträume |
| GET/POST | `/periods` | Buchungsperioden |
| GET/POST | `/vouchers` | Belege |
| GET/POST | `/templates` | Buchungsvorlagen |
| GET/POST | `/bookings` | Buchungen |
| GET | `/bookings/{id}` | Buchungsdetail |
| POST | `/bookings/{id}/post` | Entwurf endgültig verbuchen |
| POST | `/bookings/{id}/reverse` | Stornobuchung erzeugen |
| GET | `/reports/eur` | EÜR-Auswertung |
| GET/POST | `/payments` | Zahlungen und Teilzahlungen |
| POST | `/payments/{id}/reverse` | Zahlung samt Rechnungsstatus stornieren |
| GET | `/invoices` | Verknüpfte Rechnungen |
| PATCH | `/invoices/{id}` | Konto- und EÜR-Zuordnung |
| POST | `/invoices/outgoing/{id}/sync` | Ausgangsrechnung synchronisieren |
| POST | `/invoices/incoming` | Eingangsrechnung importieren |
| GET | `/audit/{entity_type}/{id}` | Auditprotokoll |

## Datenbank

Migration `migration_0017_add_accounting.sql` legt an:

- `accounting_chart_of_accounts`
- `accounting_eur_categories`
- `accounting_tax_keys`
- `accounting_tax_rates`
- `accounting_accounts`
- `accounting_periods`
- `accounting_vouchers`
- `accounting_booking_templates`
- `accounting_invoice_links`
- `accounting_booking_sequences`
- `accounting_bookings`
- `accounting_booking_entries`
- `accounting_payments`
- `accounting_payment_allocations`
- `accounting_audit_log`

Rechnungen werden über Typ, stabile Quellreferenz und optionale Quell-ID
referenziert. Ihre Inhalte werden nicht als zweite Geschäftsdatentabelle
kopiert; ein JSON-Snapshot dient ausschließlich der Nachvollziehbarkeit.
Zahlungen und Buchungen verwenden eindeutige Quellreferenzen. Alle
Geldbeträge verwenden `DECIMAL(15,2)`, nicht `FLOAT` oder `DOUBLE`.

## Rechnungsintegration

Bestehende Ausgangsrechnungen werden nach ihrer Erstellung zentral über
`InvoiceAccountingService` synchronisiert. Die Synchronisation ist idempotent.
Änderungen an Rechnungen mit bereits verbuchten Zahlungen werden abgewiesen und
als Synchronisationsfehler markiert.

Eingangsrechnungen werden mit einer stabilen externen Quellreferenz importiert.
Vor dem ersten Zahlungseingang bzw. -ausgang müssen Haupt- und bei
steuerpflichtigen Rechnungen Steuerkonto sowie EÜR-Kategorien zugeordnet sein.
Jede Zahlung kann über mehrere Rechnungen verteilt werden; mehrere
Teilzahlungen derselben Rechnung sind zulässig.

Die Zahlungserfassung berechnet Netto und Steuer proportional als exakte
`DECIMAL`-/BCMath-Beträge. Für beide Anteile werden getrennte EÜR-Positionen
erzeugt. Wiederholte Verarbeitung derselben `source_reference` liefert die
vorhandene Zahlung zurück.

## Berechtigungen

`finance.view` erlaubt alle Lesezugriffe. `finance.manage` erlaubt Erstellen,
Importieren, Verbuchen, Stornieren und Klassifizieren. Die bestehende
`Authorization`-Logik behandelt `finance.manage` zugleich als Lesezugriff.

Repositories prüfen Lese- bzw. Schreibkontexte selbst. Automatische interne
Abläufe verwenden ausschließlich den ausdrücklich benannten internen
Ausführungskontext, nicht eine öffentliche Berechtigungsumgehung.

## Spätere Erweiterung

Bereits vorgesehen, aber nicht umgesetzt, sind Bilanzierung, GuV,
vollständige Doppelbuchungen mit Ausgleichskonten, Eröffnungsbilanzen,
Abschlussbuchungen, Periodenabgrenzungen, Anlagen und Abschreibungsmodul.
Regelmäßig wiederkehrende Zahlungen können über stabile Quellreferenzen und
konfigurierbare Vorlagen ergänzt werden.

## Manuelle Schritte

1. Migration `migration_0017_add_accounting.sql` ausführen.
2. Den verifizierten SKR04-Kontenstamm über den Import-Endpunkt einspielen.
   Es werden absichtlich keine erfundenen Konten ausgeliefert.
3. `migration_0020_seed_default_eur_categories.sql` ausführen, damit die
   steuerlichen Basiskategorien für Betriebseinnahmen, Betriebsausgaben,
   Vorsteuer/Umsatzsteuer, Abschreibungen, Privatvorgänge und Korrekturen
   verfügbar sind. Die Zuordnung ist anschließend weiterhin über die
   Konfiguration änderbar.
4. Mindestens einen Kontenrahmen und eine offene Buchungsperiode anlegen.
   Der Zeitraum darf von einem Kalenderjahr abweichen, beispielsweise
   `01.08.2026` bis `31.12.2026`. Dashboard, EÜR und Buchungsfilter verwenden
   standardmäßig den gespeicherten Periodenzeitraum. Überlappende Perioden
   desselben Kontenrahmens werden serverseitig abgewiesen.
   Für Kleinunternehmer ist `Kleinunternehmerregelung nach § 19 UStG`
   unter Buchhaltung → Einstellungen zu wählen.
5. EÜR-Kategorien mit `report_side` (`DEBIT` oder `CREDIT`) konfigurieren.
6. Verknüpfte Rechnungen vor Zahlungen mit Haupt- und ggf. Steuerkonto sowie
   EÜR-Kategorien klassifizieren.
7. Rollen die neuen Berechtigungen `finance.view` und `finance.manage`
   zuordnen.

## Tests

`tests/AccountingDomainTest.php` prüft Geldarithmetik, Buchungsinvarianten und
Berechtigungskontexte. `tests/AccountingPaymentIntegrationTest.php` prüft mit
SQLite Teilzahlungen, Netto-/Steuertrennung, Rechnungsstatus, Periodenbuchung
und Idempotenz einschließlich Zahlungsstorno. Beide Tests sowie
`RolePermissionControllerTest.php`, PHP-Lint und der API-Bootstrap waren beim
Abschlussdurchlauf erfolgreich. `tests/AccountingUiSchemaTest.php` prüft alle
Operationpanel-Routen, API-Konfiguration, Renderer, Modal-/Toast-Integration
und responsive CSS-Regeln.

Die projekweite PHPunit-Suite ist unabhängig davon derzeit nicht vollständig
grün: `ReferencedProjectJsonTest.php` schlägt mit dem bestehenden
Split-Panel-Layout-Fehler fehl; im PHPUnit-Gesamtlauf folgt daraus außerdem ein
vorhandenes Logger-/Container-Bootstrap-Problem. Diese Fehler liegen außerhalb
der Buchhaltungsänderungen.
