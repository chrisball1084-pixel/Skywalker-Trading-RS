# Skywalker Trading RS

Mobile Relative-Strength-Web-App für iPhone/GitHub Pages.

## Projektstruktur

- `index.html` — komplette Anwendung
- `scripts/update-data.mjs` — werktäglicher Kursabruf für GitHub Actions
- `.github/workflows/daily-update.yml` — Zeitplan, schreibt `data/rs-data.json`
- `docs/PROJECT.md` — zentrale technische Projektdokumentation
- `AGENTS.md` — Arbeitsregeln für Codex
- `CLAUDE.md` — Arbeitsregeln für Claude Code

## Arbeitsprinzip

GitHub ist die technische Source of Truth. Das zugehörige Notion-Dokument ist die Product Source of Truth für neue Ideen, Bugs, offene Anforderungen, Entscheidungen und den aktuellen Produktstatus.

Für wiederkehrende Arbeit genügt in Codex oder Claude Code der Befehl:

`Notion Sync durchführen`

Die Details dieses Ablaufs stehen in `AGENTS.md`, `CLAUDE.md` und `docs/PROJECT.md`.

## Sicherheit

Keine API-Keys, Tokens oder sonstigen Secrets in dieses Repository oder in das Notion-Arbeitsdokument schreiben. Der Twelve-Data-Key der App bleibt lokal auf dem Gerät. Für den geplanten Lauf liegt er ausschließlich im Repository-Secret `TWELVEDATA_API_KEY`.
