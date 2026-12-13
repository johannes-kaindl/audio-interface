// vendored from obsidian-kit@0.151.0, src/apps/audio-interface/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// The plugin's actions at the Obsidian CLI (`audio-interface:<name>`), under the contract of the kit (`cli-actions`).
// Each action translates parameters into the call the surface makes and the result into an answer; the work itself stays in
// the plugin (`main.ts`, `speaker.ts`, `plugin-api.ts`). The answers are English and do not go through the plugin's i18n.
import type { TFile } from "obsidian";
import { isTranscribableAudio } from "../core/dictation-service";
import type { EngineReadiness } from "../core/engines";
import { canAbort, isBusy, type RunState } from "../core/run-state";
import type { AudioInterfaceSettings } from "../core/settings-types";
import type { AudioProviderError } from "../../../kit/audio-provider";
import { CliActionError, cliStateText, type CliOutcome } from "../../../kit/cli-contract";
import { withTimeout, type TimeoutTimers } from "../../../kit/timeout";
import type { CliAction, CliCall } from "../../../kit-obsidian/cli-actions";
import type { SpeakerState } from "./speaker";

/** How long `transcribe-text` waits. The CLI was measured to wait up to 300 s; a real transcription was not measured. */
export const TRANSCRIBE_DEADLINE_MS = 240_000;

/** One voice, as `voices` lists it. */
export interface CliVoice {
  id: string;
  label: string;
  lang: string;
  selected: boolean;
}

export interface CliVoices {
  /** The voices the plugin can download, with what of their files is cached. */
  downloadable: (CliVoice & { state: string })[];
  /** The voices of this device (speech synthesis). */
  system: CliVoice[];
}

/** What the actions read and call. `main.ts` fills it with the same functions the palette commands use. */
export interface AudioCliHost {
  settings(): AudioInterfaceSettings;
  playback(): SpeakerState;
  exportRun(): RunState;
  downloadRun(): RunState;
  spokenWordRunning(): boolean;
  voiceReadiness(): EngineReadiness;
  systemVoiceAvailable(): boolean;
  /** The command "Pause / resume reading". */
  togglePause(): void;
  /** The command "Stop reading / cancel export or download". */
  stop(): void;
  /** The selected downloadable voice and how many of its cached files "Remove" in the settings would delete. */
  voiceRemoval(): Promise<{ voice: string; files: number }>;
  /** "Remove" of the voice row in the settings. */
  removeVoice(): Promise<void>;
  /** The voice menus of the settings, read only. */
  voices(): Promise<CliVoices>;
  /** `transcribe` of the plugin API. */
  transcribe(vaultPath: string): Promise<string | AudioProviderError>;
  timers: TimeoutTimers;
}

function playbackWord(state: SpeakerState): "idle" | "rendering" | "speaking" | "paused" {
  if (state.kind === "speaking") return state.paused ? "paused" : "speaking";
  return state.kind;
}

/** `idle`, the phase of a run under way, or how the last one ended. */
const runWord = (run: RunState): string => (run.status === "running" ? run.phase : run.status);

const progressOf = (run: RunState): { done: number; total: number } =>
  run.status === "running" ? { done: run.done, total: run.total } : { done: 0, total: 0 };

/** What `audio-interface:status` shows: switches and what is running. No address, no name of a Shortcut, no path, no message of a service. */
export function cliState(host: AudioCliHost): Record<string, unknown> {
  const s = host.settings();
  const playback = host.playback();
  const exported = host.exportRun();
  const download = host.downloadRun();
  const parts = playback.kind === "idle" ? { done: 0, total: 0 } : playback;
  return {
    playback: playbackWord(playback),
    playback_done: parts.done,
    playback_total: parts.total,
    export: runWord(exported),
    export_done: progressOf(exported).done,
    export_total: progressOf(exported).total,
    download: runWord(download),
    download_done_bytes: progressOf(download).done,
    download_total_bytes: progressOf(download).total,
    spoken_word_file_running: host.spokenWordRunning(),
    voice: cliStateText(s.exportEngineId),
    voice_readiness: host.voiceReadiness(),
    system_voice_available: host.systemVoiceAvailable(),
    speak_rate: s.speakRate,
    speak_with_downloaded_voice: s.speakWithLoadable,
    wav_export_enabled: s.exportEnabled,
    export_profile: s.exportProfile,
    insert_link: s.exportInsertLink,
    transcribe_enabled: s.transcribeEnabled,
    transcribe_backend: s.transcribeBackend,
    spoken_word_file_enabled: s.ttsShortcutEnabled,
    show_status_bar: s.showStatusBar,
  };
}

type Stoppable = "reading" | "export" | "download";
interface Found { stops: Stoppable[]; tooLate: Stoppable[] }
const STOPPABLE_LABEL: Record<Stoppable, string> = { reading: "the reading", export: "the WAV export", download: "the voice download" };

/** What the command "Stop reading / cancel export or download" would end now, and what runs but can no longer be cancelled. */
function stoppable(host: AudioCliHost): Found {
  const found: Found = { stops: [], tooLate: [] };
  if (host.playback().kind !== "idle") found.stops.push("reading");
  for (const [name, run] of [["export", host.exportRun()], ["download", host.downloadRun()]] as const) {
    if (isBusy(run)) (canAbort(run) ? found.stops : found.tooLate).push(name);
  }
  return found;
}

const listed = (names: readonly Stoppable[]): string => names.map((n) => STOPPABLE_LABEL[n]).join(", ");

function stopOutcome({ stops, tooLate }: Found, preview: boolean): CliOutcome {
  const details = tooLate.length === 0 ? [] : [`Not cancelled: ${listed(tooLate)} is writing its file and can no longer be cancelled.`];
  const data = { stopped: stops, not_cancellable: tooLate };
  if (stops.length === 0) {
    const summary = tooLate.length === 0 ? "Nothing is being read aloud, exported or downloaded." : "Nothing that is running can still be stopped.";
    return { summary, details, effect: "unchanged", data };
  }
  return { summary: preview ? `Would stop ${listed(stops)}.` : `Asked to stop ${listed(stops)}.`, details, effect: "changed", data };
}

function doStop(host: AudioCliHost): CliOutcome {
  const found = stoppable(host);
  host.stop();
  return stopOutcome(found, false);
}

type Speaking = Extract<SpeakerState, { kind: "speaking" }>;

function speaking(host: AudioCliHost): Speaking {
  const state = host.playback();
  if (state.kind === "speaking") return state;
  if (state.kind === "rendering") {
    throw new CliActionError("refused", "the voice is still being rendered; there is nothing to pause yet", "Try again once it speaks, or end it with the stop action.");
  }
  throw new CliActionError("refused", "nothing is being read aloud", "Start reading in the app first.");
}

function pauseOutcome(before: Speaking, preview: boolean): CliOutcome {
  const paused = !before.paused;
  const verb = paused ? (preview ? "Would pause" : "Paused") : preview ? "Would resume" : "Resumed";
  return { summary: `${verb} the reading (part ${Math.min(before.done + 1, before.total)} of ${before.total}).`, effect: "changed", data: { paused } };
}

function doTogglePause(host: AudioCliHost): CliOutcome {
  const before = speaking(host);
  host.togglePause();
  return pauseOutcome(before, false);
}

/** The guards of the surface: the menu item exists only with the switch on. The Shortcut backend stays in the app. */
function transcriptionAllowed(settings: AudioInterfaceSettings): void {
  if (!settings.transcribeEnabled) {
    throw new CliActionError("refused", "turning audio files into text is switched off", 'Turn on "Turn audio files into text" in the settings of the plugin.');
  }
  if (settings.transcribeBackend === "shortcuts") {
    throw new CliActionError(
      "refused",
      "the backend is the Apple Shortcut, which opens another app and runs a program of the user",
      'Transcribe from the file menu in the app, or set "Backend" to the local service.',
    );
  }
}

function audioTarget(call: CliCall): TFile {
  if (call.target?.kind !== "file") throw new CliActionError("usage", "transcribe-text needs one audio file", "Give path= or file=.");
  const { file } = call.target;
  if (!isTranscribableAudio(file.path)) throw new CliActionError("usage", `${file.path} is not an audio file`, "Give an audio file of the vault.");
  return file;
}

function transcriptionFailure(error: AudioProviderError, path: string): CliActionError {
  const said = cliStateText(error.message);
  const hint = said === "" ? undefined : `The plugin says: ${said}`;
  switch (error.error) {
    case "not-found":
      return new CliActionError("not-found", `${path} cannot be read`, hint);
    case "backend-unavailable":
      return new CliActionError("refused", "the local transcription service is not reachable or has no engine loaded", hint ?? "Start the service and run it again.");
    case "busy":
      return new CliActionError("refused", "a transcription is already under way", hint);
    default:
      return new CliActionError("failed", `${path} was not transcribed (${error.error})`, hint);
  }
}

async function transcribeText(host: AudioCliHost, call: CliCall): Promise<CliOutcome> {
  transcriptionAllowed(host.settings());
  const file = audioTarget(call);
  const waited = await withTimeout(host.transcribe(file.path), TRANSCRIBE_DEADLINE_MS, host.timers);
  if (waited.timedOut) {
    throw new CliActionError(
      "failed",
      `no transcript within ${TRANSCRIBE_DEADLINE_MS / 1000} s; a late result is dropped`,
      "A model that is still loading or a long recording can take longer. Run it again once the service is warm, or transcribe from the file menu in the app.",
    );
  }
  const result = waited.value;
  if (typeof result !== "string") throw transcriptionFailure(result, file.path);
  return {
    summary: result === "" ? `The service returned an empty transcript for ${file.path}.` : `Transcript of ${file.path} (${result.length} characters).`,
    details: result === "" ? [] : result.split(/\r?\n/),
    effect: "none",
    data: { file: file.path, characters: result.length, text: result },
  };
}

/** Removing the voice ends its worker: not while something may be using it or still writing it. */
function voiceInUse(host: AudioCliHost): string | null {
  if (isBusy(host.downloadRun())) return "a voice is being downloaded";
  if (isBusy(host.exportRun())) return "a WAV export is running";
  return host.playback().kind === "idle" ? null : "something is being read aloud";
}

async function removeVoice(host: AudioCliHost, preview: boolean): Promise<CliOutcome> {
  const { voice, files } = await host.voiceRemoval();
  const data = { voice, files };
  if (files === 0) return { summary: `No downloaded files of the voice ${voice} to remove.`, effect: "unchanged", data };
  const busy = voiceInUse(host);
  if (busy !== null) throw new CliActionError("refused", busy, "Wait for it to finish or end it with the stop action.");
  if (!preview) await host.removeVoice();
  return { summary: `${preview ? "Would remove" : "Removed"} the downloaded voice ${voice} (${files} files).`, effect: "deleted", data };
}

async function listVoices(host: AudioCliHost): Promise<CliOutcome> {
  const { downloadable, system } = await host.voices();
  const mark = (v: CliVoice): string => (v.selected ? ", selected" : "");
  const details = [
    ...downloadable.map((v) => cliStateText(`downloadable ${v.id}: ${v.label} (${v.lang}, ${v.state}${mark(v)})`)),
    ...system.map((v) => cliStateText(`device ${v.id}: ${v.label} (${v.lang}${mark(v)})`)),
  ];
  return {
    summary: `${downloadable.length} downloadable voices, ${system.length} voices of this device.`,
    details,
    effect: "none",
    data: { downloadable, system },
  };
}

export function audioCliActions(host: AudioCliHost): CliAction[] {
  return [
    {
      name: "stop",
      description: 'Stop reading aloud, cancel a running WAV export and a running voice download (the command "Stop reading / cancel export or download"). '
        + "A running transcription, a spoken-word file made by a Shortcut and a call through the plugin API are not stopped.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      preview: () => stopOutcome(stoppable(host), true),
      run: () => doStop(host),
    },
    {
      name: "toggle-pause",
      description: 'Pause or resume the reading that is under way (the command "Pause / resume reading"); refused when nothing is being read.',
      writes: true,
      dryRun: true,
      stateOnly: true,
      preview: () => pauseOutcome(speaking(host), true),
      run: () => doTogglePause(host),
    },
    {
      name: "transcribe-text",
      description: "Return the text of an audio file of the vault, transcribed by the local service on this computer; nothing is written to the vault. "
        + 'Needs "Turn audio files into text" switched on and the local service as backend. '
        + `The answer comes when the service is done; after ${TRANSCRIBE_DEADLINE_MS / 1000} s the call fails (how long a long recording or a cold model takes was not measured).`,
      writes: false,
      scope: ["path", "file"],
      run: (call) => transcribeText(host, call),
    },
    {
      name: "remove-voice",
      description: 'Delete the downloaded files of the selected voice from the cache of this Obsidian profile (it applies to all vaults of the profile), like "Remove" in the settings; '
        + "files another downloaded voice needs stay. It can be downloaded again in the app. Needs the switch delete.",
      writes: true,
      dryRun: true,
      stateOnly: true,
      confirm: "delete",
      preview: () => removeVoice(host, true),
      run: () => removeVoice(host, false),
    },
    {
      name: "voices",
      description: "List the downloadable voices (with what of their files is cached) and the voices of this device, marking the ones chosen in the settings; "
        + 'the selected downloadable voice is what "remove-voice" deletes. Nothing is written, played or downloaded.',
      writes: false,
      run: () => listVoices(host),
    },
  ];
}
