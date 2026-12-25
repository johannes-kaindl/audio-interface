// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/obsidian/workbench-model.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Das Modell der Werkbank-Ansicht: aus Sprecher-Zustand, Export-Lauf, Einstellungen und aktiver Notiz wird, was die Ansicht zeigt. Pur (kein `obsidian`, kein DOM), die Ansicht trifft keine Entscheidung selbst. */
import type { PlaybackModel, PlaybackState, PlaybackVoice } from "../../../kit-obsidian/playback-panel";
import type { RunState } from "../core/run-state";
import { canAbort } from "../core/run-state";
import { t } from "../strings";
import type { VoiceInfo } from "./engines/system-speech";
import type { SpeakerState } from "./speaker";
import type { DictationFailure, DictationStatus } from "./live-dictation";

export type ExportOutcome = { kind: "done"; path: string } | { kind: "aborted" } | { kind: "failed"; message: string };

export interface AudioFileRef { path: string; name: string }

export interface WorkbenchInput {
  /** Name der Notiz, auf die sich die Aktionen beziehen; `null`, wenn keine offen ist. */
  noteName: string | null;
  playback: SpeakerState;
  playbackError: string | null;
  voices: readonly VoiceInfo[];
  voiceUri: string;
  rate: number;
  /** Name der geladenen Stimme, wenn mit ihr vorgelesen wird, sonst `null`. */
  loadableVoice: string | null;
  /** Gibt es überhaupt eine Stimme, mit der vorgelesen werden kann? */
  canSpeak: boolean;
  exportEnabled: boolean;
  /** Mobil: die ladbare Stimme läuft dort nicht (ungemessen, defensiv zu). */
  exportDesktopOnly?: boolean;
  exportReady: boolean;
  exportRun: RunState;
  exportOutcome: ExportOutcome | null;
  transcribeEnabled: boolean;
  audioFiles: readonly AudioFileRef[];
  transcribing: ReadonlySet<string>;
  dictation: { enabled: boolean; desktopOnly: boolean; status: DictationStatus; speaking: boolean; draft: string; failure: DictationFailure | null; canEndNow: boolean };
}

export interface DictationView {
  availability: "off" | "desktop-only" | "ready";
  status: DictationStatus;
  /** Zustandszeile, `null` in Ruhe ohne Meldung. */
  state: { phase: "ok" | "checking" | "error"; text: string } | null;
  draft: string;
  canStart: boolean;
  canStop: boolean;
  /** Beschriftung des Beenden-Knopfs: hängt der Dienst beim Abschluss, beendet er das Warten. */
  stopLabel: string;
  hasDraft: boolean;
  /** Während des Abschlusses kommt noch Text: erst danach einfügen. */
  canInsert: boolean;
  /** Die Bedienung steht da: eingeschaltet, oder ausgeschaltet, solange noch Text oder eine Sitzung offen ist. */
  visible: boolean;
}

export interface ExportRunView { text: string; done: number; total: number; canAbort: boolean }

export interface WorkbenchModel {
  /** Keine Notiz offen und nichts läuft: die Ansicht zeigt nur den Leerzustand. */
  empty: boolean;
  noteName: string | null;
  playback: PlaybackModel;
  /** Hinweis unter der Wiedergabe, `null` ohne Anlass. */
  voiceHint: string | null;
  export: {
    availability: "desktop-only" | "off" | "not-ready" | "ready";
    /** Grund, aus dem die Start-Knöpfe gesperrt sind, sonst `null`. */
    startBlocked: string | null;
    run: ExportRunView | null;
    outcome: { phase: "ok" | "warning" | "error"; text: string } | null;
  };
  transcribe: { availability: "off" | "ready"; files: readonly (AudioFileRef & { busy: boolean })[] };
  dictation: DictationView;
}

/** Die Stimmen der Auswahl, in der Ansicht wie im Einstellungs-Tab: Automatisch, dann die deutschen, dann die übrigen. */
export function voiceChoices(voices: readonly VoiceInfo[]): PlaybackVoice[] {
  const german = (v: VoiceInfo): boolean => v.lang.toLowerCase().startsWith("de");
  const sorted = [...voices.filter(german), ...voices.filter((v) => !german(v))];
  return [{ value: "", label: t("settings.speakVoiceUri.auto") }, ...sorted.map((v) => ({ value: v.uri, label: `${v.name} (${v.lang})` }))];
}

function playbackState(input: WorkbenchInput): PlaybackState {
  const s = input.playback;
  if (s.kind === "rendering") return { kind: "preparing", done: s.done, total: s.total };
  if (s.kind === "speaking") {
    // Die geladene Stimme rechnet alles vorab und spielt dann ein Stück ab: welcher Abschnitt gerade klingt, ist nicht bekannt.
    if (s.engine === "loadable") return { kind: "playing", paused: s.paused };
    return { kind: "playing", paused: s.paused, section: s.done + 1, sections: s.total };
  }
  return input.playbackError === null ? { kind: "idle" } : { kind: "error", message: input.playbackError };
}

function exportRunView(run: RunState): ExportRunView | null {
  if (run.status !== "running") return null;
  const text = run.phase === "writing" ? t("view.export.writing") : run.phase === "encoding" ? t("view.export.encoding") : run.phase === "synthesizing" ? t("view.export.rendering") : t("view.export.preparing");
  const counted = run.phase === "synthesizing";
  return { text, done: counted ? run.done : 0, total: counted ? run.total : 0, canAbort: canAbort(run) };
}

function outcomeView(outcome: ExportOutcome | null): WorkbenchModel["export"]["outcome"] {
  if (outcome === null) return null;
  if (outcome.kind === "done") return { phase: "ok", text: t("view.export.done", outcome.path) };
  if (outcome.kind === "aborted") return { phase: "warning", text: t("notice.exportAborted") };
  return { phase: "error", text: t("notice.exportFailed", outcome.message) };
}

/** Die Meldung zu einem gescheiterten Diktat. */
export function dictationFailureText(failure: DictationFailure): string {
  if (failure.kind === "service") return t("dictation.failed.service", failure.detail);
  if (failure.kind === "mic") return t(failure.reason === "permission-denied" ? "dictation.failed.micDenied" : failure.reason === "no-device" ? "dictation.failed.noMic" : "dictation.failed.mic");
  return t(failure.kind === "connect" ? "dictation.failed.connect" : failure.kind === "lost" ? "dictation.failed.lost" : "dictation.failed.timeout");
}

function dictationView(d: WorkbenchInput["dictation"]): DictationView {
  const availability = d.desktopOnly ? "desktop-only" : d.enabled ? "ready" : "off";
  const state: DictationView["state"] =
    d.status === "connecting" ? { phase: "checking", text: t("dictation.connecting") }
      : d.status === "listening" ? { phase: "ok", text: t(d.speaking ? "dictation.hearing" : "dictation.listening") }
        : d.status === "finishing" ? { phase: "checking", text: t("dictation.finishing") }
          : d.failure !== null ? { phase: "error", text: dictationFailureText(d.failure) } : null;
  const endNow = d.status === "finishing" && d.canEndNow;
  return {
    availability,
    status: d.status,
    state,
    draft: d.draft,
    canStart: availability === "ready" && d.status === "idle",
    canStop: d.status === "connecting" || d.status === "listening" || endNow,
    stopLabel: t(endNow ? "view.dictation.endNow" : "view.dictation.stop"),
    hasDraft: d.draft.trim() !== "",
    canInsert: d.draft.trim() !== "" && d.status !== "finishing",
    visible: availability === "ready" || (availability === "off" && (d.draft !== "" || d.status !== "idle")),
  };
}

export function workbenchModel(input: WorkbenchInput): WorkbenchModel {
  const noNote = input.noteName === null ? t("view.noNoteReason") : null;
  const speakBlocked = noNote ?? (input.canSpeak ? null : t("notice.engineUnavailable"));
  const run = exportRunView(input.exportRun);
  const idle = input.playback.kind === "idle";
  return {
    empty: input.noteName === null && idle && run === null && input.transcribing.size === 0 && input.dictation.status === "idle" && input.dictation.draft === "",
    noteName: input.noteName,
    playback: {
      state: playbackState(input),
      voices: voiceChoices(input.voices),
      voice: input.voiceUri,
      rate: input.rate,
      blocked: { note: speakBlocked, selection: speakBlocked },
    },
    voiceHint: input.loadableVoice === null ? null : t("view.playback.loadableVoice", input.loadableVoice),
    export: {
      availability: input.exportDesktopOnly ? "desktop-only" : !input.exportEnabled ? "off" : input.exportReady ? "ready" : "not-ready",
      startBlocked: noNote,
      run,
      outcome: outcomeView(input.exportOutcome),
    },
    transcribe: input.transcribeEnabled
      ? { availability: "ready", files: input.audioFiles.map((f) => ({ ...f, busy: input.transcribing.has(f.path) })) }
      : { availability: "off", files: [] },
    dictation: dictationView(input.dictation),
  };
}
