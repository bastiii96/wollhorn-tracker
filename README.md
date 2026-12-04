# Projekt-Tracker

**Öffnen:** https://bastiii96.github.io/wollhorn-tracker/

Dieses Repo enthält nur das Programm. Es enthält keine Projektdaten. Die Daten liegen in einem privaten Repo und werden mit dem persönlichen GitHub-Token jeder Person live geladen und gespeichert. Ohne Token zeigt die Seite nichts.

## Einmal einrichten
1. GitHub → Settings → Developer settings → Personal access tokens.
   - **Fine-grained**, falls das private Repo dort auswählbar ist: nur dieses Repo, Contents *Read and write*, Issues *Read-only*.
   - Sonst **Tokens (classic)** mit Scope `repo`, Ablauf 90 Tage.
2. Seite öffnen → Einstellungen → Name wählen → Token einfügen → *Verbindung testen* → *Speichern*.

Der Token bleibt nur in deinem Browser.

## Neue Version
Quelle ist `tools/tracker/public/index.html` im privaten Repo. Neue Version: dort ändern, dann hier `index.html` und `version.txt` ersetzen. Die Seite aktualisiert sich nach ca. 1 Minute; wer eine ältere Fassung offen hat, bekommt oben einen Hinweis. Die Daten bleiben unberührt.
