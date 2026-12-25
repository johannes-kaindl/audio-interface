// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/obsidian/status-bar.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Statusleiste: ein Eintrag, Text je Zustand, Klick = Stopp/Abbruch. Reine Übersetzung Zustand → Text,
// damit main.ts sie nur füttern muss.
import { IDLE, type RunState } from "../core/run-state";
import { t } from "../strings";
import { formatBytes } from "../../../kit/format-bytes";
import { getLang } from "../../../kit/i18n";
import type { StatusBarItemHandle } from "../../../kit-obsidian/status-bar-item";
import type { SpeakerState } from "./speaker";

export function statusText(speaker: SpeakerState, run: RunState, dictating = false): string | null {
  // Ein offenes Mikrofon geht jeder anderen Anzeige vor.
  if (dictating) return t("status.dictating");
  if (run.status === "running") {
    if (run.phase === "downloading") {
      const bytes = (n: number) => formatBytes(n, { decimalSeparator: getLang() === "de" ? "," : "." });
      return t("status.downloading", bytes(run.done), bytes(run.total));
    }
    if (run.phase === "writing") return t("status.writing");
    if (run.phase === "synthesizing" || run.phase === "encoding") return t("status.rendering", run.done, run.total);
    return t("status.rendering", 0, 0);
  }
  if (speaker.kind === "rendering") return t("status.rendering", speaker.done, speaker.total);
  if (speaker.kind === "speaking") {
    return speaker.paused ? t("status.speakingPaused", speaker.done + 1, speaker.total) : t("status.speaking", speaker.done + 1, speaker.total);
  }
  return null;
}

/** Hängt die Zustände an den Kit-Handle (`createStatusBarItem`): Text je Zustand, `null` blendet den Eintrag aus. Klick, Klasse und `aria-label` setzt `main.ts` in `onCreate` des Handles. */
export class StatusBar {
  private speaker: SpeakerState = { kind: "idle" };
  private run: RunState = IDLE;
  private dictating = false;

  constructor(private readonly item: StatusBarItemHandle) {
    this.render();
  }

  setSpeaker(s: SpeakerState): void {
    this.speaker = s;
    this.render();
  }

  setRun(s: RunState): void {
    this.run = s;
    this.render();
  }

  setDictating(on: boolean): void {
    this.dictating = on;
    this.render();
  }

  private render(): void {
    this.item.set(statusText(this.speaker, this.run, this.dictating));
  }
}
