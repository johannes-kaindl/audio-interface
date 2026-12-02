import { afterEach, describe, expect, it, vi } from "vitest";
import { App, Plugin } from "obsidian";
import { engineById, loadableEngines, PIPER_DE_ENGINE_ID, PIPER_EN_ENGINE_ID } from "../../src/core/engine-manifest";
import type { EngineReadiness } from "../../src/core/engines";
import { IDLE, type RunState } from "../../src/core/run-state";
import { DEFAULT_SETTINGS } from "../../src/core/settings-types";
import { initI18n } from "../../src/i18n/strings";
import type { AssetStatus } from "../../src/obsidian/asset-store";
import { AudioInterfaceSettingTab, type SettingsHost } from "../../src/obsidian/settings-tab";
import { renderSettingDefinitions } from "../../src/vendor/kit-obsidian/settings_walker";

initI18n("de");
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

function makeHost(over: Partial<SettingsHost> & { status?: AssetStatus; statuses?: Record<string, AssetStatus>; cachedFiles?: string[]; readiness?: EngineReadiness; dl?: RunState } = {}) {
  const calls = { start: 0, abort: 0, remove: 0, retry: 0, changed: [] as string[], saved: 0 };
  const host: SettingsHost = {
    settings: { ...DEFAULT_SETTINGS },
    saveSettings: async () => { calls.saved++; },
    listVoices: () => [{ uri: "en1", name: "Sam", lang: "en-US", local: true }, { uri: "de1", name: "Anna", lang: "de-DE", local: true }],
    loadableEngines: loadableEngines(),
    selectedEngine: () => engineById(host.settings.exportEngineId)!,
    assetBaseUrl: "https://github.com/x/releases/download",
    assetVersion: "0.1.0",
    assetOverview: async () => ({
      statuses: over.statuses ?? Object.fromEntries(loadableEngines().map((e) => [e.id, e.id === host.settings.exportEngineId ? (over.status ?? "missing") : "missing"])),
      cachedFiles: over.cachedFiles ?? [],
    }),
    engineReadiness: async () => over.readiness ?? "off",
    engineError: () => "wasm boom",
    downloadState: () => over.dl ?? IDLE,
    startDownload: () => { calls.start++; },
    abortDownload: () => { calls.abort++; },
    removeAssets: async () => { calls.remove++; },
    retryEngine: () => { calls.retry++; },
    onSettingsChanged: (k) => { calls.changed.push(k); },
    ...over,
  };
  return { host, calls };
}
const makeTab = (host: SettingsHost) => new AudioInterfaceSettingTab(new App() as never, new (Plugin as unknown as new () => never)(), host);
// Ohne die Hilfe-Zeile (erstes Element, eigener Test unten): die uebrigen Tests messen die Einstellungen.
/** Zeichnet die Definitionen so, wie der Host sie zeigt; `update()` (nach dem Nachladen der Zustände) zeichnet neu. */
function zeichne(tab: AudioInterfaceSettingTab): void {
  const draw = (): void => {
    (tab.containerEl as unknown as { empty(): void }).empty();
    renderSettingDefinitions(tab.containerEl, tab.getSettingDefinitions() as never, tab as never, new App() as never);
  };
  vi.spyOn(tab, "update").mockImplementation(draw);
  draw();
  tab.refresh();
}
const flat = (tab: AudioInterfaceSettingTab) => tab.getSettingDefinitions().slice(1).flatMap((g) => ("items" in g ? g.items ?? [] : [g])) as { name?: string; control?: { key: string; options?: Record<string, string> }; render?: unknown }[];
const el = (tab: AudioInterfaceSettingTab) => tab.containerEl as unknown as FakeEl;
type FakeEl = { children: FakeEl[]; className: string; textContent?: string; __component?: { textValue?: string; clickCB?: () => void } };
const rowsIn = (tab: AudioInterfaceSettingTab) => el(tab).children.filter((c) => c.className.includes("setting-item")).length;

describe("AudioInterfaceSettingTab", () => {
  it("Export aus: nur Stimme, Tempo, Export-Toggle, Umschrift-Opt-in; deutsche Stimme zuerst im Dropdown", () => {
    const { host } = makeHost(); const tab = makeTab(host);
    const items = flat(tab);
    expect(items.map((i) => i.control?.key ?? i.name)).toEqual(["speakVoiceUri", "speakRate", "Statusleiste", "exportEnabled", "transcribeEnabled", "ttsShortcutEnabled"]);
    expect(Object.keys(items[0].control!.options!)).toEqual(["", "de1", "en1"]);
  });
  it("Statusleiste: Zeile mit Schalter in der Vorlesen-Gruppe, Stand aus den Einstellungen, Umlegen speichert showStatusBar", async () => {
    const { host, calls } = makeHost(); const tab = makeTab(host);
    const row = flat(tab).find((i) => i.name === "Statusleiste") as { render: (s: unknown) => void } | undefined;
    expect(row).toBeDefined();
    let value: boolean | undefined; let onChange: ((v: boolean) => void) | undefined;
    const setting: Record<string, unknown> = {
      setName: () => setting, setDesc: () => setting,
      addToggle: (cb: (t: unknown) => void) => { const t: Record<string, unknown> = { setValue: (v: boolean) => { value = v; return t; }, onChange: (f: (v: boolean) => void) => { onChange = f; return t; } }; cb(t); return setting; },
    };
    row!.render(setting);
    expect(value).toBe(true); // Standard an
    onChange!(false);
    await flush();
    expect(host.settings.showStatusBar).toBe(false); expect(calls.saved).toBe(1); expect(calls.changed).toEqual(["showStatusBar"]);
  });
  it("Export an + missing: Engine-Zeile (Hatch) mit „Herunterladen“ und Größe, Export-Felder sichtbar", async () => {
    const { host, calls } = makeHost({ status: "missing", readiness: "needs-download" });
    host.settings.exportEnabled = true;
    const tab = makeTab(host); zeichne(tab); await flush();
    const items = flat(tab);
    expect(items.some((i) => typeof i.render === "function" && i.name?.includes("Piper"))).toBe(true);
    expect(items.map((i) => i.control?.key).filter(Boolean)).toEqual(["speakVoiceUri", "speakRate", "exportEnabled", "exportEngineId", "exportProfile", "exportFilePattern", "exportInsertLink", "transcribeEnabled", "ttsShortcutEnabled"]);
    const texts = allText(tab);
    expect(texts).toContain("Laden (");
    expect(texts).toContain("MB");
    // Klick auf den Knopf → startDownload
    const btn = findButton(tab, "Laden");
    btn.clickCB(); expect(calls.start).toBe(1);
  });
  it("complete + ready: „Bereit“ + Entfernen; speakWithLoadable-Zeile erscheint", async () => {
    const { host } = makeHost({ status: "complete", readiness: "ready" }); host.settings.exportEnabled = true;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(flat(tab).some((i) => i.control?.key === "speakWithLoadable")).toBe(true);
    expect(allText(tab)).toContain("Bereit");
    expect(allText(tab)).toContain("v0.1.0");
    expect(findButton(tab, "Entfernen")).toBeTruthy();
  });
  it("laufender Download: Fortschritt + Abbrechen", async () => {
    const { host, calls } = makeHost({ status: "partial", readiness: "needs-download", dl: { status: "running", phase: "downloading", done: 12e6, total: 78e6 } });
    host.settings.exportEnabled = true;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(allText(tab)).toContain("12,0 MB / 78,0 MB");
    findButton(tab, "Abbrechen").clickCB(); expect(calls.abort).toBe(1);
  });
  it("unavailable: Fehlertext + Erneut versuchen (retryEngine)", async () => {
    const { host, calls } = makeHost({ status: "complete", readiness: "unavailable" }); host.settings.exportEnabled = true;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(allText(tab)).toContain("wasm boom");
    findButton(tab, "Erneut").clickCB(); expect(calls.retry).toBe(1);
  });
  it("Stimmen-Dropdown: beide ladbaren Stimmen, geladene markiert, sonst die noch fehlende Größe", async () => {
    const de = engineById(PIPER_DE_ENGINE_ID)!;
    const { host } = makeHost({
      statuses: { [PIPER_DE_ENGINE_ID]: "complete", [PIPER_EN_ENGINE_ID]: "partial" },
      cachedFiles: de.assets.map((a) => a.fileName),
      readiness: "ready",
    });
    host.settings.exportEnabled = true;
    const tab = makeTab(host); zeichne(tab); await flush();
    const dd = flat(tab).find((i) => i.control?.key === "exportEngineId")!;
    const options = dd.control!.options!;
    expect(Object.keys(options)).toEqual([PIPER_DE_ENGINE_ID, PIPER_EN_ENGINE_ID]);
    expect(options[PIPER_DE_ENGINE_ID]).toContain("geladen");
    // Die englische Stimme kostet nur noch ihr Modell — die Laufzeit liegt bereits.
    expect(options[PIPER_EN_ENGINE_ID]).toMatch(/6\d,\d MB/);
  });
  it("nur die geteilte Laufzeit im Cache: die Stimme gilt als fehlend, der Knopf nennt die Größe", async () => {
    const de = engineById(PIPER_DE_ENGINE_ID)!;
    const en = engineById(PIPER_EN_ENGINE_ID)!;
    const shared = en.assets.map((a) => a.fileName).filter((n) => de.assets.some((b) => b.fileName === n));
    expect(shared.length).toBeGreaterThan(0);
    const { host } = makeHost({ statuses: { [PIPER_DE_ENGINE_ID]: "partial", [PIPER_EN_ENGINE_ID]: "complete" }, cachedFiles: shared, readiness: "needs-download" });
    host.settings.exportEnabled = true;
    host.settings.exportEngineId = PIPER_DE_ENGINE_ID;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(findButton(tab, "Laden (")).toBeTruthy();
    expect(allText(tab)).not.toContain("Teilweise geladen");
  });
  it("eigene Datei der Stimme im Cache: Zeile zeigt „Teilweise geladen“ mit Fortsetzen", async () => {
    const de = engineById(PIPER_DE_ENGINE_ID)!;
    const { host } = makeHost({ statuses: { [PIPER_DE_ENGINE_ID]: "partial", [PIPER_EN_ENGINE_ID]: "missing" }, cachedFiles: de.assets.map((a) => a.fileName), readiness: "needs-download" });
    host.settings.exportEnabled = true;
    host.settings.exportEngineId = PIPER_DE_ENGINE_ID;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(findButton(tab, "Fortsetzen")).toBeTruthy();
  });
  it("Stimmenwechsel: Engine-Zeile zeigt die neue Stimme, der Tab baut neu", async () => {
    const { host, calls } = makeHost({ status: "missing", readiness: "needs-download" });
    host.settings.exportEnabled = true;
    const engineRowName = () => flat(tab).find((i) => typeof i.render === "function" && i.name?.startsWith("Piper"))!.name;
    const tab = makeTab(host); zeichne(tab); await flush();
    expect(engineRowName()).toContain("Thorsten");
    await tab.setControlValue("exportEngineId", PIPER_EN_ENGINE_ID); await flush();
    expect(host.settings.exportEngineId).toBe(PIPER_EN_ENGINE_ID);
    expect(calls.changed).toContain("exportEngineId");
    expect(engineRowName()).toContain("LJSpeech");
  });
  it("setControlValue klemmt über normalizeSettings, speichert, meldet; exportEnabled-Umschalten baut neu", async () => {
    const { host, calls } = makeHost(); const tab = makeTab(host); zeichne(tab); await flush();
    const before = rowsIn(tab);
    await tab.setControlValue("speakRate", 9);
    expect(host.settings.speakRate).toBe(2); expect(calls.saved).toBe(1); expect(calls.changed).toEqual(["speakRate"]);
    await tab.setControlValue("exportEnabled", true); await flush();
    expect(rowsIn(tab)).toBeGreaterThan(before);
  });
});

function allText(tab: AudioInterfaceSettingTab): string {
  const parts: string[] = [];
  const walk = (e: FakeEl): void => {
    if (e.textContent) parts.push(e.textContent);
    if (e.__component?.textValue) parts.push(e.__component.textValue);
    for (const c of e.children ?? []) walk(c);
  };
  walk(el(tab));
  return parts.join(" | ");
}

function findButton(tab: AudioInterfaceSettingTab, text: string): { clickCB: () => void } {
  const found: { clickCB: () => void }[] = [];
  const walk = (e: FakeEl): void => {
    if (e.__component?.textValue?.includes(text)) found.push(e.__component as { clickCB: () => void });
    for (const c of e.children ?? []) walk(c);
  };
  walk(el(tab));
  if (!found[0]) throw new Error(`button "${text}" not found`);
  return found[0];
}

describe("AudioInterfaceSettingTab Hilfe-Zeile (UI-STANDARD §8)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  type Rec = { name: string; docsLabel: string; icon: string; docs: () => void; issue: () => void };
  const fake = () => {
    const rec: Rec = { name: "", docsLabel: "", icon: "", docs: () => {}, issue: () => {} };
    const s = {
      setName(n: string) { rec.name = n; return s; },
      setDesc() { return s; },
      addButton(cb: (b: unknown) => unknown) { const b = { setButtonText(x: string) { rec.docsLabel = x; return b; }, onClick(f: () => void) { rec.docs = f; return b; } }; cb(b); return s; },
      addExtraButton(cb: (b: unknown) => unknown) { const b = { setIcon(x: string) { rec.icon = x; return b; }, setTooltip() { return b; }, onClick(f: () => void) { rec.issue = f; return b; } }; cb(b); return s; },
    };
    return { s, rec };
  };
  it("ist das erste Element, vor allen Gruppen", () => {
    const { host } = makeHost(); const first = makeTab(host).getSettingDefinitions()[0] as unknown as { render?: unknown; name?: string; type?: string };
    expect(typeof first.render).toBe("function");
    expect(first.type).not.toBe("group");
    expect(first.name).toBe("Hilfe");
  });
  it("öffnet Doku-Index und Issues dieses Repos", () => {
    const open = vi.fn(); vi.stubGlobal("window", { open });
    const { host } = makeHost(); const first = makeTab(host).getSettingDefinitions()[0] as unknown as { render: (s: unknown) => void };
    const { s, rec } = fake(); first.render(s);
    expect(rec.docsLabel).toBe("Dokumentation öffnen"); expect(rec.icon).toBe("bug");
    rec.docs(); rec.issue();
    expect(open.mock.calls.map((c) => c[0])).toEqual([
      "https://github.com/johannes-kaindl/audio-interface/blob/main/docs/README.md",
      "https://github.com/johannes-kaindl/audio-interface/issues",
    ]);
  });
});
