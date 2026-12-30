# Audio Interface

> [🇬🇧 English](https://github.com/johannes-kaindl/audio-interface/blob/main/README.md) · 🇩🇪 Deutsch

**Notizen vorlesen lassen und als WAV-Datei vertonen — lokal, ohne Cloud, ohne Konto, ohne Python.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE) [![Doku: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/audio-interface?label=release)](https://github.com/johannes-kaindl/audio-interface/releases) [![Obsidian](https://img.shields.io/badge/obsidian-1.16.2%2B%20·%20desktop%20%26%20mobile-7c3aed)](https://obsidian.md)

Vorlesen funktioniert sofort nach der Installation, mit den Stimmen, die auf deinem Rechner schon da sind. Eine Notiz als WAV zu vertonen — etwa eine Mailbox-Ansage für die Telefonanlage — ist ein bewusstes Opt-in: du schaltest es ein, drückst *Laden*, und erst dann kommt eine Stimme (deutsch oder englisch) auf die Platte.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/hero.png" width="820" alt="Eine Notiz mit dem Titel Mailbox greeting in der Leseansicht: drei kurze Absätze einer generischen Telefonansage (englisch), darunter der eingebettete Audio-Player der exportierten WAV-Datei"></p>

## Features

- **Vorlesen** der aktuellen Notiz oder Auswahl mit den Systemstimmen — Start, Pause/Weiter und Stopp über die Werkbank in der Seitenleiste, die Befehlspalette oder die Statusleiste. Nichts einzurichten.
- **Eine Werkbank in der Seitenleiste** (Ribbon-Symbol oder Befehl **Seitenleiste öffnen**): Wiedergabe mit Stimme und Tempo, WAV-Export mit Fortschritt und **Abbrechen** und eine Liste der in der aktuellen Notiz eingebetteten Audiodateien mit je einem Knopf **In Text umwandeln** (siehe [Die Werkbank](#die-werkbank)).
- **Als WAV exportieren** mit einer ladbaren Stimme — **deutsch** (Piper, *Thorsten*) oder **englisch** (Piper, *LJSpeech*), mittlere Qualität, in den Einstellungen umschaltbar. Profil **Telefonanlage** (8 kHz mono 16 bit — das erwarten Mailboxen wie 3CX) oder die native Abtastrate der Stimme (22,05 kHz). Dateien landen neben der Notiz oder in einem Ordner deiner Wahl und werden nie überschrieben.
- **Mit der geladenen Stimme vorlesen** statt mit der Systemstimme, sobald sie da ist.
- **Sprechfertiger Text:** Frontmatter, Codeblöcke, Bilder/Embeds und Kommentare fallen weg; Links sprechen ihren Anzeigetext; Überschriften, Listen, Tabellen und Callouts werden mit natürlichen Pausen gelesen.
- **Audiodateien in Text verwandeln** — Rechtsklick auf eine Audiodatei im Vault und *Transcribe audio* wählen. Das Transkript wird als Notiz neben der Aufnahme gespeichert, die Audiodatei ist eingebettet, damit du zurückhören kannst. Standardmäßig aus; zwei Backends: ein Begleitprogramm auf deinem eigenen Rechner oder ein Apple-Kurzbefehl (siehe [Funktionsweise](#funktionsweise)).
- **Funktioniert auch mobil:** Auf iOS/iPadOS transkribiert ein Apple-Kurzbefehl Audiodateien und macht aus Text eine Sprachdatei — die beiden Fähigkeiten, die am Desktop eine ladbare Stimme oder ein lokales Programm brauchen. Siehe [Apple-Kurzbefehl einrichten](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md).
- **Live-Diktat (Desktop, ab Werk aus):** in der Audio-Werkbank sprechen, den erkannten Text prüfen und an der Cursorstelle einfügen. Dafür braucht es das Begleitprogramm [`audio-ui`](https://git.jkaindl.de/jkaindl/audio-ui) ab 0.3.0 auf deinem Rechner — siehe [Live-Diktat und das Mikrofon](#live-diktat-und-das-mikrofon).
- **Ehrliche Netznutzung:** ein Download, vom Release dieses Repos, nur nach deinem Klick, gegen Prüfsummen verifiziert, wieder entfernbar. Transkription und Diktat sprechen **nur** eine Adresse auf deinem eigenen Rechner an oder übergeben, wenn du den Apple-Kurzbefehl wählst, die Aufnahme an deinen Kurzbefehl — wohin sie von dort geht, bestimmt der Kurzbefehl. Beides nur, wenn du es einschaltest — siehe [Funktionsweise](#funktionsweise).

## Voraussetzungen

- **Obsidian 1.16.2 oder neuer**, Desktop (macOS, Windows, Linux) oder mobil (iOS/iPadOS 26+ für den Apple-Kurzbefehl-Weg). Die ladbare Stimme und der WAV-Export gibt es nur am Desktop; mobil nimmst du den Apple-Kurzbefehl für Transkription und Sprachdateien.
- **Vorlesen** nutzt die Stimmen des Betriebssystems. Fehlt eine deutsche, im System eine installieren (macOS: Systemeinstellungen → Bedienungshilfen → Gesprochene Inhalte → Systemstimme).
- **WAV-Export** braucht rund 80 MB freien Platz für die erste Stimme samt Laufzeit; eine zweite Stimme kostet noch etwa 60 MB, weil die Laufzeit geteilt wird.

## Installation

### Über den Community-Plugins-Browser (empfohlen)

1. **Einstellungen → Community-Plugins → Durchsuchen**, nach **„Audio Interface“** suchen, **Installieren** wählen.
2. **Aktivieren.**

Updates kommen dann wie bei jedem Community-Plugin.

### Mit AnySource Sideloader

[AnySource Sideloader](https://git.jkaindl.de/jkaindl/anysource-sideloader) installiert und aktualisiert Plugins von jeder Git-Forge, unabhängig vom Community Store. Dieses Repository als Quelle eintragen: `https://git.jkaindl.de/jkaindl/audio-interface`, dann Audio Interface installieren und aktivieren.

### Manuell

`main.js`, `manifest.json` und `styles.css` aus dem [letzten Forgejo-Release](https://git.jkaindl.de/jkaindl/audio-interface/releases/latest) nach `<vault>/.obsidian/plugins/audio-interface/` legen, dann das Plugin aktivieren. Oder lade `audio-interface.zip` aus dem Release — es enthält genau diese Dateien — und entpacke es nach `.obsidian/plugins/`; mit `checksums.sha256` prüfst du den Download: `shasum -a 256 -c checksums.sha256`.

### Aus dem Quellcode

```bash
git clone https://git.jkaindl.de/jkaindl/audio-interface
cd audio-interface && npm install && npm run build
# main.js manifest.json styles.css → <vault>/.obsidian/plugins/audio-interface/
```

Quelle: [git.jkaindl.de/jkaindl/audio-interface](https://git.jkaindl.de/jkaindl/audio-interface)

## Verwendung

1. Notiz öffnen und **Notiz vorlesen** ausführen (Befehlspalette), oder über das Ribbon-Symbol die Werkbank öffnen und dort **Notiz vorlesen** drücken. Für einen Teil zuerst Text markieren und **Auswahl vorlesen** nehmen.
2. **Vorlesen pausieren / fortsetzen** und **Vorlesen stoppen / Export oder Download abbrechen** sind ebenfalls Befehle — oder ein Klick auf den Statusleisten-Eintrag, der den Fortschritt anzeigt.
3. Für den Export: WAV-Export in den Einstellungen einschalten und die Stimme laden (siehe unten). Die Befehle **Notiz als WAV vertonen** und **Auswahl als WAV vertonen** erscheinen in der Palette, sobald die Stimme bereit ist. Die Datei landet neben der Notiz (oder im Zielordner); ein Hinweis nennt den Pfad.

<img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/command-palette.png" width="820" alt="Die Befehlspalette gefiltert auf Audio Interface mit seinen Befehlen (englische Oberfläche): Seitenleiste öffnen, Notiz vorlesen, Notiz als WAV vertonen, Auswahl vorlesen, Vorlesen pausieren / fortsetzen, Auswahl als WAV vertonen, Vorlesen stoppen / Export oder Download abbrechen">

| | |
|---|---|
| <a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/status-bar.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/status-bar.png" width="380" alt="Die Obsidian-Statusleiste unten rechts mit dem Eintrag Reading 1/5, während eine Notiz vorgelesen wird"></a> | Der Statusleisten-Eintrag zeigt, was gerade passiert — *Vorlesen 1/5*, *Rendern 2/9*, *Lade 12/78 MB* — und ein Klick stoppt es. Ausblenden kannst du ihn mit dem Schalter **Statusleiste** in den Einstellungen. |

### Die Werkbank

Das Ribbon-Symbol (Tonspur) und der Befehl **Seitenleiste öffnen** öffnen eine Ansicht in der Seitenleiste. Sie bezieht sich auf die Notiz im Hauptbereich und folgt dem Notizwechsel. Ist keine Notiz offen und läuft nichts, zeigt sie nur einen Hinweis und einen Knopf zu den Einstellungen.

<a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/workbench.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/workbench.png" width="380" alt="Die Audio-Werkbank in der Seitenleiste (englische Oberfläche) zur Notiz Mailbox greeting: unter Playback die Knöpfe Read note aloud und Read selection aloud, der Zustand Ready, Pause und Stop, Stimme und Tempo; unter As audio file die Knöpfe Note as WAV und Selection as WAV; unter Transcribe die eingebettete Datei Mailbox greeting.wav mit dem Knopf Transcribe; unter Dictate der Hinweis, dass das Diktat ausgeschaltet ist, und der Knopf Open settings"></a>

<sub>Ein Klick auf die Vorschau zeigt das ganze Bild.</sub>

- **Wiedergabe** — **Notiz vorlesen** und **Auswahl vorlesen** (die Markierung im Editor oder in der Leseansicht bleibt beim Klick erhalten), Pause, Stopp und der aktuelle Zustand; mit einer Systemstimme auch *Abschnitt x von y*. **Stimme** und **Tempo** sind dieselben zwei Einstellungen wie im Einstellungs-Tab. **Stopp** beendet hier nur das Vorlesen.
- **Als Audiodatei** — **Notiz als WAV** und **Auswahl als WAV** mit dem Fortschritt des laufenden Exports und einem eigenen Knopf **Abbrechen** (gesperrt, während die Datei geschrieben wird). Das letzte Ergebnis bleibt sichtbar. Ist der Export aus oder die Stimme nicht bereit, führt ein Knopf in die Einstellungen.
- **Umschrift** — jede in der Notiz eingebettete Audiodatei mit einem Knopf **In Text umwandeln**, der dasselbe tut wie *Audio in Text umwandeln* im Dateimenü. Dafür muss die Umschrift eingeschaltet sein.

### Konfiguration

Die Einstellungen sind eine Seite mit Sprungmenü; unter *Darstellung* → *Aufbau der Einstellungen* kannst du auf Unterseiten umstellen. *Ablage* erscheint, sobald der WAV-Export oder die Sprachdatei eingeschaltet ist.

| Einstellung | Wirkung | Standard |
|---|---|---|
| Stimme | Welche Systemstimme vorliest; *Automatisch* nimmt die erste deutsche | Automatisch |
| Tempo | Sprechtempo fürs Vorlesen (0,5×–2×) | 1,0× |
| Mit der geladenen Stimme vorlesen | Piper-Stimme statt Systemstimme fürs Vorlesen (erscheint erst, wenn die Stimme bereit ist) | aus |
| WAV-Export aktivieren | Blendet die Stimmen-Zeile und die Export-Felder ein — lädt selbst nichts | aus |
| Stimme für den Export | Welche ladbare Stimme spricht: *Piper · Thorsten (de_DE)* oder *Piper · LJSpeech (en_US)*. Jeder Eintrag nennt, was er noch kostet, oder *geladen* | folgt der Oberflächensprache von Obsidian |
| Piper · … (die gewählte Stimme) | Die Stimmen-Zeile: Größe, Quelle, Lizenzen, mit **Laden** / **Abbrechen** / **Entfernen** | nicht geladen |
| Ausgabeprofil | *Telefonanlage — 8 kHz mono* oder *Nativ (Abtastrate der Stimme)* | Telefonanlage |
| Export-Ordner (Abschnitt *Ablage*) | Vault-Ordner für die WAV-Dateien; leer = neben der Notiz | leer |
| Dateinamen-Schema (Abschnitt *Ablage*) | `{note}` und `{date}` werden ersetzt, darunter steht eine Vorschau; die ältere Form `{{note}}` gilt weiter; vorhandene Dateien bekommen `-2`, `-3`, … | `{note}` |
| Link in die Notiz einfügen | Nach erfolgreichem Export `![[datei.wav]]` am Cursor einfügen | aus |

<img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/settings.png" width="820" alt="Der Abschnitt Vertonen und Export der Einstellungsseite (englische Oberfläche): WAV-Export eingeschaltet, die Auswahl Stimme für den Export mit Piper LJSpeech als geladen markiert, darunter die Stimmen-Zeile im Zustand Bereit mit dem Knopf Entfernen, Ausgabeprofil und Link in die Notiz einfügen">

## Funktionsweise

**Vorlesen** nutzt die Sprachsynthese des Browsers in Obsidian — die Stimmen deines Betriebssystems, satzweise, mit Pausen aus der Struktur der Notiz. Dabei entstehen keine Audiodaten; deshalb können Systemstimmen auch keine Datei exportieren.

**Der WAV-Export ist ein Opt-in.** Nach der Installation lädt das Plugin **nichts**. Schaltest du den Export ein und drückst **Laden**, holt es diese Dateien **einmalig vom Forgejo-Release dieses Repos** (`https://git.jkaindl.de/jkaindl/audio-interface/releases`); kein anderer Server wird angesprochen:

| Datei | Größe | Was das ist | Lizenz |
|---|---|---|---|
| `piper-worker.js` | ≈ 2,8 MB | Synthese-Worker (Piper-Pipeline, eSpeak-NG-Phonemisierer als WASM, deutsches + englisches Wörterbuch) | AGPL-3.0-or-later; enthält ephone/eSpeak-NG (GPL-3.0-or-later), onnxruntime-web (MIT) |
| `ort-wasm-simd-threaded.wasm` | ≈ 13,5 MB | ONNX Runtime Web (CPU) | MIT |
| `de_DE-thorsten-medium.onnx` + `.json` | ≈ 63,2 MB | Piper-Stimme *Thorsten* (Deutsch, 22,05 kHz) | Datensatz CC0 |
| `en_US-ljspeech-medium.onnx` + `.json` | ≈ 63,5 MB | Piper-Stimme *LJSpeech* (Englisch, 22,05 kHz) | Datensatz gemeinfrei |

Geladen wird nur die gewählte Stimme — die ersten beiden Dateien sind geteilt, eine zweite Stimme kostet deshalb nur noch ihr Modell.

<table><tr>
<td><a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/download.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/download.png" width="380" alt="Die Stimmen-Zeile in den Einstellungen vor dem Download: Name Piper LJSpeech (en_US, medium), Beschreibung mit Größe, Quelle und Lizenzen, Knopf Download 79.8 MB"></a></td>
<td>Jede Datei wird vor der Nutzung gegen eine <b>im Plugin eingebettete SHA-256-Prüfsumme</b> geprüft; bei Abweichung bleibt die Stimme aus, und die Meldung nennt die Datei. Die Dateien liegen im Browser-Cache der Obsidian-App — <b>einmal je Obsidian-Profil, von allen Vaults dieses Profils geteilt</b>, <b>außerhalb deines Vaults</b>, nie synchronisiert, nie in deinen Dateien — und <b>Entfernen</b> in den Einstellungen löscht sie wieder. Die Größen stehen in der Tabelle darüber (in Einheiten von 1000 gezählt, wie die Einstellungszeile sie zeigt). Der Download lässt sich abbrechen; Teilstände werden fortgesetzt.</td>
</tr></table>

Die Synthese läuft dann in einem Web Worker in Obsidian (ONNX Runtime, CPU); das Ergebnis wird auf das gewählte Profil umgetastet, als 16-bit-WAV kodiert und über Obsidians Vault-API geschrieben. Es gibt keine Telemetrie. Architektur und Messwerte: [`AGENTS.md`](AGENTS.md).

### Transkription und was deinen Vault verlässt

**Mit dem lokalen Dienst verlässt nichts deinen Rechner.** (Mit dem Apple-Kurzbefehl als Weg geht die Aufnahme an deinen Kurzbefehl, und wohin sie von dort geht, bestimmt der Kurzbefehl.) Schaltest du *Turn audio files into text* ein, spricht das Plugin eine weitere Adresse an — ein Transkriptionsprogramm, das **du** auf deinem eigenen Rechner betreibst, standardmäßig `http://127.0.0.1:8765`. Die Einstellungen akzeptieren **nur** lokale Adressen (`127.0.0.1`, `localhost`, `[::1]`); alles andere fällt auf den Standard zurück, damit ein Tippfehler deine Aufnahmen nicht an einen fremden Server schickt. Das Plugin startet dieses Programm nie und installiert es nie: Läuft es nicht, bekommst du eine Meldung, mehr passiert nicht.

Transkribierst du eine Datei, dekodiert das Plugin sie in Obsidian, mischt sie auf mono herunter, tastet sie auf 16 kHz um und sendet das als WAV. Das lokale Dekodieren ist kein Detail — das Programm liest Audio über libsndfile, das `webm` und `m4a` **nicht** versteht, und genau die erzeugt Obsidians eigener Audiorekorder. Das Transkript wird als neue Notiz neben der Aufnahme geschrieben; nichts wird überschrieben.

Das Begleitprogramm ist [`audio-ui`](https://git.jkaindl.de/jkaindl/audio-ui) — Spracherkennung (Parakeet), lokal auf Apple Silicon. Es ist optional: Ohne es tut das Plugin alles andere genau wie zuvor.

### Live-Diktat und das Mikrofon

**Das Plugin benutzt dein Mikrofon nur dafür, und erst, wenn du *Live-Diktat* eingeschaltet hast und *Diktat starten* drückst** (oder den Befehl *Diktat starten oder beenden* ausführst). Solange es an ist, steht das in der Werkbank. Das Mikrofon öffnet, nachdem das lokale Programm geantwortet hat, und schließt, wenn du *Beenden* drückst, die Werkbank schließt, die Einstellung ausschaltest oder das Plugin entlädst.

**Netz:** Der Ton geht als 16-kHz-Mono über eine WebSocket-Verbindung an das Programm, das du selbst unter der Adresse aus den Einstellungen betreibst (Standard `ws://127.0.0.1:8765/listen`; nur Adressen auf diesem Rechner werden angenommen). Das Plugin speichert keine Aufnahme, und nichts geht ins Internet.

Das Programm schneidet den Ton an Sprechpausen und schickt jeden Satz als Text zurück. Der Text sammelt sich in der Werkbank, dort kannst du ihn korrigieren. **An der Cursorstelle einfügen** schreibt ihn in die im Bearbeitungsmodus offene Notiz, hinter den Cursor; eine Markierung wird nie ersetzt. In der Leseansicht wird nichts geschrieben, der Text bleibt stehen. Diktieren geht nur am Desktop.

**Wo der Text liegt:** Bis er in einer Notiz gesichert ist oder du ihn verwirfst, bleibt der Text auf diesem Rechner und ist deshalb nach einem Neustart von Obsidian noch da. Er liegt unverschlüsselt in Obsidians eigenem Speicher für diesen Vault, nicht in einer Notiz und nicht in den Plugin-Einstellungen, Obsidian Sync überträgt ihn also nicht auf deine anderen Geräte. Sobald die Notiz gesichert ist oder du ihn verwirfst, wird er dort gelöscht.

### Sprachdateien und mobil (Apple-Kurzbefehl)

Auf iOS/iPadOS gibt es weder ein lokales Begleitprogramm noch eine ladbare Stimme, deshalb laufen zwei Funktionen stattdessen über einen Apple-Kurzbefehl: die Transkription (ein zweites Backend neben dem lokalen Programm, in den Einstellungen umschaltbar) und eine neue **Sprachdatei** — eine Notiz oder Auswahl wird zu einer Audiodatei, die im Vault gespeichert wird. Beides funktioniert auch am Desktop, als zweite Möglichkeit. Einrichtung, Grenzen (kein Streaming, der Kurzbefehl bestimmt die Dateiendung) und Fehlersuche stehen unter [Apple-Kurzbefehl einrichten](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md).

## Befehlszeile

Das Plugin ergänzt Befehle in Obsidians Befehlszeilen-Schnittstelle (sie muss in Obsidians allgemeinen Einstellungen eingeschaltet sein; es gibt sie seit Obsidian 1.12.2, und dieses Plugin braucht ohnehin 1.16.2). Sie laufen als `obsidian <befehl>` oder über `obsidian-shell run`, arbeiten gegen die laufende Desktop-App und antworten auf Englisch. Ein Plugin-Befehl in einem Vault, der nicht der Standard-Vault ist, wird nur mit `vault=<Name>` **an erster Stelle** erreicht; ohne antwortet das CLI `Error: Command … not found`. Der Exit-Code des CLI ist auch bei Fehlern 0 (`obsidian-shell run` macht daraus 20), in Skripten also `format=json` anhängen und `ok` lesen.

| Befehl | Parameter | Wirkung |
|---|---|---|
| `audio-interface:status` | | Liest: die Befehle, was gerade läuft (Vorlesen, Export, Download) und die Schalter der Einstellungen. Keine Adresse, kein Kurzbefehl-Name, kein Ordner |
| `audio-interface:stop` | `dry-run` | Der Befehl **Vorlesen stoppen / Export oder Download abbrechen**: beendet das Vorlesen, einen laufenden WAV-Export und einen laufenden Stimmen-Download |
| `audio-interface:toggle-pause` | `dry-run` | Der Befehl **Vorlesen pausieren / fortsetzen**; abgelehnt, wenn nichts vorgelesen wird |
| `audio-interface:transcribe-text` | genau eines von `path=`, `file=` (eine Audiodatei) | Liest: gibt die Umschrift des lokalen Diensts zurück; schreibt keine Notiz |
| `audio-interface:remove-voice` | `delete` oder `dry-run` | Löscht die geladenen Dateien der gewählten Stimme wie **Entfernen** in den Einstellungen; abgelehnt, solange Download, Export oder Vorlesen läuft |
| `audio-interface:voices` | | Liest: die ladbaren Stimmen mit dem Ladestand ihrer Dateien und die Stimmen dieses Geräts, die in den Einstellungen gewählten sind markiert; nichts wird geschrieben, abgespielt oder geladen |

`path=` ist ein genauer Pfad ab der Vault-Wurzel, `file=` wird wie ein Wikilink aufgelöst. `stop` und `toggle-pause` ändern nur, was das Plugin gerade tut, keine Datei; `dry-run` zeigt, was sie täten.

```text
$ obsidian audio-interface:stop format=json
{"contract":1,"ok":true,"command":"audio-interface:stop","effect":"unchanged","paths":[],"state_only":true,"data":{"stopped":[],"not_cancellable":[]}}

$ obsidian audio-interface:toggle-pause format=json
{"contract":1,"ok":false,"command":"audio-interface:toggle-pause","error":{"code":"refused","message":"nothing is being read aloud","hint":"Start reading in the app first."}}

$ obsidian audio-interface:transcribe-text file=probe.wav
Transcript of memo/probe.wav (40 characters).
invented first line
invented second line
```

- **Die Umschrift braucht dieselbe Zustimmung wie das Menü:** *Audiodateien in Text umwandeln* muss an sein und das Backend der lokale Dienst. Mit dem Apple-Kurzbefehl als Backend wird der Befehl abgelehnt (er öffnete eine andere App und liefe deinen Kurzbefehl ab); nimm dann das Dateimenü.
- **Wartezeit:** `transcribe-text` antwortet, wenn der Dienst fertig ist. Nach 240 Sekunden schlägt er mit `no transcript within 240 s; a late result is dropped` fehl (der Dienst rechnet unter Umständen weiter). Ein noch ladendes Modell oder eine lange Aufnahme kann das treffen. Wie lange echte Umschriften über die Befehlszeile dauern, ist nicht gemessen; die Beispiele oben stammen von einem Platzhalter-Dienst.
- **Fehler:** Läuft der Dienst nicht oder hat er keine Engine geladen, ist das `refused`; eine nicht dekodierbare Datei und ein Fehler des Diensts sind `failed`.

```text
$ obsidian audio-interface:transcribe-text path=memo/probe.wav format=json
{"contract":1,"ok":false,"command":"audio-interface:transcribe-text","error":{"code":"refused","message":"the local transcription service is not reachable or has no engine loaded","hint":"The plugin says: invented: no engine loaded"}}
```

- **Nicht über die Befehlszeile:** eine Notiz vorlesen, WAV-Export, Sprachdateien sowie das Laden oder Entfernen einer Stimme.
- **Was `stop` nicht beendet:** eine laufende Umschrift, eine Sprachdatei per Kurzbefehl und einen Aufruf über die Plugin-API.

## Ausblick

Das Transkribieren von Audiodateien und das Live-Diktat gibt es bereits (siehe oben). Hochwertigere Stimmen über dasselbe lokale Programm sind für ein späteres Release geplant.

## Mitwirken

Issues und Pull Requests auf [git.jkaindl.de](https://git.jkaindl.de/jkaindl/audio-interface). Testgetrieben (`npm run gate`); größere Features über brainstorm → spec → plan → TDD (Specs und Pläne liegen im Vault-Cockpit des Maintainers). Siehe [`AGENTS.md`](AGENTS.md).

## Dokumentation

- [Dokumentations-Index](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/README.md) (Englisch)
- [Getting started](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/getting-started.md) — vom Vorlesen zur WAV-Datei
- [Apple-Kurzbefehl einrichten](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md) — Transkription und Sprachdateien mobil
- [Troubleshooting](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/troubleshooting.md) — die Meldungen, die auftreten können, was sie bedeuten und was zu tun ist

## Lizenz

- **Code:** AGPL-3.0-or-later ([`LICENSE`](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE)).
- **Dokumentation:** CC BY-SA 4.0 ([`LICENSE-DOCS`](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE-DOCS)).
- **Fremdkomponenten:** onnxruntime-web (MIT), ephone/eSpeak-NG (GPL-3.0-or-later), Piper-Stimmen *Thorsten* (Datensatz CC0) und *LJSpeech* (Datensatz gemeinfrei) — als Release-Assets ausgeliefert, siehe Tabelle oben.

Copyright © 2026 Johannes Kaindl.
