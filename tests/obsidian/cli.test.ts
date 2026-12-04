// The plugin's commands at the Obsidian CLI, wired through the real `onload` against the kit mock (`runCli` stands in for the CLI).
// The files are invented. No service is contacted and nothing is played: the transcription and the speaker are replaced where a
// test needs them. What only the real CLI can show is not claimed here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Plugin, TFile, makeFakeApp, runCli } from "../vendor/kit/obsidian-mock";
import AudioInterfacePlugin from "../../src/main";
import { audioCliActions, cliState, TRANSCRIBE_DEADLINE_MS, type AudioCliHost } from "../../src/obsidian/cli";
import { normalizeSettings, type AudioInterfaceSettings } from "../../src/core/settings-types";
import { begin, finish, IDLE, progress, type RunState } from "../../src/core/run-state";
import type { SpeakerState } from "../../src/obsidian/speaker";
import type { AudioProviderError } from "../../src/vendor/kit/audio-provider";
import { registerCliActions } from "../../src/vendor/kit-obsidian/cli-actions";
import { validateCliEnvelope, validateCliStatus } from "../../src/vendor/kit/cli-contract";

const COMMANDS = ["audio-interface:status", "audio-interface:stop", "audio-interface:toggle-pause", "audio-interface:transcribe-text"];
const MANIFEST = { id: "audio-interface", name: "Audio Interface", version: "9.9.9" };

type Answer = Record<string, any>;

interface Fake {
  settings: AudioInterfaceSettings;
  playback: SpeakerState;
  exportRun: RunState;
  downloadRun: RunState;
  result: string | AudioProviderError | Promise<string>;
  toggled: number;
  stopped: number;
  asked: string[];
  expire: boolean;
}

function fake(settings: Record<string, unknown> = {}): { f: Fake; host: AudioCliHost; plugin: Plugin; files: Map<string, TFile> } {
  const f: Fake = {
    settings: normalizeSettings({ transcribeEnabled: true, ...settings }),
    playback: { kind: "idle" }, exportRun: IDLE, downloadRun: IDLE,
    result: "hello\nworld", toggled: 0, stopped: 0, asked: [], expire: false,
  };
  const host: AudioCliHost = {
    settings: () => f.settings,
    playback: () => f.playback,
    exportRun: () => f.exportRun,
    downloadRun: () => f.downloadRun,
    spokenWordRunning: () => false,
    voiceReadiness: () => "off",
    systemVoiceAvailable: () => true,
    togglePause: () => {
      f.toggled++;
      if (f.playback.kind === "speaking") f.playback = { ...f.playback, paused: !f.playback.paused };
    },
    stop: () => { f.stopped++; },
    transcribe: async (path) => { f.asked.push(path); return await f.result; },
    timers: {
      setTimeout: (fn, ms) => { expect(ms).toBe(TRANSCRIBE_DEADLINE_MS); if (f.expire) queueMicrotask(fn); return 1; },
      clearTimeout: () => undefined,
    },
  };
  const app = makeFakeApp();
  const files = new Map(["memo/probe.wav", "memo/note.md"].map((p) => [p, new TFile(p)] as const));
  app.vault.getAbstractFileByPath.mockImplementation((p: string) => files.get(p) ?? null);
  app.vault.getFiles.mockImplementation(() => [...files.values()]);
  app.metadataCache.getFirstLinkpathDest.mockImplementation((name: string) => [...files.values()].find((x) => x.name === name || x.path === name) ?? null);
  const plugin = new Plugin(app, MANIFEST);
  const registered = registerCliActions(plugin as never, audioCliActions(host), { state: () => cliState(host) });
  expect(registered).toEqual({ available: true, commands: COMMANDS, defects: [] });
  return { f, host, plugin, files };
}

async function json(plugin: unknown, action: string, params: Record<string, string> = {}): Promise<Answer> {
  const out = await runCli(plugin, `audio-interface:${action}`, { ...params, format: "json" });
  const parsed: unknown = JSON.parse(out);
  expect(validateCliEnvelope(parsed), out).toEqual([]);
  return parsed as Answer;
}

const SPEAKING: SpeakerState = { kind: "speaking", paused: false, engine: "builtin", done: 1, total: 5 };
const exporting = progress(begin("preparing"), "synthesizing", 2, 9);
const writing = progress(begin("preparing"), "writing", 0, 1);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); });

describe("cli: wiring through onload", () => {
  const fakeSynth = { getVoices: () => [], speak: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
  beforeEach(() => {
    vi.stubGlobal("window", { speechSynthesis: fakeSynth, setTimeout, clearTimeout });
    vi.stubGlobal("activeWindow", { fetch: vi.fn() });
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    vi.stubGlobal("caches", { open: async () => ({ match: async () => undefined, put: async () => {}, delete: async () => true }) });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function load(data: Record<string, unknown> = {}) {
    const app = makeFakeApp();
    app.loadLocalStorage = () => null;
    const plugin = new AudioInterfacePlugin(app as never, MANIFEST as never);
    const mock = plugin as unknown as Plugin;
    await mock.saveData(data);
    const saved = vi.spyOn(mock, "saveData");
    await plugin.onload();
    await new Promise((r) => setTimeout(r, 0));
    return { app, plugin, mock, saved };
  }

  it("binds the status command and the three actions, and every action answers inside the contract", async () => {
    const { mock } = await load();
    expect(Object.keys(mock.cliHandlers)).toEqual(COMMANDS);
    expect(Object.keys(mock.cliHandlers["audio-interface:stop"]?.flags ?? {})).toEqual(["dry-run", "format"]);
    expect(Object.keys(mock.cliHandlers["audio-interface:transcribe-text"]?.flags ?? {})).toEqual(["path", "file", "format"]);
    expect((await json(mock, "stop")).effect).toBe("unchanged");
    expect((await json(mock, "toggle-pause")).error.code).toBe("refused");
    expect((await json(mock, "transcribe-text", { path: "memo/probe.wav" })).ok).toBe(false);
  });

  it("status shows switches and runs, no address and no name of a Shortcut, and writes nothing", async () => {
    const { mock, saved } = await load({ transcribeServiceUrl: "http://127.0.0.1:9", ttsShortcutName: "Secret Shortcut", exportFolder: "audio out" });
    const env = await json(mock, "status");
    expect(validateCliStatus(env)).toEqual([]);
    expect(env.data.actions.map((a: Answer) => a.name)).toEqual(COMMANDS);
    expect(env.data.state).toMatchObject({ playback: "idle", export: "idle", download: "idle", transcribe_enabled: false, transcribe_backend: "localhost", wav_export_enabled: false });
    const all = JSON.stringify(env);
    for (const hidden of ["127.0.0.1", "Secret Shortcut", "audio out"]) expect(all).not.toContain(hidden);
    expect(saved).not.toHaveBeenCalled();
  });

  it("stop calls the function of the palette command", async () => {
    const { plugin, mock } = await load();
    const stopAll = vi.spyOn(plugin as unknown as { stopAll(): void }, "stopAll");
    await json(mock, "stop", { "dry-run": "true" });
    expect(stopAll).not.toHaveBeenCalled();
    await json(mock, "stop");
    expect(stopAll).toHaveBeenCalledTimes(1);
  });

  it("transcribe-text with the switch off is refused and the service is not asked", async () => {
    const { app, plugin, mock } = await load({ transcribeEnabled: false });
    app.vault.getAbstractFileByPath.mockImplementation((p: string) => (p === "memo/probe.wav" ? new TFile(p) : null));
    const transcribe = vi.spyOn(plugin.api, "transcribe");
    expect((await json(mock, "transcribe-text", { path: "memo/probe.wav" })).error.code).toBe("refused");
    expect(transcribe).not.toHaveBeenCalled();
  });
});

describe("cli: unknown parameter", () => {
  it.each(["stop", "toggle-pause", "transcribe-text"])("%s answers usage and does nothing", async (action) => {
    const { f, plugin } = fake();
    f.playback = SPEAKING;
    expect((await json(plugin, action, { bogus: "1" })).error.code).toBe("usage");
    expect([f.stopped, f.toggled, f.asked.length]).toEqual([0, 0, 0]);
  });
});

describe("cli: stop", () => {
  it("with nothing running is unchanged", async () => {
    const { plugin } = fake();
    expect(await json(plugin, "stop")).toMatchObject({ ok: true, effect: "unchanged", state_only: true, data: { stopped: [], not_cancellable: [] } });
  });

  it("a dry run names what would stop and stops nothing", async () => {
    const { f, plugin } = fake();
    f.playback = SPEAKING;
    f.exportRun = exporting;
    f.downloadRun = begin("downloading");
    expect(await json(plugin, "stop", { "dry-run": "true" })).toMatchObject({ effect: "none", planned: { effect: "changed" }, data: { stopped: ["reading", "export", "download"] } });
    expect(f.stopped).toBe(0);
  });

  it("stops once, and says that a writing export cannot be cancelled any more", async () => {
    const { f, plugin } = fake();
    f.playback = SPEAKING;
    f.exportRun = writing;
    f.downloadRun = finish(begin("downloading"), "ok");
    expect(await json(plugin, "stop")).toMatchObject({ effect: "changed", data: { stopped: ["reading"], not_cancellable: ["export"] } });
    expect(f.stopped).toBe(1);
  });

  it("takes no scope", async () => {
    const { f, plugin } = fake();
    expect((await json(plugin, "stop", { path: "memo/note.md" })).error.code).toBe("usage");
    expect(f.stopped).toBe(0);
  });
});

describe("cli: toggle-pause", () => {
  it("is refused when nothing is read, and while the voice still renders", async () => {
    const { f, plugin } = fake();
    for (const state of [{ kind: "idle" }, { kind: "rendering", done: 0, total: 3 }] as SpeakerState[]) {
      f.playback = state;
      expect((await json(plugin, "toggle-pause")).error.code).toBe("refused");
      expect((await json(plugin, "toggle-pause", { "dry-run": "true" })).error.code).toBe("refused");
    }
    expect(f.toggled).toBe(0);
  });

  it("a dry run changes nothing; a run pauses and the next one resumes", async () => {
    const { f, plugin } = fake();
    f.playback = SPEAKING;
    expect(await json(plugin, "toggle-pause", { "dry-run": "true" })).toMatchObject({ effect: "none", planned: { effect: "changed" }, data: { paused: true } });
    expect(f.toggled).toBe(0);
    expect(await json(plugin, "toggle-pause")).toMatchObject({ effect: "changed", data: { paused: true } });
    expect((await json(plugin, "status")).data.state).toMatchObject({ playback: "paused", playback_done: 1, playback_total: 5 });
    expect(await json(plugin, "toggle-pause")).toMatchObject({ data: { paused: false } });
    expect(f.toggled).toBe(2);
  });
});

describe("cli: transcribe-text", () => {
  it("returns the text of an audio file and writes nothing", async () => {
    const { f, plugin } = fake();
    expect(await json(plugin, "transcribe-text", { path: "memo/probe.wav" })).toMatchObject({ ok: true, effect: "none", paths: [], data: { file: "memo/probe.wav", text: "hello\nworld", characters: 11 } });
    expect(await runCli(plugin, "audio-interface:transcribe-text", { file: "probe.wav" })).toContain("Transcript of memo/probe.wav (11 characters).\nhello\nworld");
    expect(f.asked).toEqual(["memo/probe.wav", "memo/probe.wav"]);
    expect(plugin.app.vault.create).not.toHaveBeenCalled();
    expect(plugin.app.vault.modify).not.toHaveBeenCalled();
  });

  it("says so when the transcript is empty", async () => {
    const { f, plugin } = fake();
    f.result = "";
    expect((await json(plugin, "transcribe-text", { path: "memo/probe.wav" })).data.characters).toBe(0);
  });

  it.each([
    ["without a file", {}, "usage"],
    ["with a note", { path: "memo/note.md" }, "usage"],
    ["with a missing file", { path: "memo/nope.wav" }, "not-found"],
    ["with a folder scope", { folder: "memo" }, "usage"],
    ["with dry-run", { path: "memo/probe.wav", "dry-run": "true" }, "usage"],
  ] as const)("%s: %j is refused as %s, and the service is not asked", async (_n, params, code) => {
    const { f, plugin } = fake();
    expect((await json(plugin, "transcribe-text", params)).error.code).toBe(code);
    expect(f.asked).toEqual([]);
  });

  it.each([
    [{ transcribeEnabled: false }, "switched off"],
    [{ transcribeBackend: "shortcuts" }, "Apple Shortcut"],
  ])("is refused with %j", async (settings, word) => {
    const { f, plugin } = fake(settings);
    const env = await json(plugin, "transcribe-text", { path: "memo/probe.wav" });
    expect(env.error.code).toBe("refused");
    expect(env.error.message).toContain(word);
    expect(f.asked).toEqual([]);
  });

  it.each([
    ["not-found", "not-found"], ["backend-unavailable", "refused"], ["busy", "refused"],
    ["unsupported", "failed"], ["timeout", "failed"], ["aborted", "failed"], ["failed", "failed"],
  ] as const)("maps the API error %s to %s", async (error, code) => {
    const { f, plugin } = fake();
    f.result = { error, message: "line one\nline two" };
    const env = await json(plugin, "transcribe-text", { path: "memo/probe.wav" });
    expect(env.error.code).toBe(code);
    expect(env.error.hint).toBe("The plugin says: line one line two");
  });

  it("an exception of the decoder is failed", async () => {
    const { f, plugin } = fake();
    const broken = Promise.reject(new Error("Unable to decode audio data"));
    broken.catch(() => undefined);
    f.result = broken;
    expect((await json(plugin, "transcribe-text", { path: "memo/probe.wav" })).error.code).toBe("failed");
  });

  it("fails after the deadline and drops the late result", async () => {
    const { f, plugin } = fake();
    f.result = new Promise<string>(() => undefined);
    f.expire = true;
    const env = await json(plugin, "transcribe-text", { path: "memo/probe.wav" });
    expect(env.error).toMatchObject({ code: "failed" });
    expect(env.error.message).toContain("240 s");
  });
});
