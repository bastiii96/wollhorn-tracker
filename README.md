# Projekt-Tracker

**Öffnen:** https://bastiii96.github.io/wollhorn-tracker/

Dieses Repo enthält nur das Programm, keine Projektdaten, keine Namen und keinen Repo-Namen. Die Daten liegen in einem privaten Repo und werden mit dem persönlichen GitHub-Token jeder Person im Browser geladen und gespeichert. Ohne Token zeigt die Seite nichts.

Einrichten: Seite öffnen → Einstellungen → Token einfügen → Repo mit den Daten eintragen (Name bekommst du vom Team) → Verbindung testen → Speichern → oben bei „Ich bin“ den eigenen Namen wählen. Rechte: Contents lesen und schreiben, Issues, Pull requests und Actions lesen (fine-grained) oder Scope `repo` (classic). Der Token bleibt nur im Browser.

## Wie der Tracker aktuell bleibt
Kein Server, keine GitHub Action: Wer die Seite öffnet, gleicht sie mit GitHub ab (Issues, PRs, Builds, Entscheidungen, Brett, Roadmap, Gates aus `main`). Geladen wird nur, was sich seit dem letzten Besuch geändert hat. Tage ohne Besuch werden im Verlauf nachgetragen.

## Fortschritt
Durchschnitt der Punkte nach Aufwand (1 bis 3). Verworfene Punkte und erledigte Tickets, die aus GitHub übernommen wurden, zählen nicht mit; offene Tickets schon. Ein Abschnitt nur aus erledigten Tickets zeigt 100 %.

## Aufbau
- `index.html`: Oberfläche, Abgleich, Datenhaltung
- `js/lib.js`: reine Hilfsfunktionen (Lesen der Projekt-Dokumente, Brett-Überschneidungen, Verlauf, Tageszahlen aus GitHub)
- `tests/`: `node tests/lib.js` (ohne Browser) und `node tests/<name>.js` (Playwright mit nachgebauter GitHub-API, erfundene Daten)
- `version.txt`: Versionsnummer; offene ältere Fassungen bekommen einen Hinweis

## Neue Version
Die Versionsnummer steht an drei Stellen und muss überall gleich sein: `version.txt`, `TRACKER_VERSION` und die Adresse von `js/lib.js?v=…` in `index.html` (sonst mischt der Browser neue Seite und alte `lib.js`).

Quelle ist dieses Repo (seit 2.7.0). Änderungen per Branch und Pull Request, vor dem Merge alle Tests grün. Nach dem Merge ist die Seite nach ca. 1 Minute aktuell; die Daten bleiben unberührt. In die Tests und ins Repo kommen nie echte Projektdaten.
