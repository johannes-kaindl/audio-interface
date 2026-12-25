# Aufnahme-Vertrag — README-Bilder

Dieser Ordner hält die Bilder, die `README.md` und `README.de.md` einbetten. Diese Datei ist der **Vertrag** dafür: welche Bilder es gibt, was jedes zeigen muss, in welcher Klasse es steht — und wie man sie reproduzierbar neu aufnimmt. Geprüft wird er automatisch: `readme_lint.py` (Workspace-Werkzeug, `npm run shots:check`) gleicht Vertrag ↔ Dateien ↔ README-Einbettungen ab.

## Status

Stand 2026-12-25: siehe Tabelle unten (Spalte *Stand*). `command-palette.png`, `settings.png`, `download.png` und `workbench.png` sind mit `npm run shots` gegen Obsidian 1.16.2 aufgenommen, `hero.png` und `status-bar.png` am 2026-12-08 gegen 1.15.1; englische Oberfläche, helles Theme. Die Einstellungen sind eine Seite mit Sprungmenü (Werkseinstellung), `download.png` und `settings.png` entstehen im Abschnitt **Voice-over & export**.

`settings.png` wird seit 0.3.0 mit **doppelter Pixeldichte** aufgenommen: der Inhaltsbereich des Einstellungen-Fensters ist nur ~950 CSS-px breit, bei 1× lief das Bild unter die Anzeigebreite (`readme_lint`-Befund *image-scale*).

## Konventionen

**Beispieldaten sind generisch und englisch** — keine echten Namen, Firmen oder Nummern; Beispiel-Inhalte auf Englisch, weil README.md die kanonische Fassung ist (deutsche Beispiel-Inhalte für die deutsche README wären zulässig, sind aber nicht nötig).

Verbindlich ist der workspace-weite Bild-Standard (`_docs/readme/readme-spec.json`, Block `images`): Aufnahme bei 1200 px Breite; `hero`/`feature` mit `width="820"`, `detail` als Vorschaubild `width="380"` (unter `thumbs/`) verlinkt auf die Vollauflösung; Einbettung immer per `<img>`, absolute Raw-URLs (`https://git.jkaindl.de/jkaindl/audio-interface/raw/branch/main/docs/images/<name>`), Alt-Text Pflicht; PNG ≤ 400 KB, Ordner ≤ 5 MB. **Aufnahmesprache Englisch** — README.md ist die kanonische Fassung, README.de.md bettet dieselben Bilder ein.

## Die Bilder

| Datei | Klasse | Referenziert von | Muss zeigen | Stand |
|---|---|---|---|---|
| `hero.png` | hero | `README.md`, `README.de.md` (Kopf) | Die Notiz **Mailbox greeting** in der Lesefläche: Überschrift, ein generischer englischer Ansagetext (Beispielfirma, keine echten Namen) mit einer Hervorhebung, darunter der eingebettete Audio-Player der Datei **Mailbox greeting.wav** — vorlesen und vertonen an einem Gegenstand. Ruhiges Bild, keine Seitenleisten, keine Palette. | ✅ |
| `command-palette.png` | feature | `README.md` (Usage) | Die Befehlspalette, gefiltert auf **Audio Interface**, mit sieben Kommandos lesbar: **Open sidebar**, **Read note aloud**, **Read selection aloud**, **Pause / resume reading**, **Stop reading / cancel export or download**, **Export note as WAV**, **Export selection as WAV**. Dafür ist der WAV-Export eingeschaltet und die Stimme geladen, sonst fehlen die beiden Export-Kommandos; die für Diktat und Sprachdatei erscheinen erst mit ihrem eigenen Schalter. | ✅ |
| `settings.png` | feature | `README.md` (Configuration) | Der Abschnitt **Voice-over & export** der Einstellungsseite: Export eingeschaltet, die Zeile **Voice for export** mit der Auswahl beider Stimmen, darunter die Modellzeile der gewählten Stimme im Zustand **Ready** mit Version und **Remove**, **Output profile** und **Insert link into note**. | ✅ |
| `download.png` | detail | `README.md` (WAV export is an opt-in) | Nur die Engine-Zeile der gewählten Stimme (englische Oberfläche → **Piper · LJSpeech (en_US, medium)**) vor dem Download: Beschreibung mit Größe, Quelle und Lizenzen, Knopf **Download (…)**. Zeigt, dass nichts ohne Klick geladen wird. | ✅ |
| `workbench.png` | detail | `README.md`, `README.de.md` (The workbench) | Nur die Ansicht in der Seitenleiste zur Notiz **Mailbox greeting**: **Playback** mit den beiden Vorlese-Knöpfen, Zustand, Pause/Stop, Stimme und Tempo; **As audio file** mit **Note as WAV** und **Selection as WAV**; **Transcribe** mit **Mailbox greeting.wav** (Export und Umschrift eingeschaltet, Stimme geladen aus dem Einstellungs-Schritt); **Dictate** im ausgeschalteten Zustand mit **Open settings**. | ✅ |
| `status-bar.png` | detail | `README.md` (Usage) | Nur die Statusleisten-Pille unten rechts mit schmalem Rand (links 12 px, oben 4 px, rechts und unten endet sie an der Fensterkante) während des Vorlesens, mit dem Eintrag **Reading 1/5** (Klick = Stopp). Ein breiterer Ausschnitt wäre zu zwei Dritteln Weißraum (`readme_lint` `image-whitespace`, gemessen 2026-10-25). | ✅ |

## Reproduktion

⚠️ **Vor dem Quit koordinieren — Obsidian ist geteilte Infrastruktur.** Dieses Rezept braucht den frischen Start (ein Bild pro Start, jeder Lauf hinterlässt Zustand); Mitnutzen ist hier keine Alternative. Aber Obsidian ist Single-Instance: der Quit trifft die Instanz, an der möglicherweise eine andere Session arbeitet, und zerstört deren Zustand. Der eigene Lauf ist danach sauber grün; der Schaden fällt nicht auf.

```bash
lsof -nP -iTCP:9222 -sTCP:LISTEN >/dev/null && echo "belegt — erst fragen, wem"
```

Hört der Port, hängt jemand dran: **erst fragen, dann quitten.** ⚠️ Und die Prüfung ersetzt die Frage nicht — sie zeigt aktive CDP-Treiber, aber nicht, wer ein Fenster offen hält oder auf den Port wartet; am 2026-08-30 hätte sie einen zwei Stunden alten Reindex nicht gezeigt, denn der hing an Ollama, nicht am Port.

```bash
export STAGING_VAULTS_DIR="…"        # Verzeichnis der Aufnahme-Vaults (nicht im Repo, s. check-no-abs-paths)
npm run build && npm run shots -- --setup
# Zweitinstanz mit eigenem Profil und Port (Aufnahme-Vault, Sprache Englisch): Rezept im Kopfkommentar von scripts/gui-smoke.ts
# (Quelle: Dach-AGENTS.md § Staging-Vaults, tools/obsidian-cdp/README.md § Zweitinstanz und Obsidian-CLI)
# Assets für settings.png von einem lokalen Server (Layout <base>/<version>/<datei>, CORS *) — s. docs/SMOKE.md
npm run shots -- --assets http://127.0.0.1:8790/assets
npm run shots:check
```

Der Vault entsteht unter `$STAGING_VAULTS_DIR/audio-interface`; sein Inhalt kommt vollständig aus `fixture/` (Notizen, Vault-Konfiguration mit nur diesem Plugin, `make-audio.mjs` erzeugt die eingebettete WAV — eine kurze Sinus-Sequenz im 8-kHz-Mono-Format des Exports; im Bild ist nur der Player zu sehen, das Fixture bleibt so klein). `settings.png` und `download.png` entstehen im Einstellungen-Fenster (eigenes Fenster in Obsidian ≥ 1.13); der Treiber leert dafür den Engine-Cache, schaltet Export ein, lädt die Assets vom lokalen Server und stellt danach den Auslieferungszustand wieder her.

## UI-Strings (verbatim aus `strings.ts` der App im Kit (vendort unter `src/vendor/kit-app/audio-interface/`), EN)

Kommandos: `Read note aloud` · `Read selection aloud` · `Pause / resume reading` · `Stop reading / cancel export or download` · `Export note as WAV` · `Export selection as WAV` · `Open sidebar` (Text aus dem Kit-Rahmen). Abschnitt: `Voice-over & export`. Stimmenwahl: `Voice for export`, Einträge `Piper · LJSpeech (en_US, medium) · …` / `Piper · Thorsten (de_DE, medium) · …` (Größe oder `downloaded`). Modellzeile: `Not downloaded` · `Download ({0})` · `Ready` · `Remove`. Statusleiste: `Reading {0}/{1}`.
