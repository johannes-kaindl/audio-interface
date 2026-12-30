// vendored from obsidian-kit@0.172.0, src/apps/audio-interface/obsidian/insert-prose.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Diktierten Fließtext an der Schreibmarke einfügen. Den Ort bestimmt der Kit-Baustein `insertAtCursor` (Frontmatter und Zäune sind Sperrzone);
// er schreibt hier in eine Attrappe, damit die Leerzeichen zum tatsächlichen Ziel passen. Geschrieben und gesichert wird mit `writeInView`.
import type { Editor, EditorPosition } from "obsidian";
import { insertAtCursor } from "../../../kit-obsidian/insert-at-cursor";
import type { ViewChange } from "../../../kit-obsidian/write-in-view";
import { quietMarkdown } from "../../../kit/quiet-code";

/** Was `text` an der Schreibmarke ändert; danach steht sie dahinter. Wirft die Zaun-Fehler von `insertAtCursor`. Schreibt selbst nichts. */
export function proseAt(editor: Editor, text: string): ViewChange {
  let planned: { text: string; at: EditorPosition } = { text, at: editor.getCursor("to") };
  insertAtCursor({
    editor: {
      getValue: () => editor.getValue(),
      somethingSelected: () => editor.somethingSelected(),
      getCursor: (side?: "from" | "to" | "head" | "anchor") => editor.getCursor(side),
      replaceRange: (replacement: string, at: EditorPosition) => { planned = { text: replacement, at }; },
    } as unknown as Editor,
  }, text);
  const { text: raw, at: proposed } = planned;
  // Frontmatter und Zäune verschiebt der Baustein an einen neuen Absatz (Umbruch vorn). Ohne Umbruch bleibt es die Schreibmarke: Fließtext teilt Zitat- und Tabellenzeilen nicht in Blöcke.
  const at = raw.includes("\n") ? proposed : editor.getCursor("to");
  const before = editor.getRange({ line: at.line, ch: 0 }, at);
  const offset = editor.posToOffset(at);
  const note = editor.getValue();
  const next = note.slice(offset, offset + 1);
  const lead = !raw.startsWith("\n") && /[\p{L}\p{N}.,;:!?…)\]}]$/u.test(before) ? " " : "";
  const trail = /^[\p{L}\p{N}]/u.test(next) ? " " : "";
  // Erkannter Text bleibt in der Notiz Text, auch zusammen mit dem, was um die Schreibmarke steht.
  const around = { before: note.slice(0, offset), after: note.slice(offset) };
  return { text: quietMarkdown(`${lead}${raw}${trail}`, { around }), from: at, select: "end" };
}
