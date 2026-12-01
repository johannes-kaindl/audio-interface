import { beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownView, Notice, requestUrl, TFile, WorkspaceLeaf } from "obsidian";
import { PIPER_DE_ENGINE_ID, PIPER_EN_ENGINE_ID } from "../../src/core/engine-manifest";
import type { PiperEngine } from "../../src/obsidian/engines/piper-engine";
import { makeFakeApp } from "../vendor/kit/obsidian-mock";
import AudioInterfacePlugin from "../../src/main";

// Renderer-Globals, die main.ts beim Laden anfasst — minimal gestubbt.
const fakeSynth = { getVoices: () => [{ voiceURI: "de1", name: "Anna", lang: "de-DE", localService: true }], speak: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
beforeEach(() => {
  (globalThis as unknown as { window: unknown }).window = { speechSynthesis: fakeSynth, setTimeout, clearTimeout };
  (globalThis as unknown as { activeWindow: unknown }).activeWindow = { fetch: vi.fn() };
  (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class { text: string; constructor(t: string) { this.text = t; } };
  (globalThis as unknown as { caches: unknown }).caches = { open: async () => ({ match: async () => undefined, put: async () => {}, delete: async () => true }) };
});

async function load(data: unknown = null, storedAssetBase: unknown = null) {
  const app = makeFakeApp();
  // Schlüssel festgehalten: ein anderer Trenner oder Name verwaiste den auf dem Gerät gespeicherten Wert.
  app.loadLocalStorage = (key: string) => (key === "audio-interface-asset-base" ? storedAssetBase : null);
  const plugin = new AudioInterfacePlugin(app, { id: "audio-interface", name: "Audio Interface", version: "0.1.0" } as never);
  await plugin.saveData(data);
  await plugin.onload();
  await new Promise((r) => setTimeout(r, 0));
  return { app, plugin };
}
const cmd = (plugin: AudioInterfacePlugin, id: string) => (plugin as unknown as { commands: { id: string; checkCallback?: (c: boolean) => boolean; callback?: () => void }[] }).commands.find((c) => c.id === id)!;

describe("AudioInterfacePlugin", () => {
  it("registriert acht Kommandos und einen Settings-Tab", async () => {
    const { plugin } = await load();
    const ids = (plugin as unknown as { commands: { id: string }[] }).commands.map((c) => c.id).sort();
    expect(ids).toEqual([
      "export-note-wav",
      "export-selection-wav",
      "speak-note",
      "speak-selection",
      "speak-stop",
      "speak-toggle-pause",
      "tts-file-note",
      "tts-file-selection",
    ]);
    expect((plugin as unknown as { settingTabs: unknown[] }).settingTabs.length).toBe(1);
  });
  it("Export-Kommandos sind ohne bereite Engine ausgeblendet", async () => {
    const { plugin, app } = await load({ exportEnabled: false });
    const view = new MarkdownView(new WorkspaceLeaf()); (view as unknown as { file: TFile }).file = new TFile();
    app.workspace.getActiveViewOfType.mockReturnValue(view);
    expect(cmd(plugin, "export-note-wav").checkCallback!(true)).toBe(false);
  });
  it("Export-Kommandos erscheinen mit Opt-in + bereiter Engine und Markdown-View", async () => {
    const { plugin, app } = await load({ exportEnabled: true });
    (plugin as unknown as { readiness: string }).readiness = "ready";
    expect(cmd(plugin, "export-note-wav").checkCallback!(true)).toBe(false); // keine View
    const view = new MarkdownView(new WorkspaceLeaf()); (view as unknown as { file: TFile }).file = new TFile();
    app.workspace.getActiveViewOfType.mockReturnValue(view);
    expect(cmd(plugin, "export-note-wav").checkCallback!(true)).toBe(true);
  });
  it("Asset-Basis aus dem lokalen Speicher: Loopback-http und https gelten, ein fremder Host nicht", async () => {
    const base = (plugin: AudioInterfacePlugin) => (plugin as unknown as { assetBaseUrl: string }).assetBaseUrl;
    const def = base((await load()).plugin);
    expect(base((await load(null, "http://127.0.0.1:8765/assets")).plugin)).toBe("http://127.0.0.1:8765/assets");
    expect(base((await load(null, "https://example.org/releases/download")).plugin)).toBe("https://example.org/releases/download");
    for (const bad of ["http://evil.test/assets", "http://127.0.0.1.evil.test/assets", "http://127.0.0.1@evil.test/assets", "http://localhost.evil.test/assets", "ftp://127.0.0.1/x", "javascript:alert(1)", "kein url"]) {
      expect(base((await load(null, bad)).plugin)).toBe(def);
    }
  });
  it("Settings werden normalisiert geladen", async () => {
    const { plugin } = await load({ speakRate: 7, exportProfile: "mp3" });
    expect(plugin.settings.speakRate).toBe(2); expect(plugin.settings.exportProfile).toBe("phone-8k");
  });
  it("ohne gespeicherte Wahl folgt die Stimme der Oberflächensprache (Mock: en)", async () => {
    const { plugin } = await load({ exportEnabled: true });
    expect(plugin.settings.exportEngineId).toBe(PIPER_EN_ENGINE_ID);
    expect(plugin.piper.id).toBe(PIPER_EN_ENGINE_ID);
  });
  it("eine gespeicherte Wahl überschreibt die Sprachvorwahl nicht", async () => {
    const { plugin } = await load({ exportEngineId: PIPER_DE_ENGINE_ID });
    expect(plugin.settings.exportEngineId).toBe(PIPER_DE_ENGINE_ID);
  });
  it("eingeschaltet ist immer nur die gewählte Stimme — beim Wechsel geht die alte aus", async () => {
    const { plugin } = await load({ exportEnabled: true, exportEngineId: PIPER_DE_ENGINE_ID });
    const engines = (plugin as unknown as { engines: Map<string, PiperEngine> }).engines;
    expect(engines.get(PIPER_DE_ENGINE_ID)!.isEnabled()).toBe(true);
    expect(engines.get(PIPER_EN_ENGINE_ID)!.isEnabled()).toBe(false);
    // wie der Nutzer: über den Settings-Tab
    const tab = (plugin as unknown as { settingTab: { setControlValue(k: string, v: unknown): Promise<void> } }).settingTab;
    await tab.setControlValue("exportEngineId", PIPER_EN_ENGINE_ID);
    expect(engines.get(PIPER_DE_ENGINE_ID)!.isEnabled()).toBe(false);
    expect(engines.get(PIPER_EN_ENGINE_ID)!.isEnabled()).toBe(true);
    expect(plugin.piper.id).toBe(PIPER_EN_ENGINE_ID);
  });
  it("Mobile-Gate: ohne speechSynthesis meldet Vorlesen mit der Systemstimme sofort, statt zu hängen", async () => {
    // NULL_SYNTH.speak() ist ein No-op ohne onend-Callback — ohne den Guard in speakActive()
    // bliebe der Statusbar auf "Reading" stehen, ohne dass je etwas passiert (kein Absturz, aber
    // auch keine Meldung — genau die stille Degradierung, die Baustein D verbietet).
    (globalThis as unknown as { window: unknown }).window = { setTimeout, clearTimeout }; // kein speechSynthesis
    const { plugin, app } = await load({ exportEnabled: false });
    const view = new MarkdownView(new WorkspaceLeaf());
    (view as unknown as { file: TFile }).file = new TFile();
    app.workspace.getActiveViewOfType.mockReturnValue(view);
    const notices = Notice as unknown as { instances: { message: unknown }[] };
    notices.instances.length = 0;

    cmd(plugin, "speak-note").callback!();
    await new Promise((r) => setTimeout(r, 0));

    expect(notices.instances).toHaveLength(1);
    expect(String(notices.instances[0]!.message)).toContain("not ready");
  });
  it("stellt die Anbieter-API v1 direkt nach onload bereit", async () => {
    const { plugin } = await load();
    expect(plugin.api.version).toBe(1);
    expect(typeof plugin.api.transcribe).toBe("function");
    expect(typeof plugin.api.speak).toBe("function");
  });
  it("Anbieter-API: transcribe() meldet not-found, wenn die Datei fehlt — Verdrahtung von readVaultBytes", async () => {
    (requestUrl as unknown as { mockResolvedValue(v: unknown): void }).mockResolvedValue({
      status: 200,
      json: { zustand: "bereit", detail: "", ursache: null, retry_sinnvoll: true, engines_geladen: ["parakeet"] },
    });
    const { plugin, app } = await load();
    app.vault.getAbstractFileByPath.mockReturnValue(null);
    expect(await plugin.api.transcribe("fehlt.m4a")).toEqual({ error: "not-found", message: "Datei nicht gefunden: fehlt.m4a" });
  });
  describe("Statusleiste", () => {
    type Item = { shown: boolean; el: { hasClass(c: string): boolean; textContent?: string } | null };
    const item = (plugin: AudioInterfacePlugin) => (plugin as unknown as { statusItem: Item }).statusItem;
    const tab = (plugin: AudioInterfacePlugin) => (plugin as unknown as { settingTab: { setControlValue(k: string, v: unknown): Promise<void> } }).settingTab;
    it("frische Installation und alte data.json ohne den Schlüssel: Eintrag steht in der Leiste", async () => {
      expect(item((await load()).plugin).shown).toBe(true);
      expect(item((await load({ speakRate: 1.3, exportEnabled: false })).plugin).shown).toBe(true);
    });
    it("gespeichertes false: Eintrag wird gar nicht angelegt", async () => {
      const { plugin } = await load({ showStatusBar: false });
      expect(item(plugin).shown).toBe(false); expect(item(plugin).el).toBeNull();
    });
    it("Umschalten hängt den Eintrag ab und legt ihn neu an, der Wert wird gespeichert; Klick-Zustand bleibt am neuen Element", async () => {
      const { plugin } = await load();
      await tab(plugin).setControlValue("showStatusBar", false);
      expect(item(plugin).shown).toBe(false);
      expect(plugin.settings.showStatusBar).toBe(false);
      expect(await plugin.loadData()).toMatchObject({ showStatusBar: false });
      await tab(plugin).setControlValue("showStatusBar", true);
      expect(item(plugin).shown).toBe(true);
      expect(item(plugin).el!.hasClass("audio-interface-status")).toBe(true);
    });
    it("Zustandsmeldungen bei ausgeschalteter Leiste brechen nichts (Sprecher meldet weiter)", async () => {
      const { plugin } = await load({ showStatusBar: false });
      expect(() => (plugin as unknown as { statusBar: { setSpeaker(s: unknown): void } }).statusBar.setSpeaker({ kind: "speaking", paused: false, engine: "builtin", done: 0, total: 2 })).not.toThrow();
      await tab(plugin).setControlValue("showStatusBar", true);
      expect(item(plugin).el!.textContent).toBe("Reading 1/2");
    });
  });
  it("onunload stoppt und gibt die Engine frei", async () => {
    const { plugin } = await load();
    const dispose = vi.spyOn(plugin.piper, "dispose"); const stop = vi.spyOn(plugin.speaker, "stop");
    plugin.onunload();
    expect(dispose).toHaveBeenCalled(); expect(stop).toHaveBeenCalled();
  });
});
