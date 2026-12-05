// vendored from obsidian-kit@0.131.0, src/apps/audio-interface/obsidian/note-audio.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Audiodateien, die eine Notiz einbettet (`![[aufnahme.m4a]]` oder `![](aufnahme.m4a)`), in Reihenfolge und jede einmal. Quelle ist Obsidians Zwischenspeicher, die Notiz wird nicht gelesen. */
import type { App, TFile } from "obsidian";
import { resolveLinkTarget } from "../../../kit-obsidian/resolve-link";
import { isTranscribableAudio } from "../core/dictation-service";

export function noteAudioFiles(app: App, note: TFile): TFile[] {
  const found = new Map<string, TFile>();
  for (const embed of app.metadataCache.getFileCache(note)?.embeds ?? []) {
    const target = resolveLinkTarget(app, embed.link, note.path);
    if (target.ok && isTranscribableAudio(target.file.path)) found.set(target.file.path, target.file);
  }
  return [...found.values()];
}
