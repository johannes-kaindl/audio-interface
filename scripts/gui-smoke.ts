/**
 * GUI-Smoke-Treiber (Skill gui-smoke-setup, CORE-TEST-02 b): fährt die Prüfpunkte aus
 * `docs/SMOKE.md` gegen ein LAUFENDES Obsidian — echte Systemstimmen, echter Blob-Worker mit
 * ORT-WASM, echte Cache API, echte Vault-Datei. Das ist die Naht, die kein Unit-Test sieht.
 *
 * ## Voraussetzung: eine Zweitinstanz, nie die reguläre
 *
 * Der Treiber hat keinen Standardport. Die reguläre Instanz (9222) gehört den Sessions, die an ihr hängen;
 * ein `quit` oder `Page.reload` dort zerstört deren Zustand (Dach-AGENTS § Staging-Vaults). Gefahren wird gegen
 * eine Zweitinstanz mit eigenem Profil und eigenem Port:
 *
 * Lauf: `tools/obsidian-cdp/messlauf.sh` (Dach, README § Messlauf in einem Aufruf) startet die Zweitinstanz, hält den Lock (`--exclusive focus`, davor, mit `export`)
 * und räumt auf; das Rezept steht nur dort. Für diesen Treiber: `REPO=audio-interface SMOKE_ARGS="--assets http://127.0.0.1:8790/assets"`.
 *
 * Besonderheiten dieses Treibers (aus dem früheren Rezept übernommen):
 *   Setup (`--setup`): Staging-Vault aus docs/images/fixture; `--vault <name>` wählt beim Setup und beim Lauf denselben abweichenden Vault (Arbeitsbaum)
 *
 * Vertrauensdialog und Restricted Mode des frischen Profils bestätigt der Treiber selbst (`bereiteInstanzVor`).
 * Der erste Lauf nach der Profilanlage ist ein Aufwärmlauf und zählt nicht; je Messlauf startet ein frischer Prozess.
 *
 * ## Bilanz
 *
 * Vier Zustände nach CORE-TEST-19: grün · rot · übersprungen · nichts gemessen. Nenner ist `PUNKTE` (44 Punkte).
 * Exit 1 bei rot oder nichts gemessen, Exit 2 bei Abbruch. Bewusst abgewählt (übersprungen) sind nur:
 * die neun Download-/Export-Punkte ohne `--assets`, die echte Umschrift ohne `--service` und der Umschrift-Knopf der
 * Werkbank ohne `--stub-port` (der Treiber startet dort selbst einen Ersatzdienst; er misst den Weg, nicht die Erkennung).
 * `--nach-neustart` ist ein eigener Modus mit eigener Soll-Liste (1 Punkt): nach einem Lauf mit `--keep-view` die Instanz
 * neu starten und prüfen, dass die offene Werkbank wiederkommt. Fehlt dem Treiber
 * in einem Punkt der Gegenstand (kein Herunterladen-Knopf, Download bleibt aus), ist der Punkt „nichts gemessen“
 * oder rot, nie still grün.
 *
 * Seit 0.3.0 prüft er beide ladbaren Stimmen: deutsch laden → exportieren, auf englisch wechseln
 * (dann fehlt nur noch das Modell, Worker + WASM sind geteilt) → laden → exportieren.
 *
 * Die Einstellungen liegen auf Unterseiten; der Treiber geht über `oeffnePluginEinstellungen`/`oeffneBereich` der Brücke. `--bilder <ordner>` legt ein Bild der Engine-Zeile ab.
 *
 * Assets kommen im Smoke von einem lokalen Server statt von GitHub (kein Release nötig):
 *   npm run assets && Server mit CORS laut docs/SMOKE.md
 *   npm run smoke:gui -- --port $PORT --assets http://127.0.0.1:8790/assets   # --vault nur, wenn der Vault anders heisst
 * Der Treiber setzt dafür app.saveLocalStorage("audio-interface-asset-base", <url>) und lädt das
 * Plugin neu; am Ende räumt er den Schlüssel, die Cache-Einträge und die Smoke-Notiz wieder weg.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

import { createBilanz, parseArgs, runDriver } from "../../../tools/obsidian-cdp/bilanz.js";
import {
  type Cdp,
  type PluginEinstellungen,
  alleZeilen,
  attachTo,
  beimAbbruch,
  bereiteInstanzVor,
  clearNotices,
  istAbgebrochen,
  klicke,
  notices,
  oeffneBereich,
  oeffnePluginEinstellungen,
  openNote,
  pollUntil,
  requireVisible,
  schliesseEinstellungen,
} from "../../../tools/obsidian-cdp/cdp.js";
import { capture } from "../../../tools/obsidian-cdp/shot.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";

const PLUGIN_ID = "audio-interface";
// Der Staging-Vault heisst wie das Repo (Dach-Konvention) — nicht wie die Plugin-Id,
// auch wenn beide hier denselben Text tragen.
const REPO_NAME = "audio-interface";
const SMOKE_NOTE = "_audio-interface-smoke.md";
const SMOKE_BODY = "# Ansage\n\nGuten Tag, Sie erreichen die Mailbox der Beispiel GmbH. Bitte hinterlassen Sie eine Nachricht.\n";
// Für den Lauf mit der englischen Stimme — eine deutsche Ansage englisch phonemisiert wäre ein
// Ergebnis, das niemand hören will, und der Prüfpunkt soll den echten Weg gehen.
const SMOKE_BODY_EN = "# Greeting\n\nHello, you have reached the mailbox of Example Company. Please leave a message after the tone.\n";
const ASSET_KEY = "audio-interface-asset-base";
const PROBE_AUDIO = "_audio-interface-probe.webm";
const PROBE_NOTE = "_audio-interface-probe.md";
// 1 s Stille als WebM/Opus. Genau das Format, das der DIENST nicht lesen kann
// (gemessen 2026-09-03: HTTP 400) und das der RENDERER dekodieren muss, damit die
// Funktion traegt — Obsidians eigener Audio-Recorder erzeugt es. Als Konstante statt
// als Fixture-Datei, damit der Treiber selbstgenuegsam bleibt.
const PROBE_WEBM_B64 =
  "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAPCEU2bdLpNu4tTq4QVSalmU6yBoU27i1Or" +
  "hBZUrmtTrIHWTbuMU6uEElTDZ1OsggFMTbuMU6uEHFO7a1OsggOs7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrX" +
  "sYMPQkBNgIxMYXZmNjMuMS4xMDFXQYxMYXZmNjMuMS4xMDFEiYhAj4AAAAAAABZUrmvxrgEAAAAAAABo14EBc8WIvOuIxQ85" +
  "gG6cgQAitZyDdW5kiIEAhoZBX09QVVNWqoNjLqBWu4QExLQAg4ECI+ODhAExLQDhkZ+BAbWIQM9AAAAAAABiZIEQVe6BAGOi" +
  "k09wdXNIZWFkAQE4AYA+AAAAAAASVMNn+3Nzn2PAgGfImUWjh0VOQ09ERVJEh4xMYXZmNjMuMS4xMDFzc9ZjwItjxYi864jF" +
  "DzmAbmfIoUWjh0VOQ09ERVJEh5RMYXZjNjMuMS4xMDEgbGlib3B1c2fIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDA4MDAw" +
  "MDAwAB9DtnVB2ueBAKOHgQAAgLj//qOHgQAVgLj//qOHgQApgLj//qOHgQA9gLj//qOHgQBRgLj//qOHgQBlgLj//qOHgQB5" +
  "gLj//qOHgQCNgLj//qOHgQChgLj//qOHgQC1gLj//qOHgQDJgLj//qOHgQDdgLj//qOHgQDxgLj//qOHgQEFgLj//qOHgQEZ" +
  "gLj//qOHgQEtgLj//qOHgQFBgLj//qOHgQFVgLj//qOHgQFpgLj//qOHgQF9gLj//qOHgQGRgLj//qOHgQGlgLj//qOHgQG5" +
  "gLj//qOHgQHNgLj//qOHgQHhgLj//qOHgQH1gLj//qOHgQIJgLj//qOHgQIdgLj//qOHgQIxgLj//qOHgQJFgLj//qOHgQJZ" +
  "gLj//qOHgQJtgLj//qOHgQKBgLj//qOHgQKVgLj//qOHgQKpgLj//qOHgQK9gLj//qOHgQLRgLj//qOHgQLlgLj//qOHgQL5" +
  "gLj//qOHgQMNgLj//qOHgQMhgLj//qOHgQM1gLj//qOHgQNJgLj//qOHgQNdgLj//qOHgQNxgLj//qOHgQOFgLj//qOHgQOZ" +
  "gLj//qOHgQOtgLj//qOHgQPBgLj//qOHgQPVgLj//qCToYeBA+kAuP/+m4EHdaKEAM3+YBxTu2uRu4+zgQC3iveBAfGCAczw" +
  "gQM=";
const DE_ENGINE_ID = "piper-de-thorsten-medium";
const EN_ENGINE_ID = "piper-en-ljspeech-medium";

/** Soll-Liste aller Prüfpunkte — der Nenner der Bilanz (CORE-TEST-19). Ein Punkt, der nie aufgezeichnet wird,
 *  zählt als „nichts gemessen“, nie als grün. */
const P = {
  leftover: "Keine liegen gebliebenen Smoke-Dateien aus einem abgebrochenen frueheren Lauf",
  geladen: "Plugin geladen, 11 Kommandos",
  stimme: "Deutsche Systemstimme vorhanden",
  vorlesen: "Vorlesen startet (Statusleiste) und stoppt",
  statusSchalter: "Schalter Status bar: aus = Eintrag nicht im DOM, an = Eintrag zurück am Ende der Leiste und zeigt beim Vorlesen den Text",
  exportAus: "Export-Kommando vor Download ausgeblendet",
  backend: "NEU: Settings: Backend-Wahl fuer die Umschrift sichtbar (localhost + Kurzbefehl)",
  ttsZeilen: "NEU: Settings: TTS-als-Datei-Zeilen (Kurzbefehl-Name) nur nach Opt-in sichtbar",
  api: "NEU: Anbieter-API v1 (app.plugins.plugins[id].api) hat die vertragliche Form",
  cliStimmen: "CLI voices: listet ladbare und System-Stimmen als JSON, ohne etwas zu schreiben",
  engineZeile: "Settings: Engine-Zeile mit Herunterladen-Knopf",
  download: "Download über Knopf → Bereit",
  exportWav: "Export erzeugt WAV 8 kHz > 1 s, hörbar und bis zum Ende abspielbar",
  stimmenwechsel: "Stimmenwechsel auf die andere Stimme: nur das Modell fehlt",
  zweiteBereit: "Zweite Stimme geladen → Bereit",
  exportWav2: "Export mit der zweiten Stimme erzeugt WAV 8 kHz > 1 s, hörbar und bis zum Ende abspielbar",
  entfernen: "Nach Entfernen wieder Herunterladen-Knopf",
  menueAus: "Umschrift aus: kein Kontextmenue-Eintrag",
  menueAn: "Umschrift an: Eintrag an der Audiodatei, nicht an der Notiz",
  ohneDienst: "Ohne Dienst: benannte Meldung, keine Notiz",
  umschrift: "Echte Umschrift einer WebM-Datei legt eine Notiz mit Embed an",
  wbOeffnen: "Werkbank: Ribbon und Befehl open-view öffnen sie in der rechten Seitenleiste, genau einmal",
  wbBefehle: "Werkbank: frisch geöffnet und damit aktiv, nehmen die Befehle die Notiz im Hauptbereich",
  wbWiedergabe: "Werkbank: Notiz vorlesen, Pause und Stopp aus der Ansicht; Statusleiste folgt",
  wbAuswahl: "Werkbank: Auswahl vorlesen nach Klick in die Seitenleiste (Editor)",
  wbLesemodus: "Werkbank: Auswahl vorlesen nach Klick in die Seitenleiste (Leseansicht)",
  wbWerte: "Werkbank: Stimme und Tempo wirken beidseitig (Ansicht ↔ Einstellungen)",
  wbExportAus: "Werkbank: Export aus = Hinweis mit Knopf, der die Einstellungen des Plugins öffnet",
  wbExport: "Werkbank: Notiz als WAV mit Fortschritt und Ergebnis",
  wbAbbrechen: "Werkbank: laufenden Export abbrechen = keine Datei",
  wbListe: "Werkbank: Transkribier-Liste zeigt die Einbettungen und folgt Änderung und Notizwechsel",
  wbUmschrift: "Werkbank: Knopf an der Datei schickt WAV an einen Ersatzdienst und legt die Notiz an",
  wbLeer: "Werkbank: ohne offene Notiz Leerzustand mit Knopf zu den Einstellungen",
  aufbau: "Einstellungen: Zeile „Settings layout“, Sprungmenü, Befehl „Open sidebar“",
  dktAus: "Diktat: ab Werk aus, Werkbank zeigt Hinweis statt Knöpfen; am Befehl „Start or stop dictation“ nichts",
  dktOhneDienst: "Diktat: ohne Dienst benannte Meldung, zurück in Ruhe",
  dktText: "Diktat: Fake-Mikrofon → Dienst → Text erscheint in der Vorschau",
  dktStopp: "Diktat: Beenden führt zurück in Ruhe, der Entwurf bleibt",
  dktEinfuegen: "Diktat: Einfügen schreibt den Entwurf hinter den Cursor",
  dktLesen: "Diktat: im Lesemodus wird nichts geschrieben, der Entwurf bleibt",
  dktPlatte: "Diktat: Befehl „Insert dictated text at cursor“ schreibt den Entwurf, er steht auf der Platte, der Text der Notiz bleibt",
  dktWechsel: "Diktat: Einfügen, während der Tab die Notiz wechselt, kostet weder das Diktat noch Text einer der beiden Notizen",
  dktNeuladen: "Diktat: ein nicht eingefügter Entwurf übersteht das Neuladen des Plugins",
  exportLink: "Export mit Link: der Link auf die WAV-Datei steht in der exportierten Notiz auf der Platte, der Text bleibt",
} as const;
/** Die neun Punkte, die einen Asset-Server brauchen (`--assets`). */
const ASSET_PUNKTE = [P.engineZeile, P.download, P.exportWav, P.stimmenwechsel, P.zweiteBereit, P.exportWav2, P.wbExport, P.wbAbbrechen, P.exportLink, P.entfernen] as const;
const DIKTAT_PUNKTE = [P.dktOhneDienst, P.dktText, P.dktStopp, P.dktEinfuegen, P.dktLesen] as const;
const PUNKTE = Object.values(P);
const NEUSTART = "Werkbank: nach einem Neustart der App steht die offene Ansicht wieder da und zeigt die aktive Notiz";

// Eigener Modus, eigene Soll-Liste: der Neustart selbst liegt außerhalb des Treibers.
const nachNeustart = parseArgs(process.argv.slice(2)).has("nach-neustart");
let bilanzBild = "";
const bilanz = createBilanz({ punkte: nachNeustart ? [NEUSTART] : PUNKTE });
const record = bilanz.record;

const VIEW_TYPE = "audio-interface-view";
/** Die Werkbank im DOM, als Renderer-Ausdruck. */
const WB = `app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)})[0]?.view.contentEl`;
const WB_NOTE = "_audio-interface-view.md";
const WB_LANG = "_audio-interface-lang.md";
const WB_AUDIO_NOTE = "_audio-interface-embed.md";
const AUSWAHL_SATZ = "Bitte hinterlassen Sie eine Nachricht.";
const AUSWAHL_BODY = `# Ansage\n\nGuten Tag, Sie erreichen die Mailbox. Wir rufen zurueck.\n\n${AUSWAHL_SATZ}\n`;

interface Wiedergabe { kind: string; paused?: boolean; total?: number }

const wiedergabe = (cdp: Cdp) =>
  cdp.evaluate<Wiedergabe>(`return app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.speaker.getState();`);
const stoppe = (cdp: Cdp) =>
  cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-stop"); return true;`);
const warteAufSprechen = (cdp: Cdp) =>
  pollUntil<Wiedergabe>(cdp, `const s = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.speaker.getState(); return s.kind === "speaking" ? s : null;`, 8000, 100);
const sicht = (selector: string) =>
  `[...(${WB})?.querySelectorAll(${JSON.stringify(selector)}) ?? []].find((e) => e.offsetParent !== null) ?? null`;
const start = (i: number) => `(${WB})?.querySelectorAll(".okit-playback-start")[${i}] ?? null`;
const aktiveNotiz = (cdp: Cdp, path: string, body: string, mode: "source" | "preview") => openNote(cdp, path, body, mode);
const oeffneWerkbank = async (cdp: Cdp) => {
  await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:open-view"); return true;`);
  await pollUntil<boolean>(cdp, `return (${WB})?.querySelector(".audio-interface-view") ? true : null;`, 5000, 100);
  // Eine ausfahrende Seitenleiste verfehlt das Klick-Ziel: erst weiter, wenn die Lage zweimal gleich ist.
  await pollUntil<boolean>(cdp, `const w = ${WB}; const a = w.getBoundingClientRect(); await new Promise((r) => setTimeout(r, 250)); const b = w.getBoundingClientRect(); return a.width > 0 && a.x === b.x && a.width === b.width ? true : null;`, 6000, 100);
};

/** Ribbon und Befehl, Wiedergabe, Auswahl, Stimme/Tempo, Export aus. Braucht weder Assets noch Dienst. */
async function pruefeWerkbank(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`app.workspace.detachLeavesOfType(${JSON.stringify(VIEW_TYPE)}); return true;`);
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  const ribbon = await klicke(cdp, `[...document.querySelectorAll(".side-dock-ribbon-action")].find((e) => /audio workbench|Audio-Werkbank/i.test(e.getAttribute("aria-label") ?? "")) ?? null`);
  const perRibbon = await pollUntil<boolean>(cdp, `const l = app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)}); return l.length === 1 && l[0].getRoot() === app.workspace.rightSplit && l[0].view.contentEl.offsetParent !== null ? true : null;`, 5000, 100);
  await cdp.evaluate(`app.workspace.detachLeavesOfType(${JSON.stringify(VIEW_TYPE)}); app.workspace.rightSplit.collapse(); return true;`);
  await oeffneWerkbank(cdp);
  await oeffneWerkbank(cdp);
  const perBefehl = await cdp.evaluate<{ blaetter: number; sichtbar: boolean }>(`const l = app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)}); return { blaetter: l.length, sichtbar: l[0]?.view.contentEl.offsetParent !== null };`);
  record(P.wbOeffnen, ribbon.ok && !!perRibbon && perBefehl.blaetter === 1 && perBefehl.sichtbar, `Ribbon: ${ribbon.art}, offen=${!!perRibbon}; Befehl zweimal: ${perBefehl.blaetter} Blatt, sichtbar=${perBefehl.sichtbar}`);

  // Das frische Blatt ist das aktive: der Befehl muss die Notiz daneben trotzdem finden.
  await cdp.evaluate(`app.workspace.detachLeavesOfType(${JSON.stringify(VIEW_TYPE)}); return true;`);
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  await oeffneWerkbank(cdp);
  const aktiv = await cdp.evaluate<string>(`return app.workspace.activeLeaf?.view.getViewType() ?? "";`);
  await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-note"); return true;`);
  const perCmd = await warteAufSprechen(cdp);
  await stoppe(cdp);
  record(P.wbBefehle, aktiv === VIEW_TYPE && !!perCmd, `aktive Ansicht „${aktiv}“, Befehl „Notiz vorlesen“: ${perCmd ? `${perCmd.total} Teile` : "es spricht nichts"}`);

  // Wiedergabe aus der Ansicht, mit echten Klicks.
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  const k1 = await klicke(cdp, start(0));
  const laeuft = await warteAufSprechen(cdp);
  const anzeige = await cdp.evaluate<{ status: string; abschnitt: string; leiste: string }>(`
    const w = ${WB};
    return { status: w.querySelector(".okit-playback-status")?.textContent ?? "", abschnitt: w.querySelector(".okit-playback-section")?.textContent ?? "", leiste: document.querySelector(".audio-interface-status:not(.is-hidden)")?.textContent ?? "" };`);
  const k2 = await klicke(cdp, sicht(".okit-playback-pause"));
  const pausiert = await pollUntil<string>(cdp, `const b = (${WB}).querySelector(".okit-playback-pause"); return b.getAttribute("aria-pressed") === "true" ? (${WB}).querySelector(".okit-playback-status").textContent : null;`, 4000, 100);
  const k3 = await klicke(cdp, sicht(".okit-playback-stop"));
  const ruhe = await pollUntil<string>(cdp, `const s = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.speaker.getState(); return s.kind === "idle" && (${WB}).querySelector(".okit-playback-stop").disabled ? (${WB}).querySelector(".okit-playback-status").textContent : null;`, 4000, 100);
  record(P.wbWiedergabe, k1.ok && !!laeuft && /\d/.test(anzeige.abschnitt) && anzeige.leiste !== "" && k2.ok && !!pausiert && k3.ok && !!ruhe,
    `läuft „${anzeige.status}“ „${anzeige.abschnitt}“ (Leiste „${anzeige.leiste}“, ${laeuft?.total ?? "-"} Teile) → „${pausiert ?? "-"}“ → „${ruhe ?? "-"}“`);

  // Auswahl: der Klick landet in der Seitenleiste, gelesen werden soll die Markierung der Notiz.
  await aktiveNotiz(cdp, WB_NOTE, AUSWAHL_BODY, "source");
  await cdp.evaluate(`
    const v = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view;
    const zeile = v.editor.getValue().split("\\n").findIndex((z) => z === ${JSON.stringify(AUSWAHL_SATZ)});
    v.editor.focus(); v.editor.setSelection({ line: zeile, ch: 0 }, { line: zeile, ch: ${AUSWAHL_SATZ.length} }); return true;`);
  const k4 = await klicke(cdp, start(1));
  const teil = await warteAufSprechen(cdp);
  await stoppe(cdp);
  record(P.wbAuswahl, k4.ok && teil?.total === 1, `Klick ${k4.art}, ${teil?.total ?? "-"} Teil(e); die ganze Notiz hat mehr`);

  await aktiveNotiz(cdp, WB_NOTE, AUSWAHL_BODY, "preview");
  const markiert = await pollUntil<string>(cdp, `
    const v = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view;
    const p = [...v.contentEl.querySelectorAll(".markdown-preview-view p")].find((e) => e.textContent.trim() === ${JSON.stringify(AUSWAHL_SATZ)});
    if (!p) return null;
    const r = document.createRange(); r.selectNodeContents(p); const s = document.getSelection(); s.removeAllRanges(); s.addRange(r);
    return v.getMode() === "preview" ? s.toString() : null;`, 6000, 200);
  const k5 = await klicke(cdp, start(1));
  const teil2 = await warteAufSprechen(cdp);
  await stoppe(cdp);
  record(P.wbLesemodus, !!markiert && k5.ok && teil2?.total === 1, `markiert „${markiert ?? "-"}“, Klick ${k5.art}, ${teil2?.total ?? "-"} Teil(e)`);

  // Stimme und Tempo: Ansicht → Einstellungen und zurück.
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  const werte = await cdp.evaluate<{ gewaehlt: string; stimme: string; tempo: number; ansichtTempo: string; ansichtStimme: string; stimmen: number }>(`
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller;
    const warte = () => new Promise((r) => setTimeout(r, 500));
    const vorher = { uri: p.settings.speakVoiceUri, rate: p.settings.speakRate };
    const select = (${WB}).querySelector(".okit-playback-voice");
    const range = (${WB}).querySelector(".okit-playback-rate");
    const gewaehlt = select.options[1]?.value ?? "";
    select.value = gewaehlt; select.dispatchEvent(new Event("change"));
    range.value = "1.5"; range.dispatchEvent(new Event("change"));
    await warte();
    const stimme = p.settings.speakVoiceUri, tempo = p.settings.speakRate;
    app.setting.open(); app.setting.openTabById(${JSON.stringify(PLUGIN_ID)}); await warte();
    const tab = app.setting.activeTab;
    await tab.setControlValue("speakRate", 0.8); await tab.setControlValue("speakVoiceUri", ""); await warte();
    const ergebnis = { gewaehlt, stimme, tempo, ansichtTempo: (${WB}).querySelector(".okit-playback-rate").value, ansichtStimme: (${WB}).querySelector(".okit-playback-voice").value, stimmen: select.options.length };
    await tab.setControlValue("speakRate", vorher.rate); await tab.setControlValue("speakVoiceUri", vorher.uri);
    return ergebnis;`);
  await schliesseEinstellungen(cdp);
  record(P.wbWerte, werte.gewaehlt !== "" && werte.stimme === werte.gewaehlt && werte.tempo === 1.5 && werte.ansichtTempo === "0.8" && werte.ansichtStimme === "",
    `${werte.stimmen} Einträge; Ansicht → Einstellung: Stimme übernommen=${werte.stimme === werte.gewaehlt}, Tempo ${werte.tempo}; Einstellung → Ansicht: Tempo ${werte.ansichtTempo}, Stimme „${werte.ansichtStimme}“`);

  // Export aus (Ausgangszustand): Hinweis und Weg in die Einstellungen.
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  const hinweis = await cdp.evaluate<string>(`return (${sicht(".audio-interface-export-hint")})?.textContent ?? "";`);
  const startsWeg = await cdp.evaluate<boolean>(`return (${sicht(".audio-interface-export-start")}) === null;`);
  const k6 = await klicke(cdp, sicht(".audio-interface-export-hint button"));
  const tabId = await pollUntil<string>(cdp, `return app.setting.activeTab?.id ?? null;`, 5000, 200);
  await schliesseEinstellungen(cdp);
  record(P.wbExportAus, hinweis !== "" && startsWeg && k6.ok && tabId === PLUGIN_ID, `Hinweis „${hinweis}“, Starts verborgen=${startsWeg}, Klick ${k6.art} → Tab „${tabId ?? "-"}“`);
}

/** Der Befehl läuft zu sechs Zeitpunkten, während derselbe Tab von A nach B wechselt; B lädt künstlich langsam (400 ms), A hat ungesicherten Text. Danach steht das Diktat genau einmal in einer Notiz auf der Platte, oder der Entwurf hält es und ein Fenster sagt es. */
async function pruefeDiktatBeimWechsel(cdp: Cdp, plugin: string): Promise<void> {
  const A = "_audio-interface-switch-a.md", B = "_audio-interface-switch-b.md";
  const wann = [0, 10, 40, 120, 300, 600];
  const laeufe: { nach: number; mitten: boolean; lief: boolean; inA: number; inB: number; entwurf: boolean; gesagt: boolean; textA: boolean; textB: boolean }[] = [];
  for (const nach of wann) {
    await aktiveNotiz(cdp, B, "Text von B\n", "source");
    await aktiveNotiz(cdp, A, "Text von A\n", "source");
    laeufe.push(await cdp.evaluate(`
      const c = ${plugin}; const warte = (ms) => new Promise((r) => setTimeout(r, ms));
      const blatt = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${JSON.stringify(A)});
      const b = app.vault.getAbstractFileByPath(${JSON.stringify(B)});
      const lies = app.vault.read, gemerkt = app.vault.cachedRead;
      app.vault.read = async function (f) { if (f === b) await warte(400); return await lies.call(this, f); };
      app.vault.cachedRead = async function (f) { if (f === b) await warte(400); return await gemerkt.call(this, f); };
      try {
        app.workspace.setActiveLeaf(blatt, { focus: true });
        blatt.view.editor.replaceRange("getippt ", { line: 0, ch: 0 });
        c.dictationDraft = "Diktatprobe"; c.emit();
        const wechsel = blatt.openFile(b);
        await warte(${nach});
        const mitten = blatt.view.editor?.getValue() !== "Text von B\\n";
        const lief = app.commands.executeCommandById("${PLUGIN_ID}:insert-dictation");
        await wechsel; await warte(3500);
        const zahl = (x) => x.split("Diktatprobe").length - 1;
        const a = await app.vault.adapter.read(${JSON.stringify(A)}), bText = await app.vault.adapter.read(${JSON.stringify(B)});
        const fenster = [...document.querySelectorAll(".modal")].map((m) => m.textContent).join(" "), meldungen = [...document.querySelectorAll(".notice")].map((n) => n.textContent).join(" ");
        return { nach: ${nach}, mitten, lief, inA: zahl(a), inB: zahl(bText), entwurf: c.dictationDraft === "Diktatprobe", gesagt: /Nothing was inserted/.test(fenster + meldungen), textA: a.includes("getippt ") && a.includes("Text von A"), textB: bText.includes("Text von B") };
      } finally {
        app.vault.read = lies; app.vault.cachedRead = gemerkt;
        c.dictationDraft = ""; c.emit();
        for (const x of document.querySelectorAll(".modal-close-button")) x.click();
        for (const n of document.querySelectorAll(".notice")) n.remove();
      }`));
  }
  const kurz = laeufe.map((l) => `${l.nach} ms${l.mitten ? " (mitten im Wechsel)" : ""}: ${l.inA > 0 ? "in A" : l.inB > 0 ? "in B" : l.entwurf ? "im Entwurf" : "WEG"}${l.gesagt ? ", gesagt" : ""}${l.textA && l.textB ? "" : ", NOTIZTEXT FEHLT"}`).join(" · ");
  if (!laeufe.some((l) => l.mitten && l.lief)) { bilanz.skipped(P.dktWechsel, `kein Lauf traf den Wechsel: ${kurz}`); return; }
  record(P.dktWechsel, laeufe.every((l) => l.textA && l.textB && l.inA + l.inB + (l.entwurf ? 1 : 0) === 1 && (!l.entwurf || !l.lief || l.gesagt)), kurz);
}

/** Spricht die exportierte Datei? Länge und Abtastrate wären auch bei Stille richtig: gemessen werden der Anteil lauter 50-ms-Stücke und das Abspielen bis zum Ende (stummgeschaltet). */
async function hoerprobe(cdp: Cdp, pfad: string): Promise<{ ok: boolean; text: string }> {
  const r = await cdp.evaluate<{ pegel: number; laut: number; dauer: number; gespielt: number; ende: boolean } | null>(`
    const f = app.vault.getAbstractFileByPath(${JSON.stringify(pfad)}); if (!f) return null;
    const ton = await new OfflineAudioContext(1, 8000, 8000).decodeAudioData(await app.vault.readBinary(f));
    const x = ton.getChannelData(0), n = Math.round(ton.sampleRate / 20); let laut = 0, stuecke = 0, summe = 0;
    for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += x[k] * x[k]; summe += s; stuecke++; if (Math.sqrt(s / n) > 0.01) laut++; }
    const a = new Audio(app.vault.getResourcePath(f)); a.muted = true;
    const ende = await new Promise((fertig) => { a.onended = () => fertig(true); a.onerror = () => fertig(false); setTimeout(() => fertig(false), ton.duration * 1000 + 6000); a.play().catch(() => fertig(false)); });
    return { pegel: Math.sqrt(summe / Math.max(1, stuecke * n)), laut: laut / Math.max(1, stuecke), dauer: ton.duration, gespielt: a.currentTime, ende };`);
  if (r === null) return { ok: false, text: "keine Datei zum Anhören" };
  return { ok: r.laut > 0.3 && r.ende && r.gespielt > r.dauer - 0.3, text: `Pegel ${r.pegel.toFixed(3)}, ${Math.round(r.laut * 100)} % der Zeit hörbar, abgespielt ${r.gespielt.toFixed(1)} von ${r.dauer.toFixed(1)} s, Ende erreicht: ${r.ende}` };
}

/** Live-Diktat. Ohne `--dictation-port` (Dienst mit Fake-Engine, Zweitinstanz mit Fake-Mikrofon) nur der Aus-Zustand. */
async function pruefeDiktat(cdp: Cdp, port: number | null): Promise<void> {
  const PLUGIN = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller`;
  const NOTE = "_audio-interface-dictation.md";
  const zustandVon = () => cdp.evaluate<{ status: string; draft: string }>(`const c = ${PLUGIN}; return { status: c.dictation.status, draft: c.dictationDraft };`);
  const taste = (cls: string) => klicke(cdp, sicht(cls));
  const einst = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
  const zeilen = (await alleZeilen(einst.sicht)).flatMap((b) => b.zeilen).join(" | ");
  const sprung = await einst.sicht.evaluate<number>(`return ${sichtbare(".okit-overview-jump, .okit-overview-jump button, [class*='okit-overview-jump']")}.length;`);
  await schliesseEinstellungen(cdp);
  const befehl = await cdp.evaluate<string>(`return app.commands.commands["${PLUGIN_ID}:open-view"]?.name ?? "";`);
  record(P.aufbau, /Settings layout/.test(zeilen) && sprung > 0 && /sidebar/i.test(befehl), `Zeile=${/Settings layout/.test(zeilen)}, Sprungelemente=${sprung}, Befehl „${befehl}“`);

  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.dictationEnabled = false; await c.saveSettings(); return true;`);
  await reloadPlugin(cdp);
  await aktiveNotiz(cdp, NOTE, "abc", "source");
  await oeffneWerkbank(cdp);
  const aus = await cdp.evaluate<{ hinweis: string; knoepfe: boolean; befehl: boolean }>(`return { hinweis: (${sicht(".audio-interface-dictation-hint")})?.textContent ?? "", knoepfe: (${sicht(".audio-interface-dictation-start")}) !== null, befehl: app.commands.commands["${PLUGIN_ID}:toggle-dictation"].checkCallback(true) === true };`);
  record(P.dktAus, /turned off/i.test(aus.hinweis) && !aus.knoepfe && !aus.befehl, `Hinweis „${aus.hinweis}“, Start-Knopf=${aus.knoepfe}, Befehl=${aus.befehl}`);
  // Braucht weder Dienst noch Mikrofon: der Entwurf wird gesetzt, eingefügt wird über den echten Befehl, gelesen die Datei.
  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.dictationEnabled = true; await c.saveSettings(); return true;`);
  await aktiveNotiz(cdp, NOTE, "Anfang MARKE Ende\n", "source");
  const befehlLief = await cdp.evaluate<boolean>(`
    const c = ${PLUGIN}; const v = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${JSON.stringify(NOTE)}).view;
    v.editor.focus(); v.editor.setSelection({ line: 0, ch: 7 }, { line: 0, ch: 12 });
    c.dictationDraft = "Diktatprobe"; c.emit();
    return app.commands.executeCommandById("${PLUGIN_ID}:insert-dictation");`);
  const platte = await pollUntil<string>(cdp, `const x = await app.vault.adapter.read(${JSON.stringify(NOTE)}); return x.includes("Diktatprobe") ? x : null;`, 10_000, 200);
  const rest = (await zustandVon()).draft;
  record(P.dktPlatte, befehlLief && /^Anfang MARKE ?Diktatprobe ?Ende\n?$/.test(platte ?? "") && rest === "", `Befehl ${befehlLief}, Datei „${(platte ?? "ohne Diktat").trim()}“, Entwurf danach „${rest}“`);
  await pruefeDiktatBeimWechsel(cdp, PLUGIN);
  // Der Punkt davor lässt den Dialog mit dem nicht eingefügten Text stehen: wegklicken wie ein Nutzer, sonst liegt er über dem „Start“-Knopf.
  const zu = await pollUntil<boolean>(cdp, `const m = [...document.querySelectorAll(".modal-container")]; if (m.length === 0) return true; for (const x of m) (x.querySelector(".modal-close-button") ?? x.querySelector("button"))?.click(); return null;`, 10_000, 300);
  if (!zu) console.log("  Ein Dialog ließ sich nach dem Wechsel-Punkt nicht schließen");
  await cdp.evaluate(`const c = ${PLUGIN}; c.dictationDraft = ""; c.settings.dictationEnabled = false; await c.saveSettings(); c.emit(); return true;`);
  if (port === null) {
    for (const name of DIKTAT_PUNKTE) bilanz.skipped(name, "kein --dictation-port (Dienst mit Fake-Engine und Fake-Mikrofon nötig)");
    return;
  }

  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.dictationEnabled = true; c.settings.transcribeServiceUrl = "http://127.0.0.1:1"; await c.saveSettings(); c.emit(); return true;`);
  await oeffneWerkbank(cdp);
  await clearNotices(cdp);
  await taste(".audio-interface-dictation-start");
  const meldung = await pollUntil<string>(cdp, `const n = [...document.querySelectorAll(".notice")].map((e) => e.textContent).join(" "); return /dictation/i.test(n) ? n : null;`, 8000, 200);
  const danach = await zustandVon();
  record(P.dktOhneDienst, !!meldung && danach.status === "idle", `Meldung „${meldung ?? "-"}“, Status ${danach.status}`);

  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.transcribeServiceUrl = "http://127.0.0.1:${port}"; await c.saveSettings(); return true;`);
  await aktiveNotiz(cdp, NOTE, "abc", "source");
  await oeffneWerkbank(cdp);
  await clearNotices(cdp);
  await taste(".audio-interface-dictation-start");
  const text = await pollUntil<string>(cdp, `const t = (${sicht(".audio-interface-draft")})?.value ?? ""; return t.includes("Diktattest") ? t : null;`, 60_000, 300);
  const zustandText = await cdp.evaluate<string>(`return (${sicht(".audio-interface-dictation-status")})?.textContent ?? "";`);
  const leiste = await cdp.evaluate<string>(`return [...document.querySelectorAll(".status-bar-item")].map((e) => e.textContent.trim()).filter((t) => /dictat|diktat/i.test(t)).join(" | ");`);
  console.log(`  Statusleiste während des Diktats: „${leiste}“`);
  const bild = bilanzBild;
  if (bild !== "") await capture(cdp).then((png) => { writeFileSync(join(bild, "dictation.png"), png); }).catch((e: unknown) => { console.log(`Bild: ${String(e)}`); });
  record(P.dktText, !!text && leiste !== "", `Vorschau „${text ?? "-"}“, Zustandszeile „${zustandText}“, Statusleiste „${leiste}“`);
  await taste(".audio-interface-dictation-stop");
  const ruhe = await pollUntil<boolean>(cdp, `return ${PLUGIN}.dictation.status === "idle" ? true : null;`, 20_000, 200);
  const entwurf = (await zustandVon()).draft;
  record(P.dktStopp, !!ruhe && entwurf.includes("Diktattest"), `Ruhe=${!!ruhe}, Entwurf „${entwurf.slice(0, 80)}“`);

  await cdp.evaluate(`const v = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${JSON.stringify(NOTE)}).view; v.editor.setCursor({ line: 0, ch: 3 }); return true;`);
  await taste(".audio-interface-dictation-insert");
  const inhalt = await pollUntil<string>(cdp, `const v = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${JSON.stringify(NOTE)}).view; const t = v.editor.getValue(); return t.includes("Diktattest") ? t : null;`, 5000, 200);
  record(P.dktEinfuegen, !!inhalt && inhalt.startsWith("abc ") && (await zustandVon()).draft === "", `Notiz „${(inhalt ?? "-").slice(0, 80)}“`);

  await aktiveNotiz(cdp, NOTE, "nur lesen", "preview");
  await oeffneWerkbank(cdp);
  await cdp.evaluate(`const c = ${PLUGIN}; c.dictationDraft = "bleibt"; c.emit(); return true;`);
  await clearNotices(cdp);
  await taste(".audio-interface-dictation-insert");
  const nachLesen = await cdp.evaluate<{ datei: string; draft: string }>(`await new Promise((r) => setTimeout(r, 800)); return { datei: await app.vault.adapter.read(${JSON.stringify(NOTE)}), draft: ${PLUGIN}.dictationDraft };`);
  record(P.dktLesen, nachLesen.datei.trim() === "nur lesen" && nachLesen.draft === "bleibt", `Datei „${nachLesen.datei.trim()}“, Entwurf „${nachLesen.draft}“`);
  await cdp.evaluate(`const c = ${PLUGIN}; c.dictationDraft = ""; c.settings.dictationEnabled = false; c.settings.transcribeServiceUrl = "http://127.0.0.1:8765"; await c.saveSettings(); c.emit(); return true;`);
}

/** Entwurf und offene Werkbank über ein Neuladen des Plugins (das geschieht bei jedem Update). Gelesen wird das Feld der Ansicht: eine Werkbank, die nach dem
 *  Neuladen noch am alten Controller hängt, zeigt den zweiten Wert nicht. Läuft zuletzt, damit der Neustart des Plugins keine anderen Punkte verstellt. */
async function pruefeDiktatNeuladen(cdp: Cdp): Promise<void> {
  const PLUGIN = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller`;
  const feld = () => cdp.evaluate<string>(`return (${sicht(".audio-interface-draft")})?.value ?? "-";`);
  const setze = (text: string) => cdp.evaluate(`const c = ${PLUGIN}; c.dictationDraft = ${JSON.stringify(text)}; c.emit(); return true;`);
  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.dictationEnabled = true; await c.saveSettings(); c.emit(); return true;`);
  await aktiveNotiz(cdp, "_audio-interface-dictation.md", "abc", "source");
  await oeffneWerkbank(cdp);
  await setze("Neuladeprobe");
  await reloadPlugin(cdp);
  const gehalten = await cdp.evaluate<string>(`return ${PLUGIN}.dictationDraft;`);
  const gezeigt = await feld();
  await setze("Nachprobe");
  const danach = await feld();
  record(P.dktNeuladen, gehalten === "Neuladeprobe" && gezeigt === "Neuladeprobe" && danach === "Nachprobe", `Entwurf nach dem Neuladen „${gehalten}“, Feld „${gezeigt}“, nach neuem Wert „${danach}“`);
  await cdp.evaluate(`const c = ${PLUGIN}; c.dictationDraft = ""; c.settings.dictationEnabled = false; await c.saveSettings(); c.emit(); return true;`);
}

/** Die Unterseiten der Einstellungen, englisch und deutsch (strings.ts `settings.*.heading`). */
const BEREICH = {
  export: ["Voice-over & export", "Vertonen & Export"],
  umschrift: ["Transcribe (speech to text)", "Umschrift (Sprache zu Text)"],
} as const;
/** Sichtbare Elemente der offenen Einstellungs-Seite; läuft im Dokument der Einstellungen (`e.sicht`). */
const sichtbare = (selektor: string) => `[...document.querySelectorAll(".vertical-tab-content ${selektor}")].filter((x) => x.getClientRects().length > 0)`;
/** Wie der Nutzer über den Pfad des Tabs setzen, dann dem Neuzeichnen Zeit geben. */
const setze = (cdp: Cdp, key: string, value: unknown) =>
  cdp.evaluate(`await app.setting.activeTab.setControlValue(${JSON.stringify(key)}, ${JSON.stringify(value)}); await new Promise((r) => setTimeout(r, 900)); return true;`);
const knoepfeDerSeite = (e: PluginEinstellungen) => e.sicht.evaluate<string>(`return ${sichtbare("button")}.map((b) => b.textContent.trim()).join(" | ");`);
const klickeDownload = (e: PluginEinstellungen) =>
  e.sicht.evaluate<boolean>(`const btn = ${sichtbare("button")}.find((b) => /Herunterladen|Laden|Download/.test(b.textContent)); if (!btn) return false; btn.click(); return true;`);
const warteAufBereit = (e: PluginEinstellungen) =>
  pollUntil<string>(e.sicht, `const st = document.querySelector(".vertical-tab-content .okit-model-row .okit-model-row-info"); return st && /Bereit|Ready/.test(st.textContent) ? st.textContent : null;`, 180_000, 1000);

/** Export aus der Ansicht, fertig und abgebrochen. Setzt eine bereite Stimme voraus. */
async function pruefeWerkbankExport(cdp: Cdp, body: string): Promise<void> {
  await aktiveNotiz(cdp, WB_NOTE, body, "source");
  await oeffneWerkbank(cdp);
  await clearNotices(cdp);
  // Jeder Zustand der Lauf-Zeile wird mitgeschrieben: ein kurzer Export ist zwischen zwei Abfragen vorbei.
  await cdp.evaluate(`
    const w = ${WB}; window.__aiLauf = new Set();
    window.__aiBeob?.disconnect();
    window.__aiBeob = new MutationObserver(() => { const r = w.querySelector(".audio-interface-run"); if (r && r.offsetParent !== null) window.__aiLauf.add(r.querySelector(".audio-interface-run-status").textContent + "|" + r.querySelector(".audio-interface-count").textContent); });
    window.__aiBeob.observe(w, { subtree: true, childList: true, characterData: true, attributes: true });
    return true;`);
  const k = await klicke(cdp, sicht(".audio-interface-export-start"));
  const fertig = await pollUntil<{ klasse: string; text: string }>(cdp, `const o = ${sicht(".audio-interface-outcome")}; return o && o.textContent.includes("_audio-interface-view") ? { klasse: o.className, text: o.textContent } : null;`, 120_000, 300);
  const spur = await cdp.evaluate<string[]>(`window.__aiBeob.disconnect(); return [...window.__aiLauf];`);
  const datei = await cdp.evaluate<number>(`const f = app.vault.getAbstractFileByPath("_audio-interface-view.wav"); return f ? f.stat.size : 0;`);
  record(P.wbExport, k.ok && !!fertig && /is-ok/.test(fertig.klasse) && fertig.text.includes("_audio-interface-view.wav") && datei > 1000 && spur.length > 0,
    `Klick ${k.art}, „${fertig?.text ?? "kein Ergebnis"}“, ${datei} B, Lauf-Zeile: ${spur.slice(0, 4).join(" · ") || "(nie sichtbar)"}`);

  const lang = Array.from({ length: 60 }, (_, i) => `Satz ${i + 1}: Guten Tag, Sie erreichen die Mailbox der Beispiel GmbH, bitte hinterlassen Sie eine Nachricht.`).join("\n\n");
  await aktiveNotiz(cdp, WB_LANG, lang, "source");
  await clearNotices(cdp);
  const k1 = await klicke(cdp, sicht(".audio-interface-export-start"));
  const stand = await pollUntil<string>(cdp, `const r = ${sicht(".audio-interface-run")}; if (!r) return null; const z = r.querySelector(".audio-interface-count").textContent; return /^[1-9]/.test(z) && !r.querySelector(".audio-interface-cancel").disabled ? z : null;`, 60_000, 100);
  const k2 = await klicke(cdp, sicht(".audio-interface-cancel"));
  const abbruch = await pollUntil<{ klasse: string; text: string }>(cdp, `const o = ${sicht(".audio-interface-outcome")}; return o && (${sicht(".audio-interface-run")}) === null ? { klasse: o.className, text: o.textContent } : null;`, 30_000, 200);
  const rest = await cdp.evaluate<boolean>(`return app.vault.getAbstractFileByPath("_audio-interface-lang.wav") !== null;`);
  record(P.wbAbbrechen, k1.ok && !!stand && k2.ok && !!abbruch && /is-warning/.test(abbruch.klasse) && !rest, `bei „${stand ?? "-"}“ abgebrochen → „${abbruch?.text ?? "-"}“, Datei da=${rest}`);
}

/** Export mit eingeschaltetem Link: gelesen wird die Notiz auf der Platte. Setzt eine bereite Stimme voraus. */
async function pruefeExportLink(cdp: Cdp, body: string): Promise<void> {
  const NOTE = "_audio-interface-link.md";
  const PLUGIN = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller`;
  await aktiveNotiz(cdp, NOTE, body, "source");
  await clearNotices(cdp);
  const lief = await cdp.evaluate<boolean>(`
    const c = ${PLUGIN}; c.settings.exportInsertLink = true; await c.saveSettings();
    const v = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${JSON.stringify(NOTE)}).view;
    v.editor.focus(); v.editor.setCursor({ line: v.editor.lineCount() - 1, ch: 0 });
    return app.commands.executeCommandById("${PLUGIN_ID}:export-note-wav");`);
  const platte = await pollUntil<string>(cdp, `const x = await app.vault.adapter.read(${JSON.stringify(NOTE)}); return x.includes(".wav]]") ? x : null;`, 120_000, 500);
  const link = /!\[\[([^\]|]+\.wav)\]\]/.exec(platte ?? "")?.[1] ?? null;
  const da = link !== null && (await cdp.evaluate<boolean>(`return app.metadataCache.getFirstLinkpathDest(${JSON.stringify(link)}, ${JSON.stringify(NOTE)}) !== null;`));
  const ohneLink = (platte ?? "").replace(/!\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim();
  record(P.exportLink, lief && da && ohneLink === body.replace(/\s+/g, " ").trim(), `Befehl ${lief}, Link „${link ?? "-"}“ zeigt auf eine Datei: ${da}, Text der Notiz unverändert: ${ohneLink === body.replace(/\s+/g, " ").trim()}; ${await notices(cdp)}`);
  await cdp.evaluate(`const c = ${PLUGIN}; c.settings.exportInsertLink = false; await c.saveSettings(); return true;`);
}

/** Transkribier-Liste, Knopf gegen einen Ersatzdienst, Leerzustand. */
async function pruefeWerkbankUmschrift(cdp: Cdp, stubPort: number | null): Promise<void> {
  await cdp.evaluate(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller; p.settings.transcribeEnabled = true; p.settings.transcribeBackend = "local"; await p.saveSettings(); return true;`);
  await reloadPlugin(cdp);
  await aktiveNotiz(cdp, WB_AUDIO_NOTE, `# Aufnahme\n\n![[${PROBE_AUDIO}]]\n`, "source");
  await oeffneWerkbank(cdp);
  const knoepfe = `[...(${WB}).querySelectorAll(".audio-interface-transcribe-btn")].map((b) => b.getAttribute("aria-label"))`;
  const eins = await pollUntil<string[]>(cdp, `const l = ${knoepfe}; return l.length === 1 ? l : null;`, 6000, 200);
  await cdp.evaluate(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(WB_AUDIO_NOTE)}); await app.vault.modify(f, "# Aufnahme\\n\\nkeine mehr\\n"); return true;`);
  const keiner = await pollUntil<string>(cdp, `const h = ${sicht(".audio-interface-transcribe-hint")}; return (${knoepfe}).length === 0 && h ? h.textContent : null;`, 6000, 200);
  await cdp.evaluate(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(WB_AUDIO_NOTE)}); await app.vault.modify(f, "# Aufnahme\\n\\n![[" + ${JSON.stringify(PROBE_AUDIO)} + "]]\\n"); return true;`);
  const wieder = await pollUntil<boolean>(cdp, `return (${knoepfe}).length === 1 ? true : null;`, 6000, 200);
  await aktiveNotiz(cdp, WB_NOTE, SMOKE_BODY, "source");
  const andere = await pollUntil<string>(cdp, `return (${knoepfe}).length === 0 ? (${WB}).querySelector(".audio-interface-note").textContent : null;`, 6000, 200);
  record(P.wbListe, !!eins && !!keiner && !!wieder && !!andere, `1 Einbettung: ${eins?.join(", ") ?? "-"}; entfernt: „${keiner ?? "-"}“; wieder da=${!!wieder}; anderer Notizwechsel: „${andere ?? "-"}“`);

  if (stubPort === null) {
    bilanz.skipped(P.wbUmschrift, "kein --stub-port (Port für den Ersatzdienst, den der Treiber selbst startet)");
  } else {
    const empfangen: string[] = [];
    const stub = createServer((req, res) => {
      const teile: Buffer[] = [];
      req.on("data", (d: Buffer) => teile.push(d));
      req.on("end", () => {
        res.setHeader("Content-Type", "application/json");
        if (req.url === "/health") return void res.end(JSON.stringify({ zustand: "bereit", engines_geladen: ["ersatz"] }));
        const b = Buffer.concat(teile);
        empfangen.push(`${req.method} ${req.url} ${b.subarray(0, 4).toString("ascii")} ${b.length > 28 ? b.readUInt32LE(24) : 0} Hz ${b.length} B`);
        // Eine Sekunde Rechenzeit, damit der beschäftigte Knopf messbar ist.
        setTimeout(() => res.end(JSON.stringify({ text: "erfundene Zeile vom Ersatzdienst", audio_s: 1, dauer_s: 1, rtf: 1 })), 1000);
      });
    });
    await new Promise<void>((ok, nein) => { stub.once("error", nein); stub.listen(stubPort, "127.0.0.1", () => ok()); });
    try {
      await cdp.evaluate(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller; p.settings.transcribeServiceUrl = ${JSON.stringify(`http://127.0.0.1:${stubPort}`)}; await p.saveSettings(); return true;`);
      // Mit --service hat der Punkt „Echte Umschrift“ die Notiz schon angelegt; stehen gelassen liest dieser Punkt sie statt der neuen.
      await cdp.evaluate(`const alt = app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_NOTE)}); if (alt) await app.vault.delete(alt); return true;`);
      await aktiveNotiz(cdp, WB_AUDIO_NOTE, `# Aufnahme\n\n![[${PROBE_AUDIO}]]\n`, "source");
      await pollUntil<boolean>(cdp, `return (${knoepfe}).length === 1 ? true : null;`, 6000, 200);
      await clearNotices(cdp);
      const k = await klicke(cdp, sicht(".audio-interface-transcribe-btn"));
      const busy = await pollUntil<string>(cdp, `const b = (${WB}).querySelector(".audio-interface-transcribe-btn"); return b?.getAttribute("aria-disabled") === "true" ? b.textContent : null;`, 3000, 50);
      const notiz = await pollUntil<string>(cdp, `const f = app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_NOTE)}); return f ? await app.vault.read(f) : null;`, 20_000, 300);
      const frei = await pollUntil<boolean>(cdp, `const b = (${WB}).querySelector(".audio-interface-transcribe-btn"); return !b || b.getAttribute("aria-disabled") === "false" ? true : null;`, 5000, 200);
      record(P.wbUmschrift, k.ok && !!busy && !!notiz && notiz.includes(`![[${PROBE_AUDIO}]]`) && notiz.includes("erfundene Zeile") && empfangen.length === 1 && /POST \/transcribe RIFF 16000 Hz/.test(empfangen[0] ?? "") && !!frei,
        `Dienst bekam: ${empfangen.join("; ") || "(nichts)"}; Knopf währenddessen „${busy ?? "-"}“; Notiz „${(notiz ?? "keine").replace(/\n/g, " ").slice(0, 80)}“`);
    } finally {
      stub.closeAllConnections();
      stub.close();
    }
  }

  await cdp.evaluate(`app.workspace.iterateRootLeaves((l) => { setTimeout(() => l.detach(), 0); }); return true;`);
  const leer = await pollUntil<{ text: string; ctas: number }>(cdp, `const e = ${sicht(".audio-interface-empty")}; return e && (${sicht(".audio-interface-body")}) === null ? { text: e.textContent, ctas: e.querySelectorAll(".mod-cta").length } : null;`, 6000, 200);
  const k = await klicke(cdp, sicht(".audio-interface-empty .mod-cta"));
  const tabId = await pollUntil<string>(cdp, `return app.setting.activeTab?.id ?? null;`, 5000, 200);
  await schliesseEinstellungen(cdp);
  record(P.wbLeer, !!leer && leer.ctas === 1 && k.ok && tabId === PLUGIN_ID, `„${leer?.text ?? "-"}“, ${leer?.ctas ?? 0} Primärknopf, Klick ${k.art} → Tab „${tabId ?? "-"}“`);
}

/** `--nach-neustart`: nichts anlegen, nur lesen, was nach dem Start da ist. */
async function pruefeNeustart(cdp: Cdp): Promise<void> {
  const da = await pollUntil<{ blaetter: number; notiz: string; fehlt: number }>(cdp, `
    const l = app.workspace.getLeavesOfType(${JSON.stringify(VIEW_TYPE)});
    const w = l[0]?.view.contentEl; if (!w) return null;
    if (l[0].isDeferred) { await app.workspace.revealLeaf(l[0]); return null; }
    const n = w.querySelector(".audio-interface-note")?.textContent ?? "";
    return n ? { blaetter: l.length, notiz: n, fehlt: [".audio-interface-playback", ".audio-interface-starts", ".audio-interface-list"].filter((s) => !w.querySelector(s)).length } : null;`, 15_000, 300);
  record(NEUSTART, !!da && da.blaetter === 1 && da.fehlt === 0, da ? `${da.blaetter} Blatt, „${da.notiz}“, fehlende Bereiche ${da.fehlt}` : "keine Ansicht nach dem Start");
}

/** Alle sichtbaren Notice-Texte als Renderer-Ausdruck — `document` UND `activeDocument`: nach `app.setting.open()` liegt
 *  eine Notice im Dokument des Einstellungs-Fensters, und `document.querySelectorAll(".notice")` bliebe leer
 *  (CORE-TEST-15: eine Suche nach Fehler-Notices wäre dann immer grün). Dieselben zwei Dokumente wie `notices()`. */
const NOTICE_TEXTE = `(() => {
  const docs = new Set([document]);
  if (typeof activeDocument !== "undefined" && activeDocument) docs.add(activeDocument);
  return [...docs].flatMap((d) => [...d.querySelectorAll(".notice")].map((n) => n.textContent.trim()));
})()`;

function arg(name: string, def: string): string {
  return parseArgs(process.argv.slice(2)).value(name) ?? def;
}

async function reloadPlugin(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`await app.plugins.disablePlugin(${JSON.stringify(PLUGIN_ID)}); await app.plugins.enablePlugin(${JSON.stringify(PLUGIN_ID)}); return true;`);
  // Im Abbruch wartet der Schritt nicht (Frist 1 s je Schritt, Abbruch-Modul der Brücke).
  if (!istAbgebrochen()) await new Promise((r) => setTimeout(r, 800));
}

/** Staging-Vault aus dem getrackten Fixture herstellen (`docs/images/fixture`, wie `shots.ts`). Eigener Modus, weil Obsidian
 *  den Vault danach neu öffnen muss: `buildVault` setzt `workspace.json` und `data.json` zurück. */
function setupVault(name: string): void {
  const repoRoot = process.cwd();
  const vaultDir = stagingVaultDir(name);
  const log = buildVault({
    repoRoot,
    vaultDir,
    fixtureDir: join(repoRoot, "docs/images/fixture"),
    generator: "make-audio.mjs",
    pluginId: PLUGIN_ID,
  });
  for (const zeile of log) console.log(`  ${zeile}`);
  console.log(`\nVault: ${vaultDir}\nZweitinstanz mit diesem Vault in ihrer obsidian.json starten (Kopf dieser Datei), dann \`npm run smoke:gui -- --port <Port>\`.`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.has("setup")) {
    setupVault(args.value("vault") ?? REPO_NAME);
    return;
  }
  const portArg = args.value("port");
  if (!portArg || !Number.isInteger(Number(portArg))) {
    throw new Error(
      "--port <Port> ist Pflicht (Zweitinstanz, Rezept im Kopf dieser Datei). Es gibt keinen Standardport: 9222 ist die reguläre Instanz, an der andere Sessions hängen.",
    );
  }
  const port = Number(portArg);
  const vault = args.value("vault") ?? REPO_NAME;
  const assets = args.value("assets") ?? "";
  const bildOrdner = args.value("bilder") ?? "";
  const keep = args.has("keep");
  const keepView = args.has("keep-view");
  const stubArg = args.value("stub-port");
  const stubPort = stubArg ? Number(stubArg) : null;
  const cdp = await attachTo("workspace", port, vault);
  if (!cdp) {
    throw new Error(
      `Kein Obsidian-Workspace-Fenster auf Port ${port} für Vault „${vault}“. Läuft die Zweitinstanz mit --remote-debugging-port=${port} und ist der Vault in ihrer obsidian.json eingetragen (Rezept im Kopf dieser Datei)?`,
    );
  }
  if (nachNeustart) {
    try {
      await requireVisible(cdp);
      await pruefeNeustart(cdp);
    } finally {
      cdp.close();
    }
    bilanz.abschluss();
    return;
  }
  let previousBase: unknown = null;

  // Alles, was der Lauf an Vault, Cache, localStorage und Settings aendert, raeumen zwei Schritte des Abbruch-Moduls der
  // Bruecke zurueck (`beimAbbruch`, angemeldet VOR der ersten Aenderung; je Schritt hoechstens 1 s, deshalb getrennt).
  // Normalweg: `finally` schliesst sie rueckwaerts. Ctrl-C/SIGTERM: das Modul sperrt den Hauptzweig, faehrt sie
  // rueckwaerts, druckt die Bilanz, Exit 130. Der fruehere lokale Handler lief neben dem `finally` her (Rennen). Beide Schritte
  // sind idempotent.
  const zustandZurueck = async (): Promise<void> => {
    if (keep) return;
    await cdp.evaluate(`
      for (const f of app.vault.getFiles().filter((f) => f.path.startsWith("_audio-interface-"))) await app.vault.delete(f);
      ${keepView ? "" : `app.workspace.detachLeavesOfType(${JSON.stringify(VIEW_TYPE)});`}
      const cache = await caches.open("audio-interface-engines"); for (const k of await cache.keys()) await cache.delete(k);
      app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, ${JSON.stringify(previousBase ?? null)});
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller; if (p) { p.settings.exportEnabled = false; p.settings.transcribeEnabled = false; p.settings.transcribeServiceUrl = "http://127.0.0.1:8765"; await p.saveSettings(); }
      return true;`);
  };
  const neuLaden = beimAbbruch(async () => { if (!keep) await reloadPlugin(cdp); }, "Plugin neu laden");
  const zustand = beimAbbruch(zustandZurueck, "Smoke-Zustand zurücksetzen");

  try {
    // Ohne Fokus drosselt Chromium den Renderer (leerer DOM bei korrektem App-Zustand).
    await requireVisible(cdp);
    const vaultName = await cdp.evaluate<string>(`return window.app ? app.vault.getName() : "";`);
    if (vaultName !== vault) {
      throw new Error(
        `Verbunden mit Vault „${vaultName}“, erwartet war „${vault}“. Der Smoke läuft nur gegen seinen Staging-Vault: gegen einen Arbeitsvault gemessen wäre das Ergebnis unbelegt (Dach-AGENTS § Staging-Vaults).`,
      );
    }
    // Läuft der Lauf gegen den eigenen Stand? `manifest.version` ist dafür blind (Store- und Repo-Build tragen dieselbe Nummer).
    const ort = await cdp.evaluate<{ basePath: string; configDir: string }>(
      `return { basePath: app.vault.adapter.basePath, configDir: app.vault.configDir };`,
    );
    requireEigenerBuild(
      join(ort.basePath, ort.configDir, "plugins", PLUGIN_ID, "main.js"),
      join(process.cwd(), "main.js"),
      (meldung) => { console.log(meldung); },
    );
    // Frisches Profil: Vertrauensdialog bestätigen, Restricted Mode aufheben, Plugin laden. Der Hinweis gehört in den Punkt „Plugin geladen“.
    const vorbereitet = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: vault, sprache: "en" });
    console.log(`Instanz: ${vorbereitet.hinweis}`);

    // Vorbereitung: Asset-Basis setzen (nur wenn übergeben), Plugin frisch laden.
    previousBase = await cdp.evaluate<unknown>(`return app.loadLocalStorage(${JSON.stringify(ASSET_KEY)});`);

    // Alle Smoke-Dateien tragen das Praefix `_audio-interface-` (SMOKE_NOTE, PROBE_AUDIO,
    // PROBE_NOTE, die beiden Export-WAVs oben) — das macht liegen gebliebene Dateien aus
    // einem per SIGINT/SIGTERM abgebrochenen frueheren Lauf erkennbar, BEVOR dieser Lauf
    // selbst welche anlegt.
    const leftover = await cdp.evaluate<string[]>(`
      return app.vault.getFiles().map((f) => f.path).filter((p) => p.startsWith("_audio-interface-"));
    `);
    record(
      P.leftover,
      leftover.length === 0,
      leftover.length === 0
        ? "kein Rest im Vault"
        : `${leftover.length} Datei(en) gefunden und entfernt: ${leftover.join(", ")} — vermutlich Ctrl-C/Crash im vorigen Lauf vor dessen Aufraeumen; dieser Lauf faehrt normal weiter`,
    );
    if (leftover.length > 0) {
      await cdp.evaluate(`
        for (const path of ${JSON.stringify(leftover)}) {
          const file = app.vault.getAbstractFileByPath(path);
          if (file) await app.vault.delete(file);
        }
        return true;
      `);
    }

    if (assets) await cdp.evaluate(`app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, ${JSON.stringify(assets)}); return true;`);
    // Ausgangslage „nichts geladen": der Engine-Cache ist origin-weit (alle Vaults) — der Smoke leert ihn,
    // die Assets sind jederzeit neu ladbar (docs/SMOKE.md nennt das ausdrücklich).
    await cdp.evaluate(`const c = await caches.open("audio-interface-engines"); for (const k of await c.keys()) await c.delete(k); return true;`);
    await reloadPlugin(cdp);

    // 1 Plugin geladen, neun Kommandos (Welle 13: +2 TTS-als-Datei, Welle 42: +open-view)
    const cmds = await cdp.evaluate<string[]>(`return Object.keys(app.commands.commands).filter((k) => k.startsWith("${PLUGIN_ID}:")).sort();`);
    record(P.geladen, cmds.length === 11, cmds.length === 11 ? cmds.join(", ") : `${cmds.join(", ") || "(keine)"} — ${vorbereitet.hinweis}`);

    // 2 Systemstimmen: mindestens eine deutsche
    const de = await cdp.evaluate<number>(`
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
      await p.system.waitForVoices(3000);
      return p.system.listVoices("de").length;`);
    record(P.stimme, de > 0, `${de} de-Stimmen`);

    // 3 Vorlesen startet und stoppt (Statusleiste)
    await openNote(cdp, SMOKE_NOTE, SMOKE_BODY, "source");
    await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-note"); return true;`);
    const speaking = await pollUntil<string>(cdp, `const el = document.querySelector(".audio-interface-status"); return el && !el.classList.contains("is-hidden") ? el.textContent : null;`, 5000, 200);
    await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-stop"); return true;`);
    const stopped = await pollUntil<boolean>(cdp, `const el = document.querySelector(".audio-interface-status"); return el && el.classList.contains("is-hidden") ? true : null;`, 3000, 100);
    record(P.vorlesen, !!speaking && !!stopped, `Status war „${speaking ?? "-"}“`);

    // 3b Schalter Status bar am echten Obsidian: aus -> der Eintrag steht nicht mehr im DOM, an -> er ist zurück (neu angelegt, also am Ende der
    // Leiste) und zeigt beim Vorlesen wieder den Text. Ein Tab-Aufenthalt, nur über setControlValue (1.13-Cache-Falle, siehe Punkt 4a).
    const schalter = await cdp.evaluate<{ aus: number; an: number; letzter: boolean; text: string | null }>(`
      const sel = ".audio-interface-status";
      app.setting.open(); app.setting.openTabById(${JSON.stringify(PLUGIN_ID)});
      await new Promise((r) => setTimeout(r, 600));
      const tab = app.setting.activeTab;
      await tab.setControlValue("showStatusBar", false);
      await new Promise((r) => setTimeout(r, 400));
      const aus = document.querySelectorAll(sel).length;
      await tab.setControlValue("showStatusBar", true);
      await new Promise((r) => setTimeout(r, 400));
      const an = document.querySelectorAll(sel).length;
      const leiste = document.querySelector(".status-bar");
      const letzter = !!leiste && leiste.lastElementChild === document.querySelector(sel);
      app.setting.close();
      app.commands.executeCommandById(${JSON.stringify(PLUGIN_ID + ":speak-note")});
      let text = null;
      for (let i = 0; i < 25 && text === null; i++) {
        await new Promise((r) => setTimeout(r, 200));
        const el = document.querySelector(sel);
        if (el && !el.classList.contains("is-hidden") && el.textContent) text = el.textContent;
      }
      app.commands.executeCommandById(${JSON.stringify(PLUGIN_ID + ":speak-stop")});
      return { aus, an, letzter, text };`);
    await schliesseEinstellungen(cdp);
    record(P.statusSchalter, schalter.aus === 0 && schalter.an === 1 && schalter.letzter && schalter.text !== null, `aus=${schalter.aus} Element(e), an=${schalter.an}, letzter in der Leiste=${schalter.letzter}, Text beim Vorlesen „${schalter.text ?? "-"}“`);

    // 4 Export-Kommando vor Download NICHT in der Palette
    await cdp.evaluate(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller; p.settings.exportEnabled = false; await p.saveSettings(); p.piper.setEnabled(false); return true;`);
    await reloadPlugin(cdp);
    await openNote(cdp, SMOKE_NOTE, SMOKE_BODY, "source");
    const before = await cdp.evaluate<boolean>(`const c = app.commands.commands["${PLUGIN_ID}:export-note-wav"]; return c.checkCallback(true) === true;`);
    record(P.exportAus, before === false, `checkCallback=${before}`);

    // NEU (Welle 13) 4a/4b Settings: Backend-Wahl fuer die Umschrift + TTS-als-Datei-Zeilen —
    // EIN Tab-Aufenthalt, ausschliesslich ueber setControlValue (wie Checkpunkt 5 unten): ein
    // direktes p.settings.x=… VOR dem ersten Oeffnen traefe die 1.13-Cache-Falle aus der
    // settings-tab.ts-Kopfzeile (die gecachten settingItems vom addSettingTab-Zeitpunkt wuerden
    // gerendert, nicht der frische Zustand).
    const einst = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
    let settingsRows: { ttsBefore: boolean; backendOptions: string; ttsAfter: boolean };
    try {
      const hatKurzbefehlZeile = async () => (await alleZeilen(einst.sicht)).some((b) => b.zeilen.some((z) => /Shortcut name|Kurzbefehl-Name|Name des Kurzbefehls/i.test(z)));
      const ttsBefore = await hatKurzbefehlZeile();
      await setze(cdp, "transcribeEnabled", true);
      await oeffneBereich(einst.sicht, BEREICH.umschrift);
      const backendOptions = await einst.sicht.evaluate<string>(`
        const select = ${sichtbare("select")}.find((s) =>
          [...s.options].some((o) => /Shortcut|Kurzbefehl/i.test(o.textContent)) &&
          [...s.options].some((o) => /local|service|Dienst/i.test(o.textContent)));
        return select ? [...select.options].map((o) => o.textContent.trim()).join(" | ") : "(kein Backend-Dropdown gefunden)";`);
      await setze(cdp, "ttsShortcutEnabled", true);
      settingsRows = { ttsBefore, backendOptions, ttsAfter: await hatKurzbefehlZeile() };
    } finally {
      await einst.schliessen();
    }
    record(
      P.backend,
      /Shortcut|Kurzbefehl/i.test(settingsRows.backendOptions) && /local|service|Dienst/i.test(settingsRows.backendOptions),
      settingsRows.backendOptions.slice(0, 160),
    );
    record(
      P.ttsZeilen,
      settingsRows.ttsBefore === false && settingsRows.ttsAfter === true,
      `vorher=${settingsRows.ttsBefore}, nachher=${settingsRows.ttsAfter}`,
    );

    // NEU (Welle 13) 4c Anbieter-API v1: Form-Guard genau wie ein fremdes Plugin ihn saehe.
    const apiForm = await cdp.evaluate<{ version: unknown; transcribe: string; speak: string }>(`
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
      return { version: p.api?.version, transcribe: typeof p.api?.transcribe, speak: typeof p.api?.speak };`);
    record(
      P.api,
      apiForm.version === 1 && apiForm.transcribe === "function" && apiForm.speak === "function",
      `version=${String(apiForm.version)}, transcribe=${apiForm.transcribe}, speak=${apiForm.speak}`,
    );

    // CLI `voices` (Welle 47) über den bei Obsidian angemeldeten Handler, wie ihn das CLI ruft.
    const stimmenAntwort = await cdp.evaluate<string>(`
      const h = app.cli.handlers.get(${JSON.stringify(`${PLUGIN_ID}:voices`)});
      return h ? String(await h.handler({ format: "json" })) : "";`);
    const stimmen = JSON.parse(stimmenAntwort || "{}") as { ok?: boolean; data?: { downloadable?: { state: string; selected: boolean }[]; system?: unknown[] } };
    const ladbar = stimmen.data?.downloadable ?? [];
    record(
      P.cliStimmen,
      stimmen.ok === true && ladbar.length === 2 && ladbar.filter((v) => v.selected).length === 1 && (stimmen.data?.system?.length ?? 0) > 0,
      `ok=${String(stimmen.ok)}, ladbar=${ladbar.length} (${ladbar.map((v) => v.state).join("/")}), system=${stimmen.data?.system?.length ?? 0}`,
    );

    // Aufraeumen: die beiden Opt-ins wieder auf den Ausgangszustand, bevor die Baseline-Punkte
    // weiterlaufen (sie erwarten transcribeEnabled/ttsShortcutEnabled aus, s. Punkt 11 unten).
    await cdp.evaluate(`
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
      p.settings.transcribeEnabled = false; p.settings.ttsShortcutEnabled = false; await p.saveSettings(); return true;`);

    if (!assets) {
      for (const name of ASSET_PUNKTE) bilanz.skipped(name, "kein --assets (die Prüfpunkte 5–10 brauchen einen Asset-Server)");
    } else {
      // 5 Settings: Export einschalten → Engine-Zeile mit „Herunterladen“ auf der Unterseite
      let e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
      try {
        // wie der Nutzer: über den Toggle-Pfad des Tabs, nicht am Plugin vorbei
        await setze(cdp, "exportEnabled", true);
        await oeffneBereich(e.sicht, BEREICH.export);
        const rowText = await knoepfeDerSeite(e);
        record(P.engineZeile, /Herunterladen|Laden|Download/.test(rowText), rowText.slice(0, 120));

        // 6 Download über den Knopf → Zustand „Bereit“
        if (!(await klickeDownload(e))) {
          // Ein fehlender Knopf ist ein Befund, kein Abbruch des Treibers (Baseline Welle 13, Befund 2): der Gegenstand wurde nicht erreicht.
          bilanz.unmeasured(P.download, "kein Herunterladen-Knopf in der Engine-Zeile gefunden");
        } else {
          const ready = await warteAufBereit(e);
          record(P.download, !!ready, ready ?? "kein Bereit-Zustand binnen 180 s");
        }
        if (bildOrdner) {
          mkdirSync(bildOrdner, { recursive: true });
          writeFileSync(join(bildOrdner, "einstellungen-export.png"), await capture(e.sicht));
        }
      } finally {
        await e.schliessen();
      }

      // 7 Export erzeugt WAV, 8000 Hz, > 1 s
      await openNote(cdp, SMOKE_NOTE, SMOKE_BODY, "source");
      await cdp.evaluate(`app.vault.getAbstractFileByPath("_audio-interface-smoke.wav") && await app.vault.delete(app.vault.getAbstractFileByPath("_audio-interface-smoke.wav")); return true;`);
      const can = await cdp.evaluate<boolean>(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller; await p.piper.readiness(); await new Promise((r)=>setTimeout(r,200)); const c = app.commands.commands["${PLUGIN_ID}:export-note-wav"]; return c.checkCallback(true) === true;`);
      await clearNotices(cdp);
      await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:export-note-wav"); return true;`);
      // Entweder die Datei erscheint, oder ein Fehler-Notice — beides beendet das Warten (sonst 120 s Blindflug).
      const outcome = await pollUntil<{ wav?: { bytes: number; rate: number; seconds: number }; notice?: string } | null>(cdp, `
        const bad = ${NOTICE_TEXTE}.find((t) => /fehlgeschlagen|failed|Nicht verfügbar|Unavailable|abgebrochen|cancelled/i.test(t));
        if (bad) return { notice: bad };
        const f = app.vault.getAbstractFileByPath("_audio-interface-smoke.wav"); if (!f) return null;
        const buf = await app.vault.readBinary(f); const dv = new DataView(buf);
        const rate = dv.getUint32(24, true); const data = dv.getUint32(40, true);
        return { wav: { bytes: buf.byteLength, rate, seconds: data / 2 / rate } };`, 120_000, 500);
      const wav = outcome?.wav ?? null;
      const probe = wav ? await hoerprobe(cdp, "_audio-interface-smoke.wav") : null;
      record(P.exportWav, can && !!wav && wav.rate === 8000 && wav.seconds > 1 && probe?.ok === true, wav ? `${wav.bytes} B, ${wav.rate} Hz, ${wav.seconds.toFixed(1)} s · ${probe?.text ?? "-"}` : `checkCallback=${can}, keine Datei — ${outcome?.notice ?? `Notices: ${await notices(cdp)}`}`);

      // 8 Stimmenwechsel auf die ANDERE Stimme: nur das Modell fehlt noch (Worker + WASM sind geteilt).
      // Welche das ist, haengt an der Oberflaechensprache — der Erststart waehlt danach vor.
      const geladene = await cdp.evaluate<string>(`return app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller.settings.exportEngineId;`);
      const andere = geladene === EN_ENGINE_ID ? DE_ENGINE_ID : EN_ENGINE_ID;
      e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
      try {
        await setze(cdp, "exportEngineId", andere);
        await oeffneBereich(e.sicht, BEREICH.export);
        const enRow = await knoepfeDerSeite(e);
        // Nur Modell + Config fehlen → der Knopf nennt ~60 MB, nicht ~75 MB.
        const enSizeOk = /Herunterladen|Laden|Download/.test(enRow) && !/7\d[.,]\d MB/.test(enRow);
        record(P.stimmenwechsel, enSizeOk, `${andere}: ${enRow.slice(0, 140)}`);

        if (!(await klickeDownload(e))) {
          bilanz.unmeasured(P.zweiteBereit, "kein Herunterladen-Knopf für die zweite Stimme gefunden");
        } else {
          const enReady = await warteAufBereit(e);
          record(P.zweiteBereit, !!enReady, enReady ?? "kein Bereit-Zustand binnen 180 s");
        }
      } finally {
        await e.schliessen();
      }

      // 9 Export mit der zweiten Stimme (zweite Datei, weil die erste noch liegt) — Text in ihrer Sprache
      await openNote(cdp, SMOKE_NOTE, andere === EN_ENGINE_ID ? SMOKE_BODY_EN : SMOKE_BODY, "source");
      await cdp.evaluate(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller; await p.piper.readiness(); await new Promise((r)=>setTimeout(r,200)); return true;`);
      await clearNotices(cdp);
      await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:export-note-wav"); return true;`);
      const enOutcome = await pollUntil<{ wav?: { bytes: number; rate: number; seconds: number }; notice?: string } | null>(cdp, `
        const bad = ${NOTICE_TEXTE}.find((t) => /fehlgeschlagen|failed|Nicht verfügbar|Unavailable|abgebrochen|cancelled/i.test(t));
        if (bad) return { notice: bad };
        const f = app.vault.getAbstractFileByPath("_audio-interface-smoke 2.wav"); if (!f) return null;
        const buf = await app.vault.readBinary(f); const dv = new DataView(buf);
        const rate = dv.getUint32(24, true); const data = dv.getUint32(40, true);
        return { wav: { bytes: buf.byteLength, rate, seconds: data / 2 / rate } };`, 120_000, 500);
      const enWav = enOutcome?.wav ?? null;
      const enProbe = enWav ? await hoerprobe(cdp, "_audio-interface-smoke 2.wav") : null;
      record(P.exportWav2, !!enWav && enWav.rate === 8000 && enWav.seconds > 1 && enProbe?.ok === true, enWav ? `${andere}: ${enWav.bytes} B, ${enWav.rate} Hz, ${enWav.seconds.toFixed(1)} s · ${enProbe?.text ?? "-"}` : `keine Datei — ${enOutcome?.notice ?? `Notices: ${await notices(cdp)}`}`);

      // Werkbank: Export aus der Ansicht, solange die zweite Stimme bereit ist.
      await pruefeWerkbankExport(cdp, andere === EN_ENGINE_ID ? SMOKE_BODY_EN : SMOKE_BODY);
      await pruefeExportLink(cdp, andere === EN_ENGINE_ID ? SMOKE_BODY_EN : SMOKE_BODY);

      // 10 Entfernen → wieder „Herunterladen“
      await cdp.evaluate(`
        const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
        const cache = await caches.open("audio-interface-engines"); const keys = await cache.keys();
        for (const k of keys) await cache.delete(k);
        p.piper.dispose();
        return true;`);
      e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
      let removed = "";
      try {
        await oeffneBereich(e.sicht, BEREICH.export);
        await pollUntil<boolean>(e.sicht, `return ${sichtbare("button")}.some((b) => /Herunterladen|Laden|Download/.test(b.textContent)) || null;`, 10_000, 300);
        removed = await knoepfeDerSeite(e);
      } finally {
        await e.schliessen();
      }
      record(P.entfernen, /Herunterladen|Laden|Download/.test(removed), removed.slice(0, 120));

      // Stimmenwahl zurücksetzen — der Smoke hinterlässt keinen fremden Zustand.
      await cdp.evaluate(`
        const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
        p.settings.exportEngineId = ${JSON.stringify(geladene)}; await p.saveSettings(); return true;`).catch(() => undefined);
    }
    // ── Umschrift: Audiodatei → Text ───────────────────────────────────────
    const service = arg("service", "");
    await cdp.evaluate(`
      const raw = atob(${JSON.stringify(PROBE_WEBM_B64)});
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      for (const path of [${JSON.stringify(PROBE_AUDIO)}, ${JSON.stringify(PROBE_NOTE)}]) {
        const alt = app.vault.getAbstractFileByPath(path); if (alt) await app.vault.delete(alt);
      }
      await app.vault.createBinary(${JSON.stringify(PROBE_AUDIO)}, bytes.buffer);
      return true;`);

    const menuTitles = (path: string) =>
      cdp.evaluate<string[]>(`
        // Kein require("obsidian") — im CDP-Renderer-Scope ist das Modul nicht
        // aufloesbar. Ein Fake-Menue reicht und prueft genau unseren
        // Registrierungscode: er ruft addItem(cb) und darin setTitle/setIcon/onClick.
        const file = app.vault.getAbstractFileByPath(${JSON.stringify(path)});
        const items = [];
        const menu = {
          addItem(cb) {
            const item = {
              title: "",
              setTitle(text) { this.title = text; return this; },
              setIcon() { return this; },
              onClick(fn) { this.click = fn; return this; },
            };
            cb(item);
            items.push(item);
            return this;
          },
        };
        app.workspace.trigger("file-menu", menu, file, "file-explorer");
        return items.map((i) => i.title).filter(Boolean);`);

    // 11 Ohne Opt-in kein Eintrag — das Plugin spricht ungefragt nichts an.
    const menuOff = await menuTitles(PROBE_AUDIO);
    record(P.menueAus, !menuOff.some((x) => /Text umwandeln|Transcribe/i.test(x)), menuOff.join(" | ") || "(leer)");

    await cdp.evaluate(`
      const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
      p.settings.transcribeEnabled = true;
      p.settings.transcribeServiceUrl = ${JSON.stringify(service || "http://127.0.0.1:8798")};
      await p.saveSettings(); return true;`);

    // 12 Mit Opt-in erscheint er — aber nur an Audiodateien, nicht an Notizen.
    const menuOn = await menuTitles(PROBE_AUDIO);
    const menuNote = await menuTitles(SMOKE_NOTE);
    record(
      P.menueAn,
      menuOn.some((x) => /Text umwandeln|Transcribe/i.test(x)) && !menuNote.some((x) => /Text umwandeln|Transcribe/i.test(x)),
      `Audio: ${menuOn.join(" | ")} || Notiz: ${menuNote.join(" | ") || "(leer)"}`,
    );

    if (!service) {
      // 13 Ohne Dienst: eine benannte Meldung, kein Absturz und keine halbe Notiz.
      await clearNotices(cdp);
      await cdp.evaluate(`
        const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
        void p.transcribeAudio(app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_AUDIO)}));
        return true;`);
      const offline = await pollUntil<string>(cdp, `
        const hit = ${NOTICE_TEXTE}.find((x) => /antwortet nicht|not answering/i.test(x));
        return hit ?? null;`, 8000, 200);
      const stray = await cdp.evaluate<boolean>(`return app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_NOTE)}) !== null;`);
      record(P.ohneDienst, !!offline && !stray, offline ? offline.slice(0, 90) : `keine Meldung; Notiz da: ${stray}`);
      bilanz.skipped(P.umschrift, "kein --service (braucht einen laufenden audio-ui-Dienst)");
    } else {
      bilanz.skipped(P.ohneDienst, "ein --service läuft: der Fall „kein Dienst“ ist hier nicht herstellbar");
      // 13 Der ganze Weg: WebM dekodieren, 16-kHz-Mono senden, Notiz anlegen.
      await clearNotices(cdp);
      await cdp.evaluate(`
        const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
        void p.transcribeAudio(app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_AUDIO)}));
        return true;`);
      const made = await pollUntil<{ body?: string; notice?: string } | null>(cdp, `
        const bad = ${NOTICE_TEXTE}.find((x) => /fehlgeschlagen|failed|antwortet nicht|not answering|noch nicht bereit|not ready/i.test(x));
        if (bad) return { notice: bad };
        const f = app.vault.getAbstractFileByPath(${JSON.stringify(PROBE_NOTE)});
        if (!f) return null;
        return { body: await app.vault.read(f) };`, 90_000, 500);
      record(
        P.umschrift,
        !!made?.body && made.body.includes(`![[${PROBE_AUDIO}]]`),
        made?.notice ?? (made?.body ? made.body.slice(0, 80).replace(/\n/g, " ") : "keine Notiz"),
      );
    }


    // ── Werkbank (Welle 42) ────────────────────────────────────────────────
    await cdp.evaluate(`const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].controller; p.settings.exportEnabled = false; p.settings.transcribeEnabled = false; await p.saveSettings(); return true;`);
    await reloadPlugin(cdp);
    await pruefeWerkbank(cdp);
    await pruefeWerkbankUmschrift(cdp, stubPort);
    bilanzBild = bildOrdner;
    await pruefeDiktat(cdp, args.value("dictation-port") ? Number(args.value("dictation-port")) : null);
    await pruefeDiktatNeuladen(cdp);
    if (keepView) {
      await aktiveNotiz(cdp, "Neustart.md", "# Neustart\n\nDiese Notiz bleibt fuer den Neustart offen.\n", "source");
      await oeffneWerkbank(cdp);
      await cdp.evaluate(`await app.workspace.requestSaveLayout.run?.(); await app.workspace.saveLayout?.(); return true;`);
    }

  } finally {
    // Normalweg: Zustand zurueck (Notiz, WAV, Cache, Asset-Basis auf Vorwert, Settings), danach das Plugin neu laden.
    // Nach Ctrl-C raeumt das Modul auf, druckt die Bilanz und beendet den Prozess; dieser Zweig darf dann weder ein zweites
    // Mal aufraeumen noch die Bilanz ein zweites Mal drucken.
    await zustand.schliesse().catch((e: unknown) => { if (!istAbgebrochen()) console.log(`Aufraeumen fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`); });
    await neuLaden.schliesse().catch(() => undefined);
    if (istAbgebrochen()) return;
    cdp.close();
  }
  bilanz.abschluss();
}

runDriver(main);
