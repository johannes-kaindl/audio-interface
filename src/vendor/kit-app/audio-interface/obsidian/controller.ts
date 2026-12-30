// vendored from obsidian-kit@0.172.0, src/apps/audio-interface/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ablauf von Audio Interface: lädt die Einstellungen, verdrahtet Stimmen, Vorlesen, Export, Umschrift, Kurzbefehle, Anbieter-API v1, Befehle, Statusleiste, CLI und Einstellungs-Tab. `plugin` trägt nur Speicher und Registrierung. */
import { createSignal } from "../../../kit/typed-emitter";
import { getLanguage, MarkdownView, Notice, Platform, TFile, type App, type Editor, type Plugin } from "obsidian";
import { defaultExportEngineId, engineById, loadableEngines, type EngineDescriptor } from "../core/engine-manifest";
import { exportEngineFor, speakEngineFor, type EngineReadiness } from "../core/engines";
import { isAudioPath } from "../../../kit/audio-mime";
import { transcriptNote } from "../core/dictation-service";
import { abort, begin, fail, finish, IDLE, isBusy, progress, type RunState } from "../core/run-state";
import { normalizeSettings, type AudioInterfaceSettings } from "../core/settings-types";
import { t } from "../strings";
import { AssetStore, realStoreDeps, type AssetStatus } from "./asset-store";
import { audioCliActions, cliState, type AudioCliHost, type CliVoices } from "./cli";
import { PiperEngine, type WorkerLike } from "./engines/piper-engine";
import { SystemSpeechEngine, type SynthLike } from "./engines/system-speech";
import { ExportError, runExport, type VaultPort } from "./exporter";
import { AudioContextPlayer } from "../../../kit/pcm-player";
import { AudioInterfaceSettingTab, type SettingsHost } from "./settings-tab";
import { ShortcutTtsError, speakViaShortcut } from "./shortcut-tts";
import { ShortcutsTranscriber } from "./shortcuts-transcriber";
import { LiveDictation, type DictationFailure, type DictationSocket } from "./live-dictation";
import { Speaker, SpeakerError } from "./speaker";
import { StatusBar } from "./status-bar";
import { proseAt } from "./insert-prose";
import { fenceRefusal, insertIntoNote, INSERT_STRINGS_DE, INSERT_STRINGS_EN } from "../../../kit-obsidian/insert-at-cursor";
import { createStatusBarItem, statusBarEnabled, type StatusBarItemHandle } from "../../../kit-obsidian/status-bar-item";
import { registerCliActions } from "../../../kit-obsidian/cli-actions";
import { serviceRequest, Transcriber, TranscribeTimeoutError } from "./transcriber";
import { embeddedFiles } from "../../../kit-obsidian/embedded-files";
import { noteSelection } from "../../../kit-obsidian/capture-selection";
import { AudioWorkbenchView, openWorkbench, VIEW_TYPE_AUDIO_INTERFACE, type SpeakScope, type WorkbenchHost } from "./view";
import { dictationFailureText, workbenchModel, type ExportOutcome, type WorkbenchModel } from "./workbench-model";
import { createAudioProviderApi } from "./plugin-api";
import { realClock } from "../../../kit-obsidian/clock";
import { createShortcutsBridge, type ShortcutsBridge } from "../../../kit-obsidian/shortcuts-bridge";
import type { AudioProviderApi } from "../../../kit/audio-provider";
import { isHttpsOrLoopbackUrl } from "../../../kit/loopback";
import { localDate } from "../../../kit/local-stamp";
import { errorMessage } from "../../../kit/error-message";
import { ensureDir } from "../../../kit/ensure-dir";
import { createNote } from "../../../kit-obsidian/create-note";
import { copyToClipboard } from "../../../kit-obsidian/clipboard";
import { showText } from "../../../kit-obsidian/show-text";
import { createDeviceStore, type DeviceValue } from "../../../kit-obsidian/device-store";
import { mainMarkdownView } from "../../../kit-obsidian/main-markdown-view";
import { obsidianWritePorts } from "../../../kit-obsidian/write-ports";
import { writeInView } from "../../../kit-obsidian/write-in-view";
import { openPluginSettings } from "../../../kit-obsidian/plugin-settings";
import { pathReserved, reservePath } from "../../../kit-obsidian/path-reservation";
import { openNote } from "../../../kit-obsidian/open-note";
import { makeBlobWorker } from "../../../kit/blob-worker";
import { makeActivatable } from "../../../kit-obsidian/activatable";
import { addOpenSidebarCommand } from "../../../kit-obsidian/sidebar-view";
import { getLang } from "../../../kit/i18n";

/** Global im `obsidian://`-Namensraum (Kit-Konvention `<plugin-id>-shortcut`) — EIN Handler für
 *  beide Kurzbefehl-Fähigkeiten des Plugins (STT + TTS), nicht je Fähigkeit einer. */
const PROTOCOL_ACTION = "audio-interface-shortcut";

/** Für den GUI-Smoke überschreibbar (lokaler Asset-Server): app.saveLocalStorage("audio-interface-asset-base", url). */
const ASSET_BASE_ID = "audio-interface";
const ASSET_BASE_NAME = "asset-base";
/** Schlüssel des Diktat-Entwurfs im Gerätespeicher (`audio-interface-dictation-draft`). */
const DICTATION_DRAFT_NAME = "dictation-draft";

/** Worker als Blob-Modul (code-kit `makeBlobWorker`, K6): die URL wird gleich nach `new Worker` widerrufen, auch bei einem Fehlstart. */
function realMakeWorker(source: string): WorkerLike {
  return makeBlobWorker(source) as unknown as WorkerLike;
}

/** Mobile-Gate (Baustein D): `window.speechSynthesis` ist auf keiner bekannten Plattform
 *  garantiert vorhanden — ob iOS/iPadOS es trägt, ist ungemessen. Ohne diese Attrappe würde
 *  `SystemSpeechEngine.listVoices()` (synchron in der Settings-Tab-Rendering) sofort werfen und
 *  den ganzen Tab mitreißen — eine STILLE Degradierung wäre ein Absturz, keine Meldung. Mit ihr
 *  liefert `listVoices()` `[]`, und die vorhandene Meldung „keine Systemstimmen gefunden“ greift
 *  unverändert. `speak()` wird nie aufgerufen, wenn kein Synth da ist — das verhindert
 *  `speakActive()` separat (sonst würde ein Aufruf hier lautlos hängen, statt zu melden). */
const NULL_SYNTH: SynthLike = {
  getVoices: () => [],
  speak: () => {},
  cancel: () => {},
  pause: () => {},
  resume: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
};

/** Hängt `more` an den Entwurf an, mit einem Leerzeichen, wo keins steht. */
const joinDictation = (draft: string, more: string): string => (draft === "" || more === "" || /\s$/.test(draft) || /^\s/.test(more) ? draft + more : `${draft} ${more}`);

export class AudioInterfaceController {
  readonly app: App;
  settings: AudioInterfaceSettings = normalizeSettings(null);
  /** Anbieter-API v1 (REGISTRY-Muster) — direkt nach den Abhängigkeiten in onload() gesetzt,
   *  damit ein Konsument sie nie halb initialisiert antrifft. */
  api!: AudioProviderApi;
  system!: SystemSpeechEngine;
  store!: AssetStore;
  speaker!: Speaker;
  /** Eine Engine je ladbarer Stimme; aktiv (Worker im Speicher) ist immer höchstens die gewählte. */
  private engines = new Map<string, PiperEngine>();
  private statusBar!: StatusBar;
  private statusItem!: StatusBarItemHandle;
  private player!: AudioContextPlayer;
  private transcriber!: Transcriber;
  private shortcutsTranscriber!: ShortcutsTranscriber;
  private shortcutsBridge!: ShortcutsBridge;
  private settingTab!: AudioInterfaceSettingTab;
  private assetBaseUrl: string;
  private readiness: EngineReadiness = "off";
  private download: { state: RunState; controller: AbortController | null } = { state: IDLE, controller: null };
  private exportController: AbortController | null = null;
  private exportState: RunState = IDLE;
  private ttsFileBusy = false;
  private systemSpeechAvailable = false;
  /** Werkbank-Ansichten, die neu zeichnen, wenn sich ein Zustand ändert. */
  private readonly changes = createSignal({ onListenerError: (e) => { console.error("audio-interface: a workbench subscriber failed", e); } });
  private playbackError: string | null = null;
  /** Ergebnis des letzten Exports samt der Notiz, aus der er kam: die Werkbank zeigt es nur an ihr. */
  private exportOutcome: { file: TFile; result: ExportOutcome } | null = null;
  /** Dateien, die gerade umgeschrieben werden: das `TFile`, nicht der Pfad, weil Obsidian beim Umbenennen dasselbe Objekt behält. */
  private readonly transcribing = new Set<TFile>();
  private dictation!: LiveDictation;
  /** Erkannter, noch nicht eingefügter Text. Gesetzt wird er nur über {@link dictationDraft}. */
  private draftText = "";
  /** Steht schon im Editor der Notiz, ist aber noch nicht nachweislich gesichert. Bis dahin liegt es mit dem Entwurf auf dem Gerät. */
  private unsavedText = "";
  /** Derselbe Text auf diesem Gerät (nie in `data.json`, also nie über Sync), bis er eingefügt oder verworfen ist: Beim Beenden von Obsidian läuft kein `unload()`. */
  private storedDraft!: DeviceValue<string>;
  /** Steht der Text, wie er jetzt ist, auf dem Gerät? */
  private draftStored = true;
  /** Ein Einfügen wartet auf die Notiz; ein zweiter Klick käme sonst doppelt an. */
  private insertingDictation = false;
  private dictationFailure: DictationFailure | null = null;
  /** Hält den Statusleisten-Eintrag sichtbar, solange das Diktat läuft (auch bei ausgeschaltetem Schalter). */
  private releaseDictationStatus: (() => void) | null = null;
  private disposed = false;

  constructor(private readonly plugin: Plugin, releaseBaseUrl: string) {
    this.assetBaseUrl = releaseBaseUrl;
    this.app = plugin.app;
  }

  async load(): Promise<void> {
    await this.loadSettings();
    // Gerätelokal (nicht data.json), aber ungeprüft übernommen hieße: wer den Speicher beschreibt, bestimmt, woher
    // Worker und Modell kommen. Gilt nur Loopback-http (GUI-Smoke-Server) oder https (Spiegel); Prüfsummen binden die Bytes zusätzlich.
    // Kit `createDeviceStore` mit dem bisherigen Schlüssel (`audio-interface-asset-base`, Trenner `-`); ein abgelehnter Wert wird gemeldet, nicht still verworfen.
    const assetBase = createDeviceStore(this.app, ASSET_BASE_ID, {
      onFinding: (f) => { console.warn(`audio-interface: ${f.key}: ${f.message}`); },
    }).value<string | null>(ASSET_BASE_NAME, {
      fallback: null,
      parse: (raw) => {
        if (typeof raw !== "string") return undefined;
        const base = raw.trim();
        return isHttpsOrLoopbackUrl(base) ? base : undefined;
      },
    }).get();
    if (assetBase !== null) this.assetBaseUrl = assetBase;
    // Ohne `onFinding`: Die Befunde tragen einen Ausschnitt des Werts, und der ist hier diktierter Text. Er gehört nicht in die Konsole.
    this.storedDraft = createDeviceStore(this.app, this.plugin.manifest.id).value<string>(DICTATION_DRAFT_NAME, {
      fallback: "",
      parse: (raw) => (typeof raw === "string" ? raw : undefined),
      store: (text) => (text === "" ? null : text),
    });
    this.draftText = this.storedDraft.get();

    if (loadableEngines().length === 0) throw new Error("engine manifest broken");
    // Asset-Version = Plugin-Version: die Release-Assets liegen am Tag des Plugins.
    this.store = new AssetStore(realStoreDeps(this.plugin.manifest.version, this.assetBaseUrl));
    this.systemSpeechAvailable = typeof window !== "undefined" && "speechSynthesis" in window && typeof window.speechSynthesis !== "undefined";
    this.system = new SystemSpeechEngine(this.systemSpeechAvailable ? window.speechSynthesis : NULL_SYNTH, (text) => new SpeechSynthesisUtterance(text), realClock);
    for (const descriptor of loadableEngines()) {
      this.engines.set(descriptor.id, new PiperEngine({ store: this.store, descriptor, makeWorker: realMakeWorker, clock: realClock }));
    }
    this.applyEngineSelection();
    this.player = new AudioContextPlayer();
    this.statusItem = createStatusBarItem({
      plugin: this.plugin,
      visible: statusBarEnabled(this.settings.showStatusBar),
      text: null,
      // Läuft bei jedem neu angelegten Element (der Baustein legt es beim Wiedereinschalten neu an).
      onCreate: (el) => {
        el.addClass("audio-interface-status");
        el.setAttr("aria-label", t("status.tooltip"));
        makeActivatable(el, () => this.stopAll(), { label: t("status.tooltip") });
      },
    });
    this.statusBar = new StatusBar(this.statusItem);
    this.speaker = new Speaker({
      system: this.system,
      loadable: () => (this.readiness === "ready" ? this.piper : null),
      player: this.player,
      onState: (s) => {
        this.statusBar.setSpeaker(s);
        this.emit();
      },
    });
    this.settingTab = new AudioInterfaceSettingTab(this.app, this.plugin, this.settingsHost());
    this.plugin.addSettingTab(this.settingTab);
    this.shortcutsBridge = createShortcutsBridge(this.plugin, { protocolAction: PROTOCOL_ACTION });
    this.registerCommands();
    this.transcriber = this.makeTranscriber();
    this.shortcutsTranscriber = new ShortcutsTranscriber({
      bridge: this.shortcutsBridge,
      shortcutName: () => this.settings.transcribeShortcutName,
      timeoutMs: () => this.settings.transcribeShortcutTimeoutMs,
    });
    this.registerTranscribeMenu();
    this.dictation = this.makeDictation();
    this.api = this.makeAudioProviderApi();
    // The commands at the Obsidian CLI (`audio-interface:status` and the actions of `obsidian/cli.ts`); nothing on an app without the API.
    const cli = this.cliHost();
    registerCliActions(this.plugin, audioCliActions(cli), { state: () => cliState(cli) });
    this.plugin.registerView(VIEW_TYPE_AUDIO_INTERFACE, (leaf) => new AudioWorkbenchView(leaf, this.workbenchHost()));
    this.plugin.addRibbonIcon("audio-lines", t("cmd.openView"), () => void openWorkbench(this.app));
    void this.system.waitForVoices().then(() => this.emit());
    // Der native Settings-Renderer (≥1.13) cacht die Definitionen beim addSettingTab — sobald die
    // Bereitschaft bekannt ist, einmal nachziehen.
    void this.refreshReadiness().then(() => this.settingTab.refresh());
  }

  unload(): void {
    this.disposed = true;
    // Zuerst der Entwurf: `cancel` zeichnet die Oberfläche neu, ein Wurf dabei nähme ihn sonst mit.
    this.rescueDictationDraft();
    // Was gerade gesprochen wird, ist noch nicht als Text zurück und kommt nach `cancel` nicht mehr an.
    if (this.dictation.status === "listening" || this.dictation.status === "finishing") new Notice(t("notice.dictationCutOff"), 0);
    this.dictation.cancel();
    this.stopAll();
    for (const e of this.engines.values()) e.dispose();
    void this.player.close();
  }

  // ── Stimmenauswahl ───────────────────────────────────────────────────────
  /** Die gewählte ladbare Stimme. */
  get piper(): PiperEngine {
    const e = this.engines.get(this.settings.exportEngineId);
    if (!e) throw new Error(`unknown engine: ${this.settings.exportEngineId}`);
    return e;
  }

  private selectedDescriptor(): EngineDescriptor {
    const d = engineById(this.settings.exportEngineId);
    if (!d) throw new Error(`unknown engine: ${this.settings.exportEngineId}`);
    return d;
  }

  /** Nur die gewählte Stimme ist eingeschaltet — ein Modell im Speicher kostet ~250 MB, zwei
   *  Worker nebeneinander hätte niemand bestellt. `setEnabled(false)` gibt den Worker frei. */
  private applyEngineSelection(): void {
    for (const [id, engine] of this.engines) engine.setEnabled(!Platform.isMobile && this.settings.exportEnabled && id === this.settings.exportEngineId);
  }

  // ── Settings ─────────────────────────────────────────────────────────────
  async loadSettings(): Promise<void> {
    this.readSettings(await this.plugin.loadData());
  }

  /** Der eine Prüfweg für das Gespeicherte: Start und externe Änderung. */
  private readSettings(raw: unknown): void {
    this.settings = normalizeSettings(raw);
    // Erststart: Stimme nach Oberflächensprache vorwählen. Nur wenn NICHTS gespeichert ist — eine
    // getroffene Wahl darf ein Sprachwechsel in Obsidian nicht stillschweigend überschreiben.
    const stored = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>).exportEngineId : undefined;
    if (typeof stored !== "string") this.settings.exportEngineId = defaultExportEngineId(getLanguage());
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start; abhängige Zustände und der Einstellungs-Tab ziehen nach. */
  reloadSettings(data: Record<string, unknown>): void {
    const engine = this.settings.exportEngineId;
    this.readSettings(data);
    this.statusItem.setVisible(statusBarEnabled(this.settings.showStatusBar));
    if (engine !== this.settings.exportEngineId) this.speaker.stop();
    this.applyEngineSelection();
    this.stopDictationIfOff();
    void this.refreshReadiness().then(() => this.settingTab.refresh());
    this.settingTab.refresh();
    this.emit();
  }

  /** Live-Diktat ausgeschaltet (Tab oder Sync): wie „Stopp“, damit die letzten Segmente nicht verloren gehen. */
  private stopDictationIfOff(): void {
    if (this.settings.dictationEnabled || this.dictation.status === "idle") return;
    this.dictation.stop();
    new Notice(t("notice.dictationTurnedOff"));
  }

  async saveSettings(): Promise<void> {
    await this.plugin.saveData(this.settings);
  }

  private settingsHost(): SettingsHost {
    const host: SettingsHost = {
      settings: this.settings,
      saveSettings: () => this.saveSettings(),
      listVoices: () => this.system.listVoices(),
      loadableEngines: loadableEngines(),
      selectedEngine: () => this.selectedDescriptor(),
      assetBaseUrl: this.assetBaseUrl,
      assetVersion: this.plugin.manifest.version,
      assetOverview: async () => {
        const engines = loadableEngines();
        const statuses: Record<string, AssetStatus> = {};
        for (const e of engines) statuses[e.id] = await this.store.status(e);
        return { statuses, cachedFiles: [...(await this.store.cachedFileNames(engines))] };
      },
      engineReadiness: () => this.refreshReadiness(),
      engineError: () => this.piper.lastError(),
      downloadState: () => this.download.state,
      startDownload: () => void this.startDownload(),
      abortDownload: () => this.download.controller?.abort(),
      removeAssets: () => this.removeSelectedVoice(),
      retryEngine: () => {
        this.piper.dispose();
        void this.refreshReadiness();
      },
      onSettingsChanged: (key) => {
        if (key === "dictationEnabled") this.stopDictationIfOff();
        if (key === "showStatusBar") this.statusItem.setVisible(statusBarEnabled(this.settings.showStatusBar));
        if (key === "exportEnabled" || key === "exportEngineId") {
          // Beim Stimmenwechsel läuft evtl. noch die alte Engine — erst anhalten, dann umschalten.
          if (key === "exportEngineId") this.speaker.stop();
          this.applyEngineSelection();
          void this.refreshReadiness();
        }
        this.emit();
      },
    };
    // `settings` lebt im Plugin (Kommandos lesen es dort); der Tab schreibt über den Host — beide
    // Sichten zeigen auf dasselbe Objekt, ohne this-Alias.
    Object.defineProperty(host, "settings", {
      get: () => this.settings,
      set: (v: AudioInterfaceSettings) => {
        this.settings = v;
      },
    });
    return host;
  }

  /** Löscht die Dateien der gewählten Stimme; was eine andere vollständig geladene Stimme braucht, bleibt. Einstellungs-Tab und CLI gehen diesen Weg. */
  private async removeSelectedVoice(): Promise<void> {
    this.piper.dispose();
    await this.store.remove(this.selectedDescriptor(), loadableEngines());
    await this.refreshReadiness();
  }

  /** Was {@link removeSelectedVoice} löschen würde, für den Probelauf der CLI. */
  private async voiceRemoval(): Promise<{ voice: string; files: number }> {
    const engines = loadableEngines();
    const selected = this.selectedDescriptor();
    const cached = await this.store.cachedFileNames(engines);
    const kept = new Set<string>();
    for (const e of engines) {
      if (e.id !== selected.id && (await this.store.status(e)) === "complete") for (const a of e.assets) kept.add(a.fileName);
    }
    return { voice: selected.id, files: selected.assets.filter((a) => cached.has(a.fileName) && !kept.has(a.fileName)).length };
  }

  /** Die Stimmen für die CLI: die ladbaren mit ihrem Ladestand und die des Geräts; `selected` wie in den Einstellungen. */
  private async voiceList(): Promise<CliVoices> {
    const selected = this.selectedDescriptor().id;
    const downloadable = await Promise.all(
      loadableEngines().map(async (e) => ({ id: e.id, label: e.label, lang: e.lang, selected: e.id === selected, state: (await this.store.status(e)) })),
    );
    const system = (await this.system.waitForVoices()).map((v) => ({ id: v.uri, label: v.name, lang: v.lang, selected: v.uri === this.settings.speakVoiceUri }));
    return { downloadable, system };
  }

  // ── Werkbank ─────────────────────────────────────────────────────────────
  private emit(): void {
    this.changes.emit();
  }

  private workbenchModel(): WorkbenchModel {
    const main = mainMarkdownView(this.app);
    const loadable = speakEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness }) === this.settings.exportEngineId;
    return workbenchModel({
      noteName: main?.file.basename ?? null,
      playback: this.speaker.getState(),
      playbackError: this.playbackError,
      voices: this.system.listVoices(),
      voiceUri: this.settings.speakVoiceUri,
      rate: this.settings.speakRate,
      loadableVoice: loadable ? this.selectedDescriptor().label : null,
      canSpeak: loadable || this.systemSpeechAvailable,
      exportEnabled: this.settings.exportEnabled,
      exportDesktopOnly: Platform.isMobile,
      exportReady: exportEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness }) !== null,
      exportRun: this.exportState,
      exportOutcome: this.exportOutcome !== null && this.exportOutcome.file === main?.file ? this.exportOutcome.result : null,
      transcribeEnabled: this.settings.transcribeEnabled,
      audioFiles: main ? embeddedFiles(this.app, main.file, (f) => isAudioPath(f.path)).map((f) => ({ path: f.path, name: f.name })) : [],
      transcribing: new Set([...this.transcribing].map((f) => f.path)),
      dictation: {
        enabled: this.settings.dictationEnabled,
        desktopOnly: Platform.isMobile,
        status: this.dictation.status,
        speaking: this.dictation.speaking,
        draft: this.dictationDraft,
        failure: this.dictationFailure,
        canEndNow: this.dictation.canEndNow,
      },
    });
  }

  private workbenchHost(): WorkbenchHost {
    const setSetting = (key: "speakVoiceUri" | "speakRate", value: string | number): void => {
      // Derselbe Weg wie im Einstellungs-Tab (Grenzen, Speichern, Meldung); der native Renderer merkt sich seine Zeilen und wird nachgezogen.
      void this.settingTab.setControlValue(key, value).then(() => this.settingTab.refresh());
    };
    return {
      model: () => this.workbenchModel(),
      speak: (scope) => void this.speakActive(scope, "panel"),
      togglePause: () => this.speaker.togglePause(),
      stopReading: () => this.speaker.stop(),
      setVoice: (uri) => setSetting("speakVoiceUri", uri),
      setRate: (rate) => setSetting("speakRate", rate),
      exportWav: (scope) => {
        if (isBusy(this.exportState) || exportEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness }) === null) return;
        void this.exportActive(scope, "panel");
      },
      cancelExport: () => this.exportController?.abort(),
      transcribe: (path) => {
        if (!this.settings.transcribeEnabled) return;
        const file = this.app.vault.getFileByPath(path);
        if (file !== null) void this.transcribeAudio(file);
      },
      startDictation: () => { this.startDictation(); },
      stopDictation: () => { this.dictation.stop(); },
      pressDictationStop: () => { this.pressDictationStop(); },
      setDictationDraft: (text) => {
        this.dictationDraft = text;
        this.emit();
      },
      insertDictation: () => void this.insertDictation("panel"),
      discardDictation: () => {
        this.dictationDraft = "";
        this.dictationFailure = null;
        this.emit();
      },
      openSettings: () => {
        if (!openPluginSettings(this.app, this.plugin.manifest.id)) new Notice(t("view.settingsUnavailable"));
      },
      onChange: (cb) => this.changes.on(cb),
    };
  }

  private cliHost(): AudioCliHost {
    return {
      settings: () => this.settings,
      playback: () => this.speaker.getState(),
      exportRun: () => this.exportState,
      downloadRun: () => this.download.state,
      spokenWordRunning: () => this.ttsFileBusy,
      voiceReadiness: () => this.readiness,
      systemVoiceAvailable: () => this.systemSpeechAvailable,
      togglePause: () => this.speaker.togglePause(),
      stop: () => this.stopAll(),
      voiceRemoval: () => this.voiceRemoval(),
      voices: () => this.voiceList(),
      removeVoice: async () => {
        await this.removeSelectedVoice();
        this.settingTab.refresh();
      },
      transcribe: (vaultPath) => this.api.transcribe(vaultPath),
      timers: realClock,
    };
  }

  private async refreshReadiness(): Promise<EngineReadiness> {
    const next = await this.piper.readiness();
    if (next !== this.readiness) {
      this.readiness = next;
      this.emit();
    }
    return this.readiness;
  }

  // ── Download ─────────────────────────────────────────────────────────────
  private async startDownload(): Promise<void> {
    if (isBusy(this.download.state)) return;
    const controller = new AbortController();
    this.download = { state: begin("downloading"), controller };
    let lastRefresh = 0;
    const setState = (s: RunState, force = false): void => {
      this.download.state = s;
      this.statusBar.setRun(s);
      const now = Date.now();
      if (force || now - lastRefresh > 250) {
        lastRefresh = now;
        this.settingTab.refresh();
      }
    };
    try {
      await this.store.download(
        this.selectedDescriptor(),
        (p) => setState(progress(this.download.state, "downloading", p.overallReceived, p.overallTotal)),
        controller.signal,
      );
      setState(finish(this.download.state, "ok"), true);
    } catch (err) {
      if (controller.signal.aborted) setState(abort(this.download.state), true);
      else setState(fail(this.download.state, errorMessage(err)), true);
    } finally {
      this.download.controller = null;
      await this.refreshReadiness();
      this.statusBar.setRun(IDLE);
      this.settingTab.refresh();
    }
  }

  // ── Umschrift (Audiodatei → Text) ────────────────────────────────────────
  /**
   * Der Dienst wird **vorgefunden, nie gestartet** — ein `child_process` kostet
   * die Store-Bestnote. Läuft er nicht, sagt das die Meldung; mehr passiert nicht.
   */
  private makeTranscriber(): Transcriber {
    return new Transcriber({
      baseUrl: () => this.settings.transcribeServiceUrl,
      request: serviceRequest(),
      decode: async (bytes) => {
        // Der Renderer kann webm/opus und m4a/aac, der Dienst nicht (gemessen).
        const ctx = new AudioContext();
        try {
          const buffer = await ctx.decodeAudioData(bytes);
          const channels: Float32Array[] = [];
          for (let i = 0; i < buffer.numberOfChannels; i++) channels.push(buffer.getChannelData(i));
          return { channels, sampleRate: buffer.sampleRate };
        } finally {
          void ctx.close();
        }
      },
    });
  }

  // ── Live-Diktat (Mikrofon → Dienst → Vorschau → Cursor) ──────────────────
  private makeDictation(): LiveDictation {
    return new LiveDictation({
      baseUrl: () => this.settings.transcribeServiceUrl,
      createSocket: (url) => new WebSocket(url) as unknown as DictationSocket,
      recorder: {
        getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
        MediaRecorderCtor: window.MediaRecorder,
        createAudioContext: () => new AudioContext({ sampleRate: 16000 }),
        createWorkletModuleUrl: (source) => URL.createObjectURL(new Blob([source], { type: "text/javascript" })),
        ...(typeof AudioWorkletNode !== "undefined" ? { AudioWorkletNodeCtor: AudioWorkletNode } : {}),
        setInterval: (fn, ms) => window.setInterval(fn, ms),
        clearInterval: (id) => window.clearInterval(id),
        now: () => performance.now(),
      },
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (id) => window.clearTimeout(id),
      onState: () => {
        this.showDictationStatus(this.dictation.status !== "idle");
        this.emit();
      },
      onSegment: (text) => {
        const draft = this.dictationDraft;
        this.dictationDraft = joinDictation(draft, text);
        this.emit();
      },
      onFailure: (failure) => {
        this.dictationFailure = failure;
        new Notice(dictationFailureText(failure));
        this.emit();
      },
    });
  }

  private showDictationStatus(on: boolean): void {
    this.statusBar.setDictating(on);
    if (on) this.releaseDictationStatus ??= this.statusItem.reveal();
    else {
      this.releaseDictationStatus?.();
      this.releaseDictationStatus = null;
    }
  }

  private startDictation(): void {
    if (this.disposed || !this.settings.dictationEnabled || Platform.isMobile) return;
    this.dictationFailure = null;
    this.dictation.start();
  }

  /** Beenden-Knopf und Tastenkürzel. Nur sie dürfen den hängenden Abschluss abbrechen; Ansicht zu, Abschalten und „alles anhalten“ rufen `stop()` und lassen den letzten Satz ankommen. */
  private pressDictationStop(): void {
    if (this.dictation.status !== "finishing") { this.dictation.stop(); return; }
    if (!this.dictation.canEndNow) return;
    this.dictation.endNow();
    // Auch das Tastenkürzel landet hier, oft um neu zu diktieren: ohne Meldung fiele nicht auf, dass der letzte Satz fehlt.
    new Notice(t("notice.dictationEndedEarly"));
  }

  private get dictationDraft(): string { return this.draftText; }

  /** Jede Änderung geht sofort auf das Gerät. */
  private set dictationDraft(text: string) { this.keepDictation(text, this.unsavedText); }

  /** Ist auf dem Gerät kein Platz, sagt es eine Meldung, solange es dabei bleibt nur einmal. */
  private keepDictation(draft: string, unsaved: string): void {
    this.draftText = draft;
    this.unsavedText = unsaved;
    const text = joinDictation(unsaved, draft);
    const wasStored = this.draftStored;
    this.draftStored = this.storedDraft.set(text).ok;
    if (wasStored && !this.draftStored && text.trim() !== "") new Notice(t("notice.dictationNotKept"), 0);
  }

  /** Beim Ausschalten und beim Update liegt der Entwurf auf dem Gerät und ist danach wieder da. Ging das Ablegen nicht: in die Zwischenablage, und wenn auch das nicht geht (Fenster ohne Fokus), in einen Dialog.
   *  Meldung und Dialog gehören Obsidian und überleben das Entladen. Das Beenden von Obsidian selbst entlädt Plugins nicht. */
  private rescueDictationDraft(): void {
    const text = this.draftText;
    // Nur hier im Speicher leeren, nicht auf dem Gerät: Ein Einfügen, das noch auf die Notiz wartet, liest danach nichts mehr und schreibt nicht doppelt.
    // Steht der Text schon im Editor, legt das Einfügen am Ende selbst ab, was übrig ist, und braucht dafür die Sätze, die seither dazukamen.
    if (this.unsavedText === "") this.draftText = "";
    if (text.trim() === "") return;
    if (this.draftStored) {
      new Notice(t("notice.dictationKept"));
      return;
    }
    void copyToClipboard(text, {
      failedMessage: null,
      onCopied: () => { new Notice(t("notice.dictationRescued"), 0); },
      onFailed: () => { this.showDictation(t("dictation.rescue.message"), text); },
    });
  }

  /** Fügt den Vorschau-Text hinter dem Cursor (bzw. der Markierung, die stehen bleibt) ein. Im Lesemodus wird nichts geschrieben, der Text bleibt.
   *  Der Entwurf wird erst geleert, wenn der Text in der Notiz steht, und kommt zurück, wenn die Notiz nicht nachweislich gesichert ist. */
  private async insertDictation(from: "command" | "panel"): Promise<void> {
    if (this.insertingDictation || this.dictationDraft.trim() === "" || this.dictation.status === "finishing") return;
    const view = from === "panel" ? (mainMarkdownView(this.app)?.view ?? null) : (this.commandView()?.view ?? null);
    if (view === null || view.file === null) {
      new Notice(t("notice.noMarkdownView"));
      return;
    }
    if (view.getMode() !== "source") {
      new Notice(t("notice.dictationReadingMode"));
      return;
    }
    const { file } = view;
    this.insertingDictation = true;
    /** `offer`: die Notiz ist weg oder nicht sicher gesichert, dann wird der Text selbst angeboten. Sonst genügt die Meldung. */
    let problem: { message: string; offer: boolean } | null = null;
    try {
      const r = await writeInView(obsidianWritePorts(this.app), view, file, (editor) => {
        // Erst jetzt lesen: Während des Wartens kommen weitere Sätze an, oder der Entwurf wurde geändert, verworfen, beim Abschalten gerettet.
        const text = joinDictation(this.unsavedText, this.draftText).trim();
        if (text === "") return { outcome: null, change: null };
        const change = proseAt(editor, text);
        // Ab hier gehört ein neuer Satz in den nächsten Entwurf, auch solange Obsidian die Notiz noch sichert.
        this.keepDictation("", text);
        return { outcome: null, change };
      });
      if (r.kind === "done" && r.persisted) {
        if (this.unsavedText !== "") this.keepDictation(this.draftText, "");
      } else if (r.kind === "done") {
        if (this.unsavedText !== "") problem = { message: t("notice.dictationUnsaved", file.basename), offer: true };
      } else if (r.kind === "error") problem = { message: r.reason === "write-failed" ? t("notice.dictationUnsaved", file.basename) : errorMessage(r.error), offer: true };
      else problem = view.file === file ? { message: t("notice.dictationReadingMode"), offer: false } : { message: t("notice.dictationNotInserted", file.basename), offer: true };
    } catch (error) {
      problem = { message: fenceRefusal(error, getLang() === "de" ? INSERT_STRINGS_DE : INSERT_STRINGS_EN) ?? errorMessage(error), offer: false };
    } finally {
      this.insertingDictation = false;
      // Nur wenn etwas zurückkommt: Nach dem Abschalten ist der Entwurf hier leer, auf dem Gerät liegt er noch.
      if (this.unsavedText !== "") this.keepDictation(joinDictation(this.unsavedText, this.draftText), "");
      this.emit();
    }
    const text = this.dictationDraft.trim();
    if (problem === null || text === "") return;
    // Der Entwurf bleibt; aus der Werkbank steht er direkt neben dem Knopf, beim Befehl ist sie vielleicht zu, dann zeigt ihn der Dialog.
    if (problem.offer && from === "command") this.showDictation(problem.message, text);
    else new Notice(problem.message);
  }

  private showDictation(message: string, text: string): void {
    void showText(this.app, { title: t("view.dictation.draft"), message, text, copyLabel: t("dictation.rescue.copy"), copiedMessage: t("dictation.rescue.copied"), closeLabel: t("dictation.rescue.close") });
  }

  private registerTranscribeMenu(): void {
    this.plugin.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!this.settings.transcribeEnabled) return;
        if (!(file instanceof TFile) || !isAudioPath(file.path)) return;
        menu.addItem((item) => item.setTitle(t("menu.transcribe")).setIcon("captions").onClick(() => void this.transcribeAudio(file)));
      }),
    );
  }

  /** Belegt eine Datei für eine Umschrift; der Rückgabewert gibt sie frei, `null` heißt: sie läuft schon. Nicht `createRunSlot` aus code-kit: der kennt einen Lauf insgesamt, hier darf je Datei einer laufen. */
  private claimTranscription(file: TFile): (() => void) | null {
    if (this.transcribing.has(file)) return null;
    this.transcribing.add(file);
    this.emit();
    return () => {
      this.transcribing.delete(file);
      this.emit();
    };
  }

  /** Datei umschreiben und dabei als beschäftigt führen: Dateimenü und Werkbank gehen denselben Weg, die Plugin-API belegt dieselbe Sperre. */
  private async transcribeAudio(file: TFile): Promise<void> {
    const release = this.claimTranscription(file);
    if (release === null) {
      new Notice(t("notice.transcribeBusy", file.name));
      return;
    }
    try {
      await this.runTranscription(file);
    } finally {
      release();
    }
  }

  private async runTranscription(file: TFile): Promise<void> {
    // Der Kurzbefehl-Weg hat keine persistente Bereitschaftsabfrage wie der Dienst
    // (kein `health`) — er läuft one-shot und meldet Nichterreichbarkeit erst im Ergebnis.
    if (this.settings.transcribeBackend === "localhost") {
      const health = await this.transcriber.health();
      if (health.state === "nicht_erreichbar") {
        new Notice(t("notice.transcribeNoService"));
        return;
      }
      // `zustand` ist KEIN Gate — massgeblich ist, ob eine Engine geladen ist.
      if (!health.canTranscribe) {
        new Notice(t("notice.transcribeNotReady", health.detail));
        return;
      }
    }

    new Notice(t("notice.transcribeRunning", file.name));
    try {
      const outcome =
        this.settings.transcribeBackend === "shortcuts"
          ? await this.shortcutsTranscriber.transcribePath(file.path)
          : await this.transcriber.transcribeFile(await this.app.vault.readBinary(file));
      if (!outcome.ok) {
        new Notice(t("notice.transcribeFailed", outcome.detail !== "" ? outcome.detail : outcome.kind));
        return;
      }
      // Kit-Baustein „Notiz anlegen“: Name nach der Dateinamen-Richtlinie, ein belegter Name wird ` 2` (wie in der Plugin-Familie).
      const made = await createNote(this.app, { folder: file.parent?.path ?? "", name: file.basename, content: transcriptNote(outcome.text, file.name), caller: this.plugin.manifest.id, origin: "foreign" });
      if (!made.ok) throw new Error(made.message);
      const note = made.file;
      // Kit `openNote`: neuer Tab wie bisher `getLeaf(true)`; ein Fehlschlag kommt als Wert und geht in dieselbe Meldung.
      const opened = await openNote(this.app, note, { where: "tab" });
      if (!opened.ok) throw new Error(opened.reason === "failed" ? opened.message : opened.reason);
      new Notice(t("notice.transcribed", note.name));
    } catch (error) {
      new Notice(error instanceof TranscribeTimeoutError ? t("notice.transcribeTimeout", String(error.minutes)) : t("notice.transcribeFailed", errorMessage(error)));
    }
  }

  // ── Kommandos ────────────────────────────────────────────────────────────
  private registerCommands(): void {
    this.plugin.addCommand({
      id: "toggle-dictation",
      name: t("cmd.toggleDictation"),
      checkCallback: (checking) => {
        const can = this.settings.dictationEnabled && !Platform.isMobile;
        if (checking || !can) return can;
        if (this.dictation.status === "idle") void openWorkbench(this.app).then(() => { this.startDictation(); });
        else this.pressDictationStop();
        return true;
      },
    });
    this.plugin.addCommand({
      id: "insert-dictation",
      name: t("cmd.insertDictation"),
      checkCallback: (checking) => {
        const can = this.dictationDraft.trim() !== "" && this.dictation.status !== "finishing" && this.commandView() !== null;
        if (!checking && can) void this.insertDictation("command");
        return can;
      },
    });
    addOpenSidebarCommand(this.plugin, { id: "open-view", lang: getLang(), open: () => void openWorkbench(this.app) });
    this.plugin.addCommand({ id: "speak-note", name: t("cmd.speakNote"), callback: () => void this.speakActive("note") });
    this.plugin.addCommand({ id: "speak-selection", name: t("cmd.speakSelection"), callback: () => void this.speakActive("selection") });
    this.plugin.addCommand({ id: "speak-toggle-pause", name: t("cmd.togglePause"), callback: () => this.speaker.togglePause() });
    this.plugin.addCommand({ id: "speak-stop", name: t("cmd.stop"), callback: () => this.stopAll() });
    this.plugin.addCommand({
      id: "export-note-wav",
      name: t("cmd.exportNote"),
      checkCallback: (checking) => this.exportCommand(checking, "note"),
    });
    this.plugin.addCommand({
      id: "export-selection-wav",
      name: t("cmd.exportSelection"),
      checkCallback: (checking) => this.exportCommand(checking, "selection"),
    });
    this.plugin.addCommand({
      id: "tts-file-note",
      name: t("cmd.ttsFileNote"),
      checkCallback: (checking) => this.ttsFileCommand(checking, "note"),
    });
    this.plugin.addCommand({
      id: "tts-file-selection",
      name: t("cmd.ttsFileSelection"),
      checkCallback: (checking) => this.ttsFileCommand(checking, "selection"),
    });
  }

  /** Die Notiz eines Befehls: die aktive Markdown-Ansicht. Hat die Werkbank den Fokus (frisch geöffnet oder eben bedient), gilt wie in ihr selbst die Notiz im Hauptbereich;
   *  sonst nähme das Öffnen der Werkbank den Befehlen die Notiz. Jede andere Ansicht mit Fokus bleibt wie bisher „keine Notiz“. */
  private commandView(): { view: MarkdownView; fromWorkbench: boolean } | null {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active !== null) return { view: active, fromWorkbench: false };
    if (this.app.workspace.getActiveViewOfType(AudioWorkbenchView) === null) return null;
    const main = mainMarkdownView(this.app)?.view ?? null;
    return main === null ? null : { view: main, fromWorkbench: true };
  }

  private ttsFileCommand(checking: boolean, scope: "note" | "selection"): boolean {
    const can = this.settings.ttsShortcutEnabled && this.commandView() !== null && !this.ttsFileBusy;
    if (!checking && can) void this.ttsFileActive(scope);
    return can;
  }

  private async ttsFileActive(scope: "note" | "selection"): Promise<void> {
    const src = this.activeSource(scope, "command");
    if (!src) return;
    this.ttsFileBusy = true;
    new Notice(t("notice.ttsFileRunning"));
    try {
      const noteFolder = src.file.parent?.path === "/" ? "" : (src.file.parent?.path ?? "");
      const path = await speakViaShortcut(
        src.text,
        {
          bridge: this.shortcutsBridge,
          shortcutName: () => this.settings.ttsShortcutName,
          timeoutMs: () => this.settings.ttsShortcutTimeoutMs,
          targetFolder: () => (this.settings.ttsShortcutFolder.trim() !== "" ? this.settings.ttsShortcutFolder.trim() : noteFolder),
          now: () => Date.now(),
        },
        src.file.basename,
      );
      new Notice(t("notice.ttsFileSaved", path));
    } catch (err) {
      if (err instanceof ShortcutTtsError && err.code === "empty") new Notice(t("notice.empty"));
      else new Notice(t("notice.ttsFileFailed", errorMessage(err)));
    } finally {
      this.ttsFileBusy = false;
    }
  }

  /** Setzt den Link zur WAV-Datei hinter den Cursor. Steht er danach nicht sicher in der Notiz, kommt die Meldung dazu zurück, sonst `null`. */
  private async insertExportLink(view: MarkdownView, file: TFile, path: string): Promise<string | null> {
    // Derselbe Editor trägt nach einem Notizwechsel im selben Tab eine andere Datei, und im Lesemodus ist er nicht der angezeigte Puffer: In beiden Fällen schreibt `insertIntoNote` nichts.
    try {
      const r = await insertIntoNote(obsidianWritePorts(this.app), view, file, `\n![[${path}]]\n`);
      if (r.kind === "inserted") return r.persisted ? null : t("notice.linkUnsaved", file.basename);
      if (r.kind === "switched") return t("notice.linkNotInserted");
      return r.reason === "write-failed" ? t("notice.linkUnsaved", file.basename) : t("notice.linkRefused", errorMessage(r.error));
    } catch (error) {
      // Der Cursor steht in einem Codeblock ohne Ende: Dort wäre es kein Link.
      if (fenceRefusal(error, INSERT_STRINGS_EN) === null) throw error;
      return t("notice.linkNotInserted");
    }
  }

  private exportCommand(checking: boolean, scope: "note" | "selection"): boolean {
    const engineId = exportEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness });
    const can = this.commandView() !== null && engineId !== null && !isBusy(this.exportState);
    if (!checking && can) void this.exportActive(scope);
    return can;
  }

  private stopAll(): void {
    this.dictation.stop();
    this.speaker.stop();
    this.exportController?.abort();
    this.download.controller?.abort();
  }

  /** `command`: die Notiz des Befehls ({@link commandView}). `panel`: die Notiz, in der der Nutzer zuletzt war (die Seitenleiste hat den Fokus, `getActiveViewOfType` ist dort `null`). */
  private activeSource(scope: SpeakScope, from: "command" | "panel"): { view: MarkdownView; file: TFile; editor: Editor; text: string } | null {
    const command = from === "command" ? this.commandView() : null;
    const view = from === "panel" ? (mainMarkdownView(this.app)?.view ?? null) : (command?.view ?? null);
    if (!view || !view.file) {
      new Notice(t("notice.noMarkdownView"));
      return null;
    }
    const editor = view.editor;
    if (scope === "selection") {
      // Auch der Befehl in der Notiz: im Lesemodus trägt der Editor noch die Markierung von vor dem Umschalten.
      const sel = noteSelection(view);
      if (sel.trim() === "") {
        new Notice(t("notice.noSelection"));
        return null;
      }
      return { view, file: view.file, editor, text: sel };
    }
    // Im Lesemodus bleibt der Editor auf dem Stand vor einer Änderung von außen stehen (gemessen, Obsidian 1.15.1); die Ansicht trägt den angezeigten.
    return { view, file: view.file, editor, text: view.getMode() === "source" ? editor.getValue() : view.getViewData() };
  }

  private async speakActive(scope: SpeakScope, from: "command" | "panel" = "command"): Promise<void> {
    const src = this.activeSource(scope, from);
    if (!src) return;
    const useLoadable = speakEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness }) === this.settings.exportEngineId;
    // Ohne diesen Guard würde ein Versuch, mit der Systemstimme zu sprechen, auf einer Plattform
    // ohne `speechSynthesis` lautlos hängen (NULL_SYNTH.speak() ist ein No-op, das nie `onend`
    // ruft) — der bestehende SpeakerError("engine-unavailable")-Pfad meldet es stattdessen sofort.
    if (!useLoadable && !this.systemSpeechAvailable) {
      this.failPlayback(t("notice.engineUnavailable"));
      return;
    }
    this.playbackError = null;
    try {
      await this.speaker.speak(src.text, this.settings, useLoadable);
    } catch (err) {
      if (err instanceof SpeakerError) {
        if (err.code === "empty") new Notice(t("notice.empty"));
        else this.failPlayback(t("notice.engineUnavailable"));
        return;
      }
      this.failPlayback(t("notice.speakFailed", errorMessage(err)));
      void this.refreshReadiness();
    }
  }

  /** Meldet den Fehler als Hinweis und lässt ihn in der Werkbank stehen, bis wieder vorgelesen wird. */
  private failPlayback(message: string): void {
    new Notice(message);
    this.playbackError = message;
    this.emit();
  }

  private vaultPort(): VaultPort {
    const vault = this.app.vault;
    return {
      // Ein Pfad, den gerade ein anderer Schreiber anlegt (Kit-Reservierung, auch aus einem anderen Plugin), gilt als belegt.
      // `getAbstractFileByPath`: Belegungsprobe, auch ein Ordner belegt den Namen (`getFileByPath` sähe ihn nicht).
      exists: (path) => vault.getAbstractFileByPath(path) !== null || pathReserved(this.app, path) !== null,
      reserve: (path) => reservePath(this.app, path),
      folderExists: (path) => vault.getFolderByPath(path) !== null,
      createFolder: async (path) => {
        await ensureDir(vault.adapter, path);
      },
      createBinary: async (path, data) => {
        const buf = new ArrayBuffer(data.byteLength);
        new Uint8Array(buf).set(data);
        await vault.createBinary(path, buf);
      },
    };
  }

  /** Anbieter-API v1 — abstrahiert über Backends (Piper/localhost auf dem Desktop, Kurzbefehl
   *  mobil), nie über die Brücke; die Auswahllogik selbst lebt in plugin-api.ts, hier stehen nur
   *  die konkreten Backend-Aufrufe. */
  private makeAudioProviderApi(): AudioProviderApi {
    return createAudioProviderApi({
      transcribeEnabled: () => this.settings.transcribeEnabled,
      claimTranscription: (vaultPath) => {
        const file = this.app.vault.getFileByPath(vaultPath);
        return file === null ? () => {} : this.claimTranscription(file);
      },
      transcribeBackend: () => this.settings.transcribeBackend,
      transcribeLocalhostReady: async () => {
        const health = await this.transcriber.health();
        if (health.state === "nicht_erreichbar") return { ok: false, message: t("notice.transcribeNoService") };
        if (!health.canTranscribe) return { ok: false, message: health.detail };
        return { ok: true };
      },
      readVaultBytes: async (vaultPath) => {
        const file = this.app.vault.getFileByPath(vaultPath);
        if (file === null) return null;
        return this.app.vault.readBinary(file);
      },
      transcribeLocalhost: (bytes) => this.transcriber.transcribeFile(bytes),
      transcribeShortcut: (vaultPath) => this.shortcutsTranscriber.transcribePath(vaultPath),
      piperReady: () => this.settings.exportEnabled && this.readiness === "ready",
      speakPiper: async (text, targetFolder, signal) => {
        const result = await runExport(
          { markdown: text, noteBasename: `audio-provider-${Date.now()}`, noteFolder: targetFolder, today: localDate(new Date()) },
          { engine: this.piper, vault: this.vaultPort(), settings: this.settings, onState: () => {} },
          signal ?? new AbortController().signal,
        );
        return result.path;
      },
      ttsShortcutEnabled: () => this.settings.ttsShortcutEnabled,
      speakShortcut: (text, targetFolder) =>
        speakViaShortcut(
          text,
          {
            bridge: this.shortcutsBridge,
            shortcutName: () => this.settings.ttsShortcutName,
            timeoutMs: () => this.settings.ttsShortcutTimeoutMs,
            targetFolder: () => targetFolder,
            now: () => Date.now(),
          },
          "audio-provider",
        ),
    });
  }

  private async exportActive(scope: SpeakScope, from: "command" | "panel" = "command"): Promise<void> {
    const src = this.activeSource(scope, from);
    if (!src) return;
    const controller = new AbortController();
    this.exportController = controller;
    const today = localDate(new Date());
    this.exportOutcome = null;
    try {
      const result = await runExport(
        { markdown: src.text, noteBasename: src.file.basename, noteFolder: src.file.parent?.path === "/" ? "" : (src.file.parent?.path ?? ""), today },
        {
          engine: this.piper,
          vault: this.vaultPort(),
          settings: this.settings,
          onState: (s) => {
            this.exportState = s;
            this.statusBar.setRun(s);
            this.emit();
          },
        },
        controller.signal,
      );
      this.exportOutcome = { file: src.file, result: { kind: "done", path: result.path } };
      new Notice(t("notice.exported", result.path, result.seconds.toFixed(1), String(result.sampleRate)));
      if (this.settings.exportInsertLink) {
        const problem = await this.insertExportLink(src.view, src.file, result.path);
        if (problem !== null) new Notice(problem);
      }
    } catch (err) {
      if (err instanceof ExportError && err.code === "aborted") {
        this.exportOutcome = { file: src.file, result: { kind: "aborted" } };
        new Notice(t("notice.exportAborted"));
      } else if (err instanceof ExportError && err.code === "empty") new Notice(t("notice.empty"));
      else {
        this.exportOutcome = { file: src.file, result: { kind: "failed", message: errorMessage(err) } };
        new Notice(t("notice.exportFailed", errorMessage(err)));
      }
      void this.refreshReadiness();
    } finally {
      this.exportController = null;
      this.exportState = IDLE;
      this.statusBar.setRun(IDLE);
      this.emit();
    }
  }
}
