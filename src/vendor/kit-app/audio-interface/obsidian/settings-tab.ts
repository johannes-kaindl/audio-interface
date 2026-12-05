// vendored from obsidian-kit@0.126.0, src/apps/audio-interface/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Zweigleisige Settings — EINE Wahrheit für beide Renderpfade (REGISTRY „Zweigleisige deklarative
// Settings — eine-Wahrheit-Walker"; Muster 3d-codeblocks/src/obsidian/settings.ts, Hatch-Muster
// paperless-storage/src/obsidian/settings-tab.ts). Bedingte Zeilen werden WEGGELASSEN, nicht per
// `visible` versteckt — der native 1.13-Renderer wertet `visible` an Gruppen-Items nicht aus.
import { PluginSettingTab, Setting, type App, type Plugin, type SettingDefinitionItem, type SettingGroupItem } from "obsidian";
import { missingBytes, totalBytes, type EngineDescriptor } from "../core/engine-manifest";
import { formatBytes } from "../../../kit/format-bytes";
import type { EngineReadiness } from "../core/engines";
import type { RunState } from "../core/run-state";
import { normalizeSettings, SPEAK_RATE, type AudioInterfaceSettings } from "../core/settings-types";
import { t } from "../strings";
import { getLang } from "../../../kit/i18n";
import { buildModelRow, type ModelRowState } from "../../../kit-obsidian/model-row";
import { FolderSuggest } from "../../../kit-obsidian/folder-suggest";
import { statusBarEnabled, statusBarSettingDefinition } from "../../../kit-obsidian/status-bar-item";
import { helpSettingDefinitionFor } from "../../../kit-obsidian/help-setting";
import { settingBodyHost } from "../../../kit-obsidian/setting-body-host";
import type { AssetStatus } from "./asset-store";
import type { VoiceInfo } from "./engines/system-speech";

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

  constructor(
    app: App,
    plugin: Plugin,
    private readonly host: SettingsHost,
  ) {
    super(app, plugin);
  }

  // ── Die eine Wahrheit ────────────────────────────────────────────────────
  getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    const s = this.host.settings;
    const voices = this.host.listVoices();
    const de = voices.filter((v) => v.lang.toLowerCase().startsWith("de"));
    const rest = voices.filter((v) => !v.lang.toLowerCase().startsWith("de"));
    const voiceOptions: Record<string, string> = { "": t("settings.speakVoiceUri.auto") };
    for (const v of [...de, ...rest]) voiceOptions[v.uri] = `${v.name} (${v.lang})`;

    const speakItems: Def[] = [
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
    ];
    if (s.exportEnabled && this.readiness === "ready") {
      speakItems.push({
        name: t("settings.speakWithLoadable.name"),
        desc: t("settings.speakWithLoadable.desc"),
        control: { type: "toggle", key: "speakWithLoadable" },
      });
    }
    speakItems.push(statusBarSettingDefinition({
      value: statusBarEnabled(s.showStatusBar),
      onChange: (v) => this.setControlValue("showStatusBar", v),
      strings: { lang: getLang() === "de" ? "de" : "en" },
    }));

    const exportItems: Def[] = [
      { name: t("settings.exportEnabled.name"), desc: t("settings.exportEnabled.desc"), control: { type: "toggle", key: "exportEnabled" } },
    ];
    if (s.exportEnabled) {
      const voiceOptionsForExport: Record<string, string> = {};
      for (const e of this.host.loadableEngines) voiceOptionsForExport[e.id] = this.voiceOptionLabel(e);
      exportItems.push(
        {
          name: t("settings.exportEngineId.name"),
          desc: t("settings.exportEngineId.desc"),
          control: { type: "dropdown", key: "exportEngineId", options: voiceOptionsForExport },
        },
        { name: this.host.selectedEngine().label, desc: this.engineDesc(), render: (setting) => this.renderEngineRow(setting) },
        {
          name: t("settings.exportProfile.name"),
          desc: t("settings.exportProfile.desc"),
          control: { type: "dropdown", key: "exportProfile", options: { "phone-8k": t("settings.exportProfile.phone8k"), native: t("settings.exportProfile.native") } },
        },
        { name: t("settings.exportFolder.name"), desc: t("settings.exportFolder.desc"), render: (setting) => this.renderFolder(setting) },
        { name: t("settings.exportFilePattern.name"), desc: t("settings.exportFilePattern.desc"), control: { type: "text", key: "exportFilePattern" } },
        { name: t("settings.exportInsertLink.name"), desc: t("settings.exportInsertLink.desc"), control: { type: "toggle", key: "exportInsertLink" } },
      );
    }

    // Opt-in wie beim Export: ohne Haken erscheint kein Kontextmenue-Eintrag und
    // es wird nichts angesprochen. Die Adresszeile kommt erst mit dem Haken —
    // bedingte Zeilen weglassen statt `visible:false` (AGENTS.md).
    const transcribeItems: Def[] = [
      { name: t("settings.transcribeEnabled.name"), desc: t("settings.transcribeEnabled.desc"), control: { type: "toggle", key: "transcribeEnabled" } },
    ];
    if (s.transcribeEnabled) {
      transcribeItems.push({
        name: t("settings.transcribeBackend.name"),
        desc: t("settings.transcribeBackend.desc"),
        control: {
          type: "dropdown",
          key: "transcribeBackend",
          options: { localhost: t("settings.transcribeBackend.localhost"), shortcuts: t("settings.transcribeBackend.shortcuts") },
        },
      });
      if (s.transcribeBackend === "localhost") {
        transcribeItems.push({
          name: t("settings.transcribeServiceUrl.name"),
          desc: t("settings.transcribeServiceUrl.desc"),
          control: { type: "text", key: "transcribeServiceUrl" },
        });
      } else {
        transcribeItems.push(
          { name: t("settings.transcribeShortcutName.name"), desc: t("settings.transcribeShortcutName.desc"), control: { type: "text", key: "transcribeShortcutName" } },
          {
            name: t("settings.transcribeShortcutTimeoutMs.name"),
            desc: t("settings.transcribeShortcutTimeoutMs.desc"),
            control: { type: "number", key: "transcribeShortcutTimeoutMs" },
          },
        );
      }
    }

    // Drittes Opt-in, unabhängig von Export und Umschrift: TTS als Datei über den Kurzbefehl —
    // macht das Vorlesen erstmals mobil nutzbar (bedingte Zeilen weglassen, nicht `visible:false`).
    const ttsItems: Def[] = [
      { name: t("settings.ttsShortcutEnabled.name"), desc: t("settings.ttsShortcutEnabled.desc"), control: { type: "toggle", key: "ttsShortcutEnabled" } },
    ];
    if (s.ttsShortcutEnabled) {
      ttsItems.push(
        { name: t("settings.ttsShortcutName.name"), desc: t("settings.ttsShortcutName.desc"), control: { type: "text", key: "ttsShortcutName" } },
        { name: t("settings.ttsShortcutFolder.name"), desc: t("settings.ttsShortcutFolder.desc"), control: { type: "folder", key: "ttsShortcutFolder" } },
        { name: t("settings.ttsShortcutTimeoutMs.name"), desc: t("settings.ttsShortcutTimeoutMs.desc"), control: { type: "number", key: "ttsShortcutTimeoutMs" } },
      );
    }

    return [
      // UI-STANDARD §8 help row: always the first element, before every group.
      helpSettingDefinitionFor({ repo: "audio-interface", lang: getLang() }),
      { type: "group", heading: t("settings.speak.heading"), items: speakItems },
      { type: "group", heading: t("settings.export.heading"), items: exportItems },
      { type: "group", heading: t("settings.transcribe.heading"), items: transcribeItems },
      { type: "group", heading: t("settings.tts.heading"), items: ttsItems },
    ];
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
    return (this.host.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    // Immer durch normalizeSettings: einzige Stelle, die Müllwerte abfängt (der deklarative Host
    // prüft nur den Typ, nicht unsere Grenzen).
    this.host.settings = normalizeSettings({ ...this.host.settings, [key]: value });
    await this.host.saveSettings();
    this.host.onSettingsChanged(key as keyof AudioInterfaceSettings);
    // Diese Schlüssel ändern, WELCHE Zeilen der Tab zeigt (Engine-Zeile, Vorlese-Toggle, bedingte
    // Umschrift-/TTS-Zeilen) — der deklarative Host zeichnet von sich aus nur den geänderten
    // Regler neu.
    if (key === "exportEnabled" || key === "exportEngineId" || key === "transcribeEnabled" || key === "transcribeBackend" || key === "ttsShortcutEnabled") this.refresh();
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
