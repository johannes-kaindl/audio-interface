// vendored from obsidian-kit@0.126.0, src/apps/audio-interface/obsidian/controller.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ablauf von Audio Interface: lädt die Einstellungen, verdrahtet Stimmen, Vorlesen, Export, Umschrift, Kurzbefehle, Anbieter-API v1, Befehle, Statusleiste, CLI und Einstellungs-Tab. `plugin` trägt nur Speicher und Registrierung. */
import { getLanguage, MarkdownView, Notice, requestUrl, TFile, type App, type Editor, type Plugin } from "obsidian";
import { defaultExportEngineId, engineById, loadableEngines, type EngineDescriptor } from "../core/engine-manifest";
import { exportEngineFor, speakEngineFor, type EngineReadiness } from "../core/engines";
import { isTranscribableAudio, transcriptNote } from "../core/dictation-service";
import { abort, begin, fail, finish, IDLE, isBusy, progress, type RunState } from "../core/run-state";
import { normalizeSettings, type AudioInterfaceSettings } from "../core/settings-types";
import { t } from "../strings";
import { AssetStore, realStoreDeps, type AssetStatus } from "./asset-store";
import { audioCliActions, cliState, type AudioCliHost } from "./cli";
import { PiperEngine, type WorkerLike } from "./engines/piper-engine";
import { SystemSpeechEngine, type SynthLike } from "./engines/system-speech";
import { ExportError, runExport, type VaultPort } from "./exporter";
import { AudioContextPlayer } from "./pcm-player";
import { AudioInterfaceSettingTab, type SettingsHost } from "./settings-tab";
import { ShortcutTtsError, speakViaShortcut } from "./shortcut-tts";
import { ShortcutsTranscriber } from "./shortcuts-transcriber";
import { Speaker, SpeakerError } from "./speaker";
import { StatusBar } from "./status-bar";
import { createStatusBarItem, statusBarEnabled, type StatusBarItemHandle } from "../../../kit-obsidian/status-bar-item";
import { registerCliActions } from "../../../kit-obsidian/cli-actions";
import { Transcriber } from "./transcriber";
import { createAudioProviderApi } from "./plugin-api";
import { realClock } from "../../../kit-obsidian/clock";
import { createShortcutsBridge, type ShortcutsBridge } from "../../../kit-obsidian/shortcuts-bridge";
import type { AudioProviderApi } from "../../../kit/audio-provider";
import { isHttpsOrLoopbackUrl } from "../../../kit/loopback";
import { localDate } from "../../../kit/local-stamp";
import { errorMessage } from "../../../kit/error-message";
import { ensureDir } from "../../../kit/ensure-dir";
import { createNote } from "../../../kit-obsidian/create-note";
import { createDeviceStore } from "../../../kit-obsidian/device-store";
import { pathReserved, reservePath } from "../../../kit-obsidian/path-reservation";
import { openNote } from "../../../kit-obsidian/open-note";
import { makeBlobWorker } from "../../../kit/blob-worker";

/** Global im `obsidian://`-Namensraum (Kit-Konvention `<plugin-id>-shortcut`) — EIN Handler für
 *  beide Kurzbefehl-Fähigkeiten des Plugins (STT + TTS), nicht je Fähigkeit einer. */
const PROTOCOL_ACTION = "audio-interface-shortcut";

/** Für den GUI-Smoke überschreibbar (lokaler Asset-Server): app.saveLocalStorage("audio-interface-asset-base", url). */
const ASSET_BASE_ID = "audio-interface";
const ASSET_BASE_NAME = "asset-base";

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
        el.addEventListener("click", () => this.stopAll());
      },
    });
    this.statusBar = new StatusBar(this.statusItem);
    this.speaker = new Speaker({
      system: this.system,
      loadable: () => (this.readiness === "ready" ? this.piper : null),
      player: this.player,
      onState: (s) => this.statusBar.setSpeaker(s),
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
    this.api = this.makeAudioProviderApi();
    // The commands at the Obsidian CLI (`audio-interface:status` and the actions of `obsidian/cli.ts`); nothing on an app without the API.
    const cli = this.cliHost();
    registerCliActions(this.plugin, audioCliActions(cli), { state: () => cliState(cli) });
    this.plugin.addRibbonIcon("audio-lines", t("cmd.speakNote"), () => void this.speakActive("note"));
    void this.system.waitForVoices();
    // Der native Settings-Renderer (≥1.13) cacht die Definitionen beim addSettingTab — sobald die
    // Bereitschaft bekannt ist, einmal nachziehen.
    void this.refreshReadiness().then(() => this.settingTab.refresh());
  }

  unload(): void {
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
    for (const [id, engine] of this.engines) engine.setEnabled(this.settings.exportEnabled && id === this.settings.exportEngineId);
  }

  // ── Settings ─────────────────────────────────────────────────────────────
  async loadSettings(): Promise<void> {
    const raw: unknown = await this.plugin.loadData();
    this.settings = normalizeSettings(raw);
    // Erststart: Stimme nach Oberflächensprache vorwählen. Nur wenn NICHTS gespeichert ist — eine
    // getroffene Wahl darf ein Sprachwechsel in Obsidian nicht stillschweigend überschreiben.
    const stored = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>).exportEngineId : undefined;
    if (typeof stored !== "string") this.settings.exportEngineId = defaultExportEngineId(getLanguage());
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
      removeAssets: async () => {
        this.piper.dispose();
        await this.store.remove(this.selectedDescriptor(), loadableEngines());
        await this.refreshReadiness();
      },
      retryEngine: () => {
        this.piper.dispose();
        void this.refreshReadiness();
      },
      onSettingsChanged: (key) => {
        if (key === "showStatusBar") this.statusItem.setVisible(statusBarEnabled(this.settings.showStatusBar));
        if (key === "exportEnabled" || key === "exportEngineId") {
          // Beim Stimmenwechsel läuft evtl. noch die alte Engine — erst anhalten, dann umschalten.
          if (key === "exportEngineId") this.speaker.stop();
          this.applyEngineSelection();
          void this.refreshReadiness();
        }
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
      transcribe: (vaultPath) => this.api.transcribe(vaultPath),
      timers: realClock,
    };
  }

  private async refreshReadiness(): Promise<EngineReadiness> {
    this.readiness = await this.piper.readiness();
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
      request: async (req) => {
        // `throw: false` ist Pflicht: sonst wirft Obsidian bei 4xx/5xx, und genau
        // dort steht das `detail`, das dem Nutzer sagt, was los ist.
        const res = await requestUrl({ url: req.url, method: req.method, body: req.body, contentType: req.contentType, throw: false });
        let json: unknown = null;
        try {
          json = res.json;
        } catch {
          json = null; // fremde Software auf dem Port antwortet kein JSON
        }
        return { status: res.status, json };
      },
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

  private registerTranscribeMenu(): void {
    this.plugin.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!this.settings.transcribeEnabled) return;
        if (!(file instanceof TFile) || !isTranscribableAudio(file.path)) return;
        menu.addItem((item) => item.setTitle(t("menu.transcribe")).setIcon("captions").onClick(() => void this.transcribeAudio(file)));
      }),
    );
  }

  private async transcribeAudio(file: TFile): Promise<void> {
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
      const made = await createNote(this.app, { folder: file.parent?.path ?? "", name: file.basename, content: transcriptNote(outcome.text, file.name), caller: this.plugin.manifest.id });
      if (!made.ok) throw new Error(made.message);
      const note = made.file;
      // Kit `openNote`: neuer Tab wie bisher `getLeaf(true)`; ein Fehlschlag kommt als Wert und geht in dieselbe Meldung.
      const opened = await openNote(this.app, note, { where: "tab" });
      if (!opened.ok) throw new Error(opened.reason === "failed" ? opened.message : opened.reason);
      new Notice(t("notice.transcribed", note.name));
    } catch (error) {
      new Notice(t("notice.transcribeFailed", errorMessage(error)));
    }
  }

  // ── Kommandos ────────────────────────────────────────────────────────────
  private registerCommands(): void {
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

  private ttsFileCommand(checking: boolean, scope: "note" | "selection"): boolean {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const can = this.settings.ttsShortcutEnabled && view !== null && !this.ttsFileBusy;
    if (!checking && can) void this.ttsFileActive(scope);
    return can;
  }

  private async ttsFileActive(scope: "note" | "selection"): Promise<void> {
    const src = this.activeSource(scope);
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

  private exportCommand(checking: boolean, scope: "note" | "selection"): boolean {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const engineId = exportEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness });
    const can = view !== null && engineId !== null && !isBusy(this.exportState);
    if (!checking && can) void this.exportActive(scope);
    return can;
  }

  private stopAll(): void {
    this.speaker.stop();
    this.exportController?.abort();
    this.download.controller?.abort();
  }

  private activeSource(scope: "note" | "selection"): { view: MarkdownView; file: TFile; editor: Editor; text: string } | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) {
      new Notice(t("notice.noMarkdownView"));
      return null;
    }
    const editor = view.editor;
    if (scope === "selection") {
      const sel = editor.getSelection();
      if (sel.trim() === "") {
        new Notice(t("notice.noSelection"));
        return null;
      }
      return { view, file: view.file, editor, text: sel };
    }
    return { view, file: view.file, editor, text: editor.getValue() };
  }

  private async speakActive(scope: "note" | "selection"): Promise<void> {
    const src = this.activeSource(scope);
    if (!src) return;
    const useLoadable = speakEngineFor(this.settings, { [this.settings.exportEngineId]: this.readiness }) === this.settings.exportEngineId;
    // Ohne diesen Guard würde ein Versuch, mit der Systemstimme zu sprechen, auf einer Plattform
    // ohne `speechSynthesis` lautlos hängen (NULL_SYNTH.speak() ist ein No-op, das nie `onend`
    // ruft) — der bestehende SpeakerError("engine-unavailable")-Pfad meldet es stattdessen sofort.
    if (!useLoadable && !this.systemSpeechAvailable) {
      new Notice(t("notice.engineUnavailable"));
      return;
    }
    try {
      await this.speaker.speak(src.text, this.settings, useLoadable);
    } catch (err) {
      if (err instanceof SpeakerError) {
        new Notice(err.code === "empty" ? t("notice.empty") : t("notice.engineUnavailable"));
        return;
      }
      new Notice(t("notice.speakFailed", errorMessage(err)));
      void this.refreshReadiness();
    }
  }

  private vaultPort(): VaultPort {
    const vault = this.app.vault;
    return {
      // Ein Pfad, den gerade ein anderer Schreiber anlegt (Kit-Reservierung, auch aus einem anderen Plugin), gilt als belegt.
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
          { markdown: text, noteBasename: `audio-provider-${Date.now()}`, noteFolder: targetFolder, today: new Date().toISOString().slice(0, 10) },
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

  private async exportActive(scope: "note" | "selection"): Promise<void> {
    const src = this.activeSource(scope);
    if (!src) return;
    const controller = new AbortController();
    this.exportController = controller;
    const today = localDate(new Date());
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
          },
        },
        controller.signal,
      );
      new Notice(t("notice.exported", result.path, result.seconds.toFixed(1), String(result.sampleRate)));
      if (this.settings.exportInsertLink) {
        const cursor = src.editor.getCursor("to");
        src.editor.replaceRange(`\n![[${result.path}]]\n`, cursor);
      }
    } catch (err) {
      if (err instanceof ExportError && err.code === "aborted") new Notice(t("notice.exportAborted"));
      else if (err instanceof ExportError && err.code === "empty") new Notice(t("notice.empty"));
      else new Notice(t("notice.exportFailed", errorMessage(err)));
      void this.refreshReadiness();
    } finally {
      this.exportController = null;
      this.exportState = IDLE;
      this.statusBar.setRun(IDLE);
    }
  }
}
