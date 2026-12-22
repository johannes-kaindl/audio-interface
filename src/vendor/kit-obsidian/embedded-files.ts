// vendored from obsidian-kit@0.161.1, src/obsidian/embedded-files.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** embedded-files — the files a note embeds (`![[take.m4a]]` or `![](take.m4a)`), in order of appearance and each once. The source is
 *  Obsidian's metadata cache, the note is not read. Lifted from app `audio-interface` (`noteAudioFiles`), the filter is injected. */
import type { App, TFile } from "obsidian";
import { resolveLinkTarget } from "./resolve-link";

/** `accept` picks the files that count (default: every file). Embeds that resolve to no vault file (missing, folder, URL) are left out;
 *  a note without a cache entry has none. */
export function embeddedFiles(app: App, note: TFile, accept: (file: TFile) => boolean = () => true): TFile[] {
  const found = new Map<string, TFile>();
  for (const embed of app.metadataCache.getFileCache(note)?.embeds ?? []) {
    const target = resolveLinkTarget(app, embed.link, note.path);
    if (target.ok && accept(target.file)) found.set(target.file.path, target.file);
  }
  return [...found.values()];
}
