// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Einstellungsseite aus der Kit-Übersicht (Einstellungs-Angleichung Runde 2): `getSettingDefinitions()` gibt nur `settingsOverviewDefinitions` aus `areas()` zurück (Hilfe-Zeile oben, ab 20 Zeilen eine
// Unterseite je Bereich). Bedingte Zeilen tragen `visible` (nicht mehr weggelassen): die Zählregel der Übersicht zählt alle deklarierten Zeilen, damit die Gestalt nicht beim Umschalten kippt.
// Zeitlimits zeigt der Tab in Sekunden und speichert Millisekunden unter dem alten Schlüssel (D8, `timeoutUnits`).
import { Platform, PluginSettingTab, Setting, type App, type Plugin, type SettingDefinitionItem, type SettingGroupItem } from "obsidian";
import { missingBytes, totalBytes, type EngineDescriptor } from "../core/engine-manifest";
import { formatBytes } from "../../../kit/format-bytes";
import type { EngineReadiness } from "../core/engines";
import type { RunState } from "../core/run-state";
import { DEFAULT_SETTINGS, normalizeSettings, SHORTCUT_TIMEOUT_MS, SPEAK_RATE, type AudioInterfaceSettings } from "../core/settings-types";
import { t } from "../strings";
import { getLang } from "../../../kit/i18n";
import { buildModelRow, type ModelRowState } from "../../../kit-obsidian/model-row";
import { FolderSuggest } from "../../../kit-obsidian/folder-suggest";
import { statusBarEnabled, statusBarSettingDefinition } from "../../../kit-obsidian/status-bar-item";
import { settingsOverviewDefinitions, installSettingsOverviewRefresh, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { shortcutNameDefinition, shortcutTimeoutDefinition, timeoutUnits } from "../../../kit-obsidian/shortcut-settings";
import { filenameTemplateSettingDefinition } from "../../../kit-obsidian/filename-template-setting";
import { AUDIO_FILENAME_OPTIONS } from "../core/file-naming";
import { settingBodyHost } from "../../../kit-obsidian/setting-body-host";
import type { AssetStatus } from "./asset-store";
import type { VoiceInfo } from "./engines/system-speech";
import { voiceChoices } from "./workbench-model";

/** Was der Tab vom Plugin braucht — als Interface, damit Tests eine Attrappe geben können. */
export interface SettingsHost {
  settings: AudioInterfaceSettings;
  saveSettings(): Promise<void>;
  listVoices(): VoiceInfo[];
  /** Die ladbaren Stimmen in Anzeigereihenfolge. */
  loadableEngines: EngineDescriptor[];
  /** Die gerade gewählte ladbare Stimme (Export + Vorlesen). */
  selectedEngine(): EngineDescriptor;
  assetBaseUrl: string;
  /** Version, unter der die Assets im Release liegen (= Plugin-Version). */
  assetVersion: string;
  /** Zustand je Stimme + die Dateinamen, die schon im Cache liegen (Worker/WASM sind geteilt —
   *  daraus rechnet der Tab, was ein Wechsel noch kostet). */
  assetOverview(): Promise<{ statuses: Record<string, AssetStatus>; cachedFiles: string[] }>;
  engineReadiness(): Promise<EngineReadiness>;
  engineError(): string | null;
  downloadState(): RunState;
  startDownload(): void;
  abortDownload(): void;
  removeAssets(): Promise<void>;
  retryEngine(): void;
  /** Wird nach jeder Wertänderung gerufen (Engine an/aus, Toggles). */
  onSettingsChanged(key: keyof AudioInterfaceSettings): void;
}

type Key = keyof AudioInterfaceSettings;
type Def = SettingGroupItem<Key>;

export class AudioInterfaceSettingTab extends PluginSettingTab {
  // Zwischengespeicherte asynchrone Zustände — getSettingDefinitions() muss synchron sein.
  private statuses: Record<string, AssetStatus> = {};
  private cachedFiles = new Set<string>();
  private readiness: EngineReadiness = "off";
  /** D8: Zeitlimits in Sekunden anzeigen, in Millisekunden unter dem alten Schlüssel speichern (keine Migration). */
  private readonly units = timeoutUnits({ transcribeShortcutTimeoutMs: "ms", ttsShortcutTimeoutMs: "ms" });

  constructor(
    app: App,
    plugin: Plugin,
    private readonly host: SettingsHost,
  ) {
    super(app, plugin);
    installSettingsOverviewRefresh(this, () => this.areas(), plugin);
  }

  // ── Die eine Wahrheit ────────────────────────────────────────────────────
  getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    return settingsOverviewDefinitions({
      help: { repo: "audio-interface" }, areas: this.areas(), lang: this.lang(),
      layout: {
        tab: this,
        value: () => this.host.settings.settingsLayout,
        onChange: async (v) => {
          const before = this.host.settings.settingsLayout;
          this.host.settings.settingsLayout = v;
          // Scheitert das Speichern, gilt weiter der gespeicherte Stand (der Baustein meldet den Fehler und zeichnet neu).
          try { await this.host.saveSettings(); } catch (e) { this.host.settings.settingsLayout = before; throw e; }
        },
      },
    }) as SettingDefinitionItem<Key>[];
  }

  private lang(): "en" | "de" { return getLang() === "de" ? "de" : "en"; }

  /** Die Bereiche der Seite: vier Fachbereiche, dann Ablage und Darstellung. Bedingte Zeilen tragen `visible`, die Zeilenmenge bleibt gleich. */
  private areas(): SettingsArea[] {
    // Immer frisch lesen: `setControlValue` ersetzt `host.settings` bei jedem Speichern; ein hier gehaltenes Objekt wäre beim erneuten Zeichnen einer Unterseite veraltet.
    const cur = (): SettingsHost["settings"] => this.host.settings;
    const lang = this.lang();
    const voices = this.host.listVoices();
    const voiceOptions: Record<string, string> = Object.fromEntries(voiceChoices(voices).map((c) => [c.value, c.label]));
    const exportOn = (): boolean => !Platform.isMobile && cur().exportEnabled;
    const transcribeOn = (): boolean => cur().transcribeEnabled;
    const transcribeShortcut = (): boolean => cur().transcribeEnabled && cur().transcribeBackend === "shortcuts";
    const ttsOn = (): boolean => cur().ttsShortcutEnabled;
    // Beide Kurzbefehle haben eine Zeile „Name“ und eine „Zeitlimit“: der Such-Alias sagt, zu welchem sie gehören.
    const transcribeAliases = [t("settings.transcribeShortcut.alias")];
    const ttsAliases = [t("settings.ttsShortcut.alias")];
    const timeout = (key: "transcribeShortcutTimeoutMs" | "ttsShortcutTimeoutMs", descKey: string, aliases: string[], visible: () => boolean): Def => ({
      ...shortcutTimeoutDefinition<Key>({
        key, aliases, defaultSeconds: DEFAULT_SETTINGS[key] / 1000, minSeconds: SHORTCUT_TIMEOUT_MS.min / 1000, maxSeconds: SHORTCUT_TIMEOUT_MS.max / 1000, desc: t(descKey), lang,
      }),
      visible,
    });
    return [
      {
        kind: "fach", name: t("settings.speak.heading"), desc: t("settings.area.speak.desc"),
        items: [
          {
            name: t("settings.speakVoiceUri.name"),
            desc: voices.length === 0 ? t("settings.speakVoiceUri.none") : t("settings.speakVoiceUri.desc"),
            control: { type: "dropdown", key: "speakVoiceUri", options: voiceOptions },
          },
          {
            name: t("settings.speakRate.name"),
            desc: t("settings.speakRate.desc"),
            control: { type: "slider", key: "speakRate", min: SPEAK_RATE.min, max: SPEAK_RATE.max, step: SPEAK_RATE.step, displayFormat: (v: number) => `${v.toFixed(1)}×` },
          },
          {
            name: t("settings.speakWithLoadable.name"),
            desc: t("settings.speakWithLoadable.desc"),
            control: { type: "toggle", key: "speakWithLoadable" },
            visible: () => cur().exportEnabled && this.readiness === "ready",
          },
        ],
      },
      {
        kind: "fach", name: t("settings.export.heading"), desc: t("settings.area.export.desc"),
        items: Platform.isMobile ? [{ name: t("settings.export.heading"), desc: t("view.export.desktopOnly") }] : [
          { name: t("settings.exportEnabled.name"), desc: t("settings.exportEnabled.desc"), control: { type: "toggle", key: "exportEnabled" } },
          {
            name: t("settings.exportEngineId.name"),
            desc: t("settings.exportEngineId.desc"),
            control: { type: "dropdown", key: "exportEngineId", options: this.exportVoiceOptions() },
            visible: exportOn,
          },
          { name: this.host.selectedEngine().label, desc: this.engineDesc(), render: (setting) => this.renderEngineRow(setting), visible: exportOn },
          {
            name: t("settings.exportProfile.name"),
            desc: t("settings.exportProfile.desc"),
            control: { type: "dropdown", key: "exportProfile", options: { "phone-8k": t("settings.exportProfile.phone8k"), native: t("settings.exportProfile.native") } },
            visible: exportOn,
          },
          { name: t("settings.exportInsertLink.name"), desc: t("settings.exportInsertLink.desc"), control: { type: "toggle", key: "exportInsertLink" }, visible: exportOn },
        ],
      },
      {
        // Opt-in wie beim Export: ohne Haken erscheint kein Kontextmenü-Eintrag und es wird nichts angesprochen.
        kind: "fach", name: t("settings.transcribe.heading"), desc: t("settings.area.transcribe.desc"),
        items: [
          // Wohin die Aufnahme geht, hängt am Backend: was der Kurzbefehl damit tut, bestimmt der Kurzbefehl.
          { name: t("settings.transcribeEnabled.name"), desc: t(cur().transcribeBackend === "shortcuts" ? "settings.transcribeEnabled.descShortcuts" : "settings.transcribeEnabled.desc"), control: { type: "toggle", key: "transcribeEnabled" } },
          {
            name: t("settings.transcribeBackend.name"),
            desc: t("settings.transcribeBackend.desc"),
            control: {
              type: "dropdown",
              key: "transcribeBackend",
              options: { localhost: t("settings.transcribeBackend.localhost"), shortcuts: t("settings.transcribeBackend.shortcuts") },
            },
            visible: transcribeOn,
          },
          {
            name: t("settings.transcribeServiceUrl.name"),
            desc: t("settings.transcribeServiceUrl.desc"),
            control: { type: "text", key: "transcribeServiceUrl" },
            visible: () => (cur().transcribeEnabled && cur().transcribeBackend === "localhost") || (!Platform.isMobile && cur().dictationEnabled),
          },
          { ...shortcutNameDefinition<Key>({ key: "transcribeShortcutName", defaultName: DEFAULT_SETTINGS.transcribeShortcutName, desc: t("settings.transcribeShortcutName.desc"), aliases: transcribeAliases, lang }), visible: transcribeShortcut },
          timeout("transcribeShortcutTimeoutMs", "settings.transcribeShortcutTimeoutMs.desc", transcribeAliases, transcribeShortcut),
          { name: t("settings.dictationEnabled.name"), desc: t("settings.dictationEnabled.desc"), control: { type: "toggle", key: "dictationEnabled" }, visible: () => !Platform.isMobile },
        ],
      },
      {
        // Drittes Opt-in, unabhängig von Export und Umschrift: TTS als Datei über den Kurzbefehl, macht das Vorlesen erstmals mobil nutzbar.
        kind: "fach", name: t("settings.tts.heading"), desc: t("settings.area.tts.desc"),
        items: [
          { name: t("settings.ttsShortcutEnabled.name"), desc: t("settings.ttsShortcutEnabled.desc"), control: { type: "toggle", key: "ttsShortcutEnabled" } },
          { ...shortcutNameDefinition<Key>({ key: "ttsShortcutName", defaultName: DEFAULT_SETTINGS.ttsShortcutName, desc: t("settings.ttsShortcutName.desc"), aliases: ttsAliases, lang }), visible: ttsOn },
          timeout("ttsShortcutTimeoutMs", "settings.ttsShortcutTimeoutMs.desc", ttsAliases, ttsOn),
        ],
      },
      {
        kind: "storage",
        items: [
          { name: t("settings.exportFolder.name"), desc: t("settings.exportFolder.desc"), render: (setting) => this.renderFolder(setting), visible: exportOn },
          // D5: Schema mit Vorschau. Dieselben Optionen wie der Export (`AUDIO_FILENAME_OPTIONS`), sonst zeigte die Vorschau etwas anderes, als entsteht.
          {
            ...filenameTemplateSettingDefinition({
              value: () => cur().exportFilePattern,
              onChange: (v) => this.setControlValue("exportFilePattern", v),
              sample: () => ({ note: t("settings.exportFilePattern.sampleNote"), date: "2026-12-06" }),
              filename: AUDIO_FILENAME_OPTIONS,
              extension: ".wav",
              placeholder: DEFAULT_SETTINGS.exportFilePattern,
              lang,
            }),
            visible: exportOn,
          },
          { name: t("settings.ttsShortcutFolder.name"), desc: t("settings.ttsShortcutFolder.desc"), control: { type: "folder", key: "ttsShortcutFolder" }, visible: ttsOn },
        ],
      },
      {
        kind: "appearance",
        items: [
          statusBarSettingDefinition({ value: () => statusBarEnabled(cur().showStatusBar), onChange: (v) => this.setControlValue("showStatusBar", v), strings: { lang } }),
        ],
      },
    ];
  }

  /** Die ladbaren Stimmen mit Größe oder „geladen“. */
  private exportVoiceOptions(): Record<string, string> {
    const options: Record<string, string> = {};
    for (const e of this.host.loadableEngines) options[e.id] = this.voiceOptionLabel(e);
    return options;
  }

  private sep(): string {
    return getLang() === "de" ? "," : ".";
  }

  /** Was der Download JETZT noch kostet: die geteilte Laufzeit zählt nur, wenn sie fehlt. */
  private size(engine: EngineDescriptor = this.host.selectedEngine()): string {
    return formatBytes(missingBytes(engine, this.cachedFiles), { decimalSeparator: this.sep() });
  }

  private voiceOptionLabel(e: EngineDescriptor): string {
    if (this.statuses[e.id] === "complete") return `${e.label} · ${t("settings.exportEngineId.loaded")}`;
    return `${e.label} · ${this.size(e)}`;
  }

  private engineDesc(): string {
    const d = this.host.selectedEngine();
    return t("settings.engine.desc", formatBytes(totalBytes(d), { decimalSeparator: this.sep() }), this.host.assetBaseUrl, d.licenseSummary);
  }

  /** Engine-Zeile (Kit `buildModelRow`): Status, Fortschritt und genau die Knöpfe, die im Zustand sinnvoll sind. */
  private renderEngineRow(setting: Setting): void {
    const engine = this.host.selectedEngine();
    buildModelRow(settingBodyHost(setting), {
      app: this.app,
      name: engine.label,
      desc: this.engineDesc(),
      confirmMessage: t("settings.engine.removeConfirm"),
      strings: { lang: getLang() === "de" ? "de" : "en" },
      port: {
        state: () => this.engineState(engine),
        download: () => {
          if (this.readiness !== "unavailable") {
            this.host.startDownload();
            return;
          }
          this.host.retryEngine();
          this.refresh();
        },
        abort: () => this.host.abortDownload(),
        remove: async () => {
          await this.host.removeAssets();
          this.refresh();
        },
      },
    });
  }

  private engineState(engine: EngineDescriptor): ModelRowState {
    const dl = this.host.downloadState();
    const status = this.statuses[engine.id];
    if (dl.status === "running") {
      const bytes = (n: number) => formatBytes(n, { decimalSeparator: this.sep() });
      return { phase: "loading", done: dl.done, total: dl.total, detail: t("settings.engine.downloading", bytes(dl.done), bytes(dl.total)) };
    }
    if (this.readiness === "unavailable") return { phase: "error", message: this.host.engineError() ?? "?", hasFiles: true };
    if (dl.status === "failed") return { phase: "error", message: dl.message, hasFiles: status === "complete" || status === "partial" };
    if (status === "complete") return { phase: "ready", detail: `v${this.host.assetVersion}` };
    // „Teilweise“ nur, wenn von dieser Stimme selbst schon etwas da ist: liegt bloß die geteilte Laufzeit, fehlt die Stimme, und der Knopf nennt die Größe.
    return { phase: status === "partial" && this.hasOwnFiles(engine) ? "partial" : "missing", size: this.size(engine) };
  }

  private hasOwnFiles(engine: EngineDescriptor): boolean {
    const shared = new Set(this.host.loadableEngines.filter((e) => e.id !== engine.id).flatMap((e) => e.assets.map((a) => a.fileName)));
    return engine.assets.some((a) => !shared.has(a.fileName) && this.cachedFiles.has(a.fileName));
  }

  private renderFolder(setting: Setting): void {
    setting.addText((text) => {
      text.setValue(this.host.settings.exportFolder).onChange((v) => void this.setControlValue("exportFolder", v));
      new FolderSuggest(this.app, text.inputEl);
    });
  }

  getControlValue(key: string): unknown {
    return this.units.toDisplay(key, (this.host.settings as unknown as Record<string, unknown>)[key]);
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    // Immer durch normalizeSettings: einzige Stelle, die Müllwerte abfängt (der deklarative Host
    // prüft nur den Typ, nicht unsere Grenzen). Zeitlimits kommen in Sekunden und werden vorher in Millisekunden gewandelt.
    this.host.settings = normalizeSettings({ ...this.host.settings, [key]: this.units.toStored(key, value) });
    await this.host.saveSettings();
    this.host.onSettingsChanged(key as keyof AudioInterfaceSettings);
    // Diese Schlüssel ändern, WELCHE Zeilen der Tab zeigt (Engine-Zeile, Vorlese-Toggle, bedingte
    // Umschrift-/TTS-Zeilen) — der deklarative Host zeichnet von sich aus nur den geänderten
    // Regler neu.
    if (key === "exportEnabled" || key === "exportEngineId" || key === "transcribeEnabled" || key === "transcribeBackend" || key === "ttsShortcutEnabled" || key === "dictationEnabled") this.refresh();
  }

  /** Zustände frisch lesen (Cache API, Engine) und den Tab neu zeichnen — nie aus gespeicherten Werten. */
  refresh(): void {
    void Promise.all([this.host.assetOverview(), this.host.engineReadiness()]).then(([overview, readiness]) => {
      this.statuses = overview.statuses;
      this.cachedFiles = new Set(overview.cachedFiles);
      this.readiness = readiness;
      this.update();
    });
  }

  /** Gemessen (Obsidian 1.13.7, 2026-08-15): beim Öffnen des Tabs ruft der Host `getSettingDefinitions()` nicht, sondern zeigt die gemerkte
   *  Zeilenliste. Bedingte Zeilen (Engine-Zeile, Export-Felder) wären sonst so alt wie der Plugin-Start; deshalb stößt `hide()` einen
   *  Refresh an, der die Zustände frisch liest und `update()` ruft. Beim Schließen läuft er ebenfalls, das ist harmlos. */
  hide(): void {
    super.hide();
    this.refresh();
  }
}
