# Skywalker Trading RS — technische Projektdokumentation

## Zweck

Skywalker Trading RS ist eine mobile Relative-Strength-Web-App für die Nutzung auf dem iPhone. Sie dient dazu, Sektoren und Industriegruppen relativ zum Benchmark zu vergleichen, Rankings und Momentum-Veränderungen sichtbar zu machen und daraus einen schnellen Leadership-/Rotation-Überblick abzuleiten.

## Source-of-Truth-Regel

- Dieses Dokument ist die zentrale technische Projektdokumentation.
- Das zugehörige Notion-Dokument ist die Product Source of Truth für neue Ideen, Bugs, offene Anforderungen, Produktentscheidungen und aktuellen Produktstatus.
- Der aktuelle Code entscheidet, was tatsächlich implementiert ist. Notion-Anforderungen müssen immer gegen den aktuellen Code geprüft werden.
- Historische Changelogs nur bei tatsächlichem Bedarf lesen.
- Notion ist **keine Langzeithistorie**; Git/GitHub übernimmt diese Rolle.

## Architektur

Die Anwendung ist als einzelne mobile Web-App in `index.html` umgesetzt und wird über GitHub Pages ausgeliefert. UI, Styling und JavaScript liegen direkt in derselben Datei.

Die App ist stark auf iPhone-/PWA-Nutzung ausgelegt. Caching- und iOS-Verhalten deshalb bei Änderungen berücksichtigen.

## Daten und Berechnung

Die App arbeitet mit Markt- und Kursdaten, die lokal verarbeitet und gecacht werden. Der vorhandene Code ist maßgeblich für konkrete Cache-Struktur, Datenquellen und Berechnungsfenster.

### RS-Grundprinzip

Die im Projekt validierte Relative-Strength-Berechnung basiert auf dem Verhältnis eines Instruments zum Benchmark RSP über ein 21-Handelstage-Fenster und einer Perzentil-/Ranking-Logik. Historische Notion-Referenzen dokumentierten, dass diese Berechnung mehrfach gegen externe Referenzdaten geprüft wurde.

Für Änderungen an der Formel gilt:

- Bestehende validierte RS-Logik nicht ohne explizite Anforderung verändern.
- Bezugstag/Handelstagslogik besonders sorgfältig prüfen.
- Relative Performance nicht mit absoluter Kursperformance verwechseln.
- Bei Gleichständen bestehende Zweitkriterien aus dem aktuellen Code respektieren.

### Kennzahlen

Die App zeigt unter anderem relative Tagesbewegung, Monats-RS, 52-Wochen-Abstände und weitere Momentum-/Thrust-Kennzahlen. Die exakten Definitionen sind vor Änderungen im aktuellen Code zu prüfen.

Die sogenannte RS-Thrust-Formel ist nicht vollständig aus externen Referenzdaten rekonstruierbar gewesen. Keine vermeintlich exakte neue Formel erfinden, solange keine neue belastbare Spezifikation vorliegt.

## Produktbereiche

Wichtige Funktionsbereiche umfassen typischerweise:

- Rankings nach Sektoren und Industriegruppen
- Leader-Check
- Momentum-/Schwäche-Karten
- Auf- und Absteiger über unterschiedliche Zeitfenster
- historische Ranking-Vergleiche
- Sortierung und Tie-Breaker
- Bezugstag-/Datenstatusanzeige
- Chart-/TradingView-Links
- lokaler Daten-Cache

Konkrete Funktionsnamen und Datenstrukturen aus dem aktuellen Code lesen.

## iOS- und Web-App-Grenzen

- iOS kann JavaScript beim Sperren oder Hintergrundwechsel einfrieren.
- Ein vollständiger Ladelauf bei gesperrtem Bildschirm kann daher nicht zuverlässig garantiert werden.
- Wake Lock und Fortsetzen beim Zurückkehren können helfen, ersetzen aber keine echte Hintergrundausführung.
- TradingView lässt sich aus einer Web-App nicht zuverlässig so ansteuern, dass ein bestimmtes Symbol direkt in der nativen App geöffnet wird; bestehende Browser-/Link-Lösung respektieren, sofern keine neue Plattformmöglichkeit nachgewiesen ist.

## UI-Regeln

Die App ist für schmale mobile Displays gebaut. Bei Änderungen:

- Texte und Kennzahlen auf kleinen iPhone-Breiten prüfen.
- Überlappungen, abgeschnittene Namen und zu enge Mehrspaltenlayouts vermeiden.
- Bestehende visuelle Semantik für positive, negative und neutrale Zustände respektieren.
- Mobile Lesbarkeit wichtiger gewichten als maximale Informationsdichte.

## Daten-/API-Sicherheit

- Keine API-Keys, Tokens oder Secrets ins Repository committen.
- Keine Secrets in Notion-Arbeitsdokumente schreiben.
- Zugangsdaten werden lokal vom Nutzer verwaltet.
- Wenn ein Key versehentlich dokumentiert wurde, als kompromittiert behandeln und Rotation empfehlen.

## Tests und Validierung

Für Änderungen an RS- oder Ranking-Logik möglichst mit bekannten Referenzfällen testen.

Besonders prüfen:

- Ranking-Reihenfolge
- Bezugstag
- Gleichstände
- Sortierung
- historische Rangvergleiche
- mobile Darstellung
- Cache-/Reload-Verhalten

Keine feste Testanzahl in Agent-Instruktionen dokumentieren.

## Deployment

Deployment erfolgt über GitHub Pages. Vor Releases aktuelle Cache-/Versionsmechanismen im Code prüfen. Keine Versionsnummer aus dieser Datei übernehmen.

## Notion Retention / Housekeeping

- `CURRENT STATE` aktualisieren/ersetzen statt neue Statuschroniken anzuhängen.
- Verarbeitete `INBOX`-Punkte und erledigte `OPEN`-Punkte entfernen.
- `PRODUCT DECISIONS` nur für dauerhaft relevantes Produktwissen verwenden.
- `CHANGELOG` auf **maximal 10 relevante Einträge bzw. ungefähr 60 Tage** begrenzen.
- Berechnungsreferenzen, lange Release-Notizen und technische Implementierungsdetails gehören in Repo/Code, nicht dauerhaft in Notion.

## Notion-Sync-Workflow

Der Befehl **„Notion Sync durchführen“** bedeutet:

1. `AGENTS.md` bzw. `CLAUDE.md` und dieses Dokument lesen.
2. Im Notion Product Hub primär `CURRENT STATE`, `INBOX`, `OPEN`, `WAITING FOR ME` und bei Bedarf relevante `PRODUCT DECISIONS` lesen.
3. Historische Quellen nur bei Bedarf lesen.
4. Neue Punkte gegen den aktuellen Code verifizieren.
5. Punkte als Bug, Feature, Verbesserung, Frage oder notwendige Nutzerentscheidung klassifizieren.
6. Eindeutig definierte Änderungen möglichst klein und getrennt implementieren.
7. Relevante Tests/Validierungen durchführen.
8. Dieses Dokument nur bei dauerhaft relevanten technischen Änderungen aktualisieren.
9. Notion gemäß Retention-Regel aufräumen und kompakt aktualisieren.
10. Abschließend Änderungen, Tests/Validierungen und offene Nutzerentscheidungen kurz berichten.
