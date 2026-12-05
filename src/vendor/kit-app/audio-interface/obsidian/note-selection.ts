// vendored from obsidian-kit@0.131.0, src/apps/audio-interface/obsidian/note-selection.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Markierung einer Notiz, wenn ein Klick in der Seitenleiste den Editor verlassen hat. Im Bearbeitungsmodus hält der Editor sie; im Lesemodus steht sie im gerenderten Text,
 *  und die Editor-Markierung ist von früher (sie zu sprechen hieße, einen anderen Text zu lesen, als der Nutzer markiert sieht). */
import type { MarkdownView } from "obsidian";

export function noteSelection(view: MarkdownView): string {
  if (view.getMode() !== "preview") return view.editor.getSelection();
  const selection = view.contentEl.ownerDocument.getSelection();
  const anchor = selection?.anchorNode ?? null;
  return selection !== null && anchor !== null && view.contentEl.contains(anchor) ? selection.toString() : "";
}
