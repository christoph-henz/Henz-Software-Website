# Steuerexporte und ELSTER

## Umfang und Abgrenzung

Der Bereich `Finanzverwaltung → Steuererklärungen` bereitet EÜR, UStVA,
Umsatzsteuer-Jahreserklärung und Gewerbesteuererklärung aus ausschließlich
gebuchten Zahlungsströmen auf. Unbezahlte Rechnungen werden nicht als Einnahme
oder Ausgabe übernommen. Erstellte Dateien werden nicht an ELSTER übertragen.

Die erzeugten XML-Dateien sind **interner strukturierter Datenaustausch** und
tragen `elsterCompatible="false"`, bis ein öffentlich oder über den offiziellen
Entwicklerzugang verifiziertes Schema für das konkrete Steuerjahr installiert
und in `accounting_tax_form_versions` freigeschaltet wurde. Die PDF-Dateien sind
Vorbereitungsunterlagen, keine amtlich befüllten Vordrucke.

Technisch, formal und fachlich erfolgreich validierte Daten sind weder eine
Bestätigung steuerlicher Vollständigkeit noch eine abgegebene Steuererklärung.

## Offizielle 2026-Quellen

- Anlage EÜR 2026:
  <https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-09-01-anlage-EUER-2026.html>
- USt-Voranmeldung 2026:
  <https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/2025-12-29-vordruckmuster-USt-voranmeldung-2026.html>
- Umsatzsteuererklärung 2026:
  <https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/2025-12-29-muster-USt-erklaerung-2026.html>
- ELSTER-Gewerbesteuer:
  <https://www.elster.de/eportal/formulare-leistungen/alleformulare/gewst>
- ELSTER-Entwicklerbereich und ERiC:
  <https://www.elster.de/elsterweb/infoseite/entwickler>

Die BMF-PDFs für EÜR, UStVA und USt 2026 liegen als Referenzvordrucke unter
`app/Accounting/Exports/Elster/Forms/2026/`. Sie besitzen keine
AcroForm-Felder und werden deshalb nicht mit erfundenen Koordinaten oder
Kennzahlen befüllt. Für eine amtliche Ausgabe muss ERiC nach erfolgreicher
Übertragung eine PDF erzeugen oder ein verifizierter, steuerjahresabhängiger
Koordinaten-Overlay-Prozess installiert werden.

SHA-256 der hinterlegten offiziellen Referenzdateien:

- `anlage-euer-2026.pdf`: `03D3033ACC5C5A126729E58743128596AE39193759C55B207872DA9432B83A8F`
- `ust-erklaerung-2026.pdf`: `6B1225EFBFDE4D23CE1DD86FE899A33CAF443443D96057DCEE379414A36EAB25`
- `ust-voranmeldung-2026.pdf`: `82E7D63A0FAEC542BB184ACB438EAF4CE90A2D7DB067BB47F92AE13B4B17613D`

## Verfügbarkeitsmatrix

| Steuerart | Aktuelle XML-Funktion | Amtlicher XML-Status | Aktuelle PDF-Funktion |
| --- | --- | --- | --- |
| EÜR | Interne strukturierte XML-Datei | Öffentliches externes Schema nicht installiert/verifiziert | Arbeitsunterlage |
| UStVA | Interne strukturierte XML-Datei | ELSTER bestätigt einen externen Uploadweg; konkrete 2026-Schemaversion benötigt Entwicklerzugang | Arbeitsunterlage |
| USt | Interne strukturierte XML-Datei | Externer Dateiimport nicht öffentlich bestätigt | Arbeitsunterlage |
| GewSt | Interne strukturierte XML-Datei | Externer Import und 2026-Schema nicht öffentlich verifiziert | Arbeitsunterlage |

UStVA ist bei `SMALL_BUSINESS` / § 19 UStG deaktiviert. Die
Umsatzsteuer-Jahreserklärung bleibt separat verfügbar, da deren Verpflichtung
vom konkreten steuerlichen Sachverhalt abhängt.

ERiC ist eine C-Bibliothek des ELSTER-Entwicklerverfahrens. Es erfordert
Herstellerregistrierung, Entwicklerzugang und Hersteller-ID. Nach erfolgreicher
Antwort des Annahmeservers kann ERiC eine PDF erzeugen. ERiC ist in dieser
Implementierung nicht installiert und eine Übertragung findet nicht statt.

## Architektur

Neue Hauptklassen:

- `ElsterExportService`
- `TaxDataProvider`
- `TaxDataMapper`
- `TaxPositionMapper`
- `TaxExportRepository`
- Exporter für `EUER`, `USTVA`, `UST`, `GEWST`
- `ExportResult`, `ValidationResult`
- `TaxExportAdminController`

Gemeinsame Zuordnungen liegen zentral in `TaxPositionMapper.php`. Die interne
EÜR-Kategorie bestimmt die steuerliche Bedeutung; Kontonummern allein werden
nicht auf amtliche Kennzahlen geschlossen.

## Datenbasis und Validierung

- Nur Buchungen mit Status `POSTED`, vorhandenem Zahlungsdatum und einem Datum
  im Exportzeitraum.
- EÜR-Positionen werden aus den Buchungspositionen und EÜR-Kategorien
  aggregiert.
- Privatentnahmen und Privateinlagen werden angezeigt, verändern den EÜR-Gewinn
  jedoch nicht.
- Nicht abzugsfähige Betriebsausgaben werden separat ausgewiesen und nicht vom
  steuerlichen Gewinn abgezogen.
- Steuersätze werden nur aus einem eindeutigen 7-%- oder 19-%-Verhältnis
  abgeleitet; mehrdeutige Werte werden als Warnung ausgegeben.
- Zahlungsstornos werden bei der USt mit negativem Vorzeichen berücksichtigt.
- USt-Jahreswerte werden aus der Originaldatenbasis neu aggregiert, nicht aus
  UStVA-Exporten.
- Gewerbesteuer-Hinzurechnungen, Kürzungen und Verlustvorträge werden nicht
  angenommen. Fehlende Profilwerte erzeugen Warnungen.
- Kapitalgesellschaften oder andere Bilanzierer werden für die EÜR blockiert.

## Datenbank

`migration_0021_add_tax_exports.sql` legt an:

- `accounting_tax_profiles`
- `accounting_tax_form_versions`
- `accounting_tax_exports`
- `accounting_tax_export_validations`

Exportdateien liegen unter `storage/accounting/tax-exports` und werden nur über
den geschützten Download-Endpunkt bereitgestellt.

## Installation für amtliche Dateiformate

1. Registrierung im offiziellen ELSTER-Entwicklerverfahren.
2. Herunterladen des passenden, steuerjahresspezifischen ERiC-Pakets,
   Schemas und der Schnittstellenbeschreibung aus dem Entwicklerbereich.
3. Dateien außerhalb des Webroots installieren.
4. Steuerjahr, Schema-/Formularversion und Pfade in
   `accounting_tax_form_versions` verifizieren.
5. XSD-/ERiC-Validierung und Zeichensatz-/Plausibilitätsregeln gegen eine
   amtliche Testinstanz prüfen.
6. `supports_official_xml` beziehungsweise `supports_official_pdf` erst danach
   aktivieren.
7. Hersteller-ID und Übermittlungszertifikate dürfen nicht in diese
   Anwendung oder Export-Logs geschrieben werden.

## API und Berechtigungen

Unter `/v1/admin/accounting/tax-exports`:

- `GET /available-types`
- `GET /years`
- `GET|POST /profile`
- `GET /`
- `POST /{type}/validate`
- `POST /{type}/export`
- `GET /{id}`
- `GET /{id}/download`

Der Exportdialog verwendet gespeicherte Buchungsperioden. Für EÜR, USt und
GewSt wird die gesamte Geschäftsperiode übernommen. Für UStVA werden innerhalb
der Periode abhängig vom gespeicherten UStVA-Zyklus Monats-, Quartals- oder
Jahresauswahlen angeboten. Manuelle Datumsangaben sind nicht erforderlich.

Alle Lesezugriffe verlangen `finance.view`; Stammdaten und Exporte verlangen
`finance.manage`. Exporte verändern keine Buchungen oder Rechnungen.

## Tests

`TaxExportModuleTest.php` prüft EÜR-/USt-Aggregation, 7-/19-%-Zuordnung,
Stornosteuer, XML-Wohlgeformtheit, klare interne XML-Kennzeichnung,
PDF-Erzeugung, §-19-Sperre und das Vorhandensein der offiziellen 2026-Vordrucke.
