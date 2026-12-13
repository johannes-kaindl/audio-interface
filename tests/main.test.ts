// Verdrahtung: `main.ts` ruft den Einstieg der Kit-App mit dem Manifest dieses Repos. Das Fachliche prüft das Kit (`tests/apps/audio-interface/`).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeApp } from "./vendor/kit/obsidian-mock";
import AudioInterfacePlugin from "../src/main";
import { RELEASE_BASE_URL } from "../src/core/engine-manifest";
import { PIPER_SHARED_ASSETS, PIPER_VOICES } from "../src/core/engine-manifest.generated";
import { ENGINES } from "../src/vendor/kit-app/audio-interface/core/engine-manifest";
import type { AudioProviderApi } from "../src/vendor/kit/audio-provider";

beforeEach(() => {
  (globalThis as unknown as { window: unknown }).window = { setTimeout, clearTimeout };
  (globalThis as unknown as { activeWindow: unknown }).activeWindow = { fetch: vi.fn() };
  (globalThis as unknown as { caches: unknown }).caches = { open: async () => ({ match: async () => undefined, put: async () => {}, delete: async () => true }) };
});

async function load() {
  const app = makeFakeApp();
  app.loadLocalStorage = () => null;
  const plugin = new AudioInterfacePlugin(app, { id: "audio-interface", name: "Audio Interface", version: "0.1.0" } as never);
  await plugin.onload();
  return plugin;
}

describe("main.ts", () => {
  it("montiert die Kit-App: neun Kommandos, die Werkbank-Ansicht, ein Settings-Tab, sechs CLI-Aktionen und die Anbieter-API v1 am Plugin-Objekt", async () => {
    const plugin = await load();
    const api: AudioProviderApi = plugin.api;
    expect(api.version).toBe(1);
    expect(plugin.api).toBe(plugin.controller.api);
    // ohne gespeicherten Wert gilt die Release-Basis dieses Repos
    expect((plugin.controller as unknown as { assetBaseUrl: string }).assetBaseUrl).toBe(RELEASE_BASE_URL);
    const mock = plugin as unknown as { commands: unknown[]; settingTabs: unknown[]; views: Record<string, unknown>; cliHandlers: Record<string, unknown> };
    expect(mock.commands).toHaveLength(9);
    expect(Object.keys(mock.views)).toEqual(["audio-interface-view"]);
    expect(mock.settingTabs).toHaveLength(1);
    expect(Object.keys(mock.cliHandlers)).toEqual(["audio-interface:status", "audio-interface:stop", "audio-interface:toggle-pause", "audio-interface:transcribe-text", "audio-interface:remove-voice", "audio-interface:voices"]);
  });

  it("die Stimmen kommen aus dem generierten Manifest dieses Repos: geteilte Laufzeit zuerst, dann Modell und Config je Stimme", async () => {
    await load();
    const loadable = ENGINES.filter((e) => e.kind === "loadable");
    expect(loadable).toHaveLength(Object.keys(PIPER_VOICES).length);
    for (const engine of loadable) {
      expect(engine.assets.map((a) => a.key)).toEqual(["worker", "wasm", "model", "modelConfig"]);
      expect(engine.assets.slice(0, 2)).toEqual(PIPER_SHARED_ASSETS);
      for (const asset of engine.assets) expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

describe("RELEASE_BASE_URL", () => {
  it("zeigt NICHT auf github.com — das Konto ist geflaggt und die Assets waren dort fuer Nutzer tot", () => {
    // Gemessen 2026-09-03: das Repo antwortete anonym mit 404, die Modelle mit 404,
    // waehrend dieselben Dateien MIT Token vorhanden waren. Ergebnis: die ladbaren
    // Stimmen und der WAV-Export waren fuer jeden Nutzer funktionslos. Dieser Test
    // haelt fest, dass die Abhaengigkeit nicht zurueckkommt.
    expect(RELEASE_BASE_URL).not.toContain("github.com");
  });
  it("zeigt auf die Forgejo-Instanz, ueber https und ohne Schraegstrich am Ende", () => {
    expect(RELEASE_BASE_URL.startsWith("https://git.jkaindl.de/")).toBe(true);
    expect(RELEASE_BASE_URL.endsWith("/")).toBe(false);
  });
});
