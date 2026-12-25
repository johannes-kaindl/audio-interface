// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/obsidian/insert-prose.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Diktierten Fließtext an der Schreibmarke einfügen. Den Ort bestimmt der Kit-Baustein `insertAtCursor` (Frontmatter und Zäune sind Sperrzone);
// er schreibt hier zuerst in eine Attrappe, damit die Leerzeichen zum tatsächlichen Ziel passen.
import type { Editor, EditorPosition } from "obsidian";
import { insertAtCursor } from "../../../kit-obsidian/insert-at-cursor";

/** Fügt `text` ein und setzt die Marke dahinter. Wirft die Zaun-Fehler von `insertAtCursor`; dann ist nichts geschrieben. */
export function insertProse(editor: Editor, text: string): void {
  const planned: { text: string; at: EditorPosition }[] = [];
  insertAtCursor({
    editor: {
      getValue: () => editor.getValue(),
      somethingSelected: () => editor.somethingSelected(),
      getCursor: (side?: "from" | "to" | "head" | "anchor") => editor.getCursor(side),
      replaceRange: (replacement: string, at: EditorPosition) => { planned.push({ text: replacement, at }); },
    } as unknown as Editor,
  }, text);
  for (const { text: raw, at: proposed } of planned) {
    // Frontmatter und Zäune verschiebt der Baustein an einen neuen Absatz (Umbruch vorn). Ohne Umbruch bleibt es die Schreibmarke: Fließtext teilt Zitat- und Tabellenzeilen nicht in Blöcke.
    const at = raw.includes("\n") ? proposed : editor.getCursor("to");
    const before = editor.getRange({ line: at.line, ch: 0 }, at);
    const offset = editor.posToOffset(at);
    const next = editor.getValue().slice(offset, offset + 1);
    const lead = !raw.startsWith("\n") && /[\p{L}\p{N}.,;:!?…)\]}]$/u.test(before) ? " " : "";
    const trail = /^[\p{L}\p{N}]/u.test(next) ? " " : "";
    const inserted = `${lead}${raw}${trail}`;
    editor.replaceRange(inserted, at);
    editor.setCursor(editor.offsetToPos(offset + inserted.length));
  }
}
