// vendored from code-kit@0.145.0, src/ts/pure/speech-text.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// New in code-kit (Welle 48, F29): lifted from audio-interface `core/speech-text.ts`, which turns Markdown into the chunks a speech engine
// reads, each with the pause after it. Rules oriented on voicelab `markdown.py` (`strip_markdown`/`chunk`). Difference in the interface:
// `prepareSpeech` takes the BODY; a caller with front matter cuts it off first (the app used obsidian-kit `splitFrontmatter`).
//
// Differences in behaviour, all to keep the running time linear on foreign text (tests hold the original against it on ordinary Markdown):
//  - links and embeds: the bracket classes do not cross a `[`, and a link target is read to at most 2000 characters (`[[[[…` and `[a](…`
//    without `)` scanned to the end from every start);
//  - headings, callouts and list items take the rest of the line also when it holds U+2028 (it was not recognized before);
//  - HTML tags, table rows and the table delimiter are read without backtracking, abbreviations only at the end of the last sentence piece.

/** One piece of text for the engine and the silence after it (samples for Piper, a timer between utterances for the system voice). */
export interface SpeechChunk {
  text: string;
  pauseAfterMs: number;
}

export const PAUSE_MS = { sentence: 250, paragraph: 600, heading: 900 } as const;

const FENCE = /```[\s\S]*?```/g;
const COMMENT = /%%[\s\S]*?%%/g;
const EMBED = /!\[\[[^[\]]*\]\]|!\[[^[\]]*\]\([^)]{0,2000}\)/g;
const WIKILINK = /\[\[([^[\]|#]*)(?:#[^[\]|]*)?(?:\|([^[\]]*))?\]\]/g;
const MDLINK = /\[([^[\]]*)\]\([^)]{0,2000}\)/g;
const HRULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+([\s\S]*)$/;
const CALLOUT = /^\s*>\s*\[!([^\]]+)\][+-]?\s*([\s\S]*)$/;
const QUOTE_MARK = /^\s*>\s?/;
const LIST = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?([\s\S]*)$/;
const TABLE_SEP = /^\s*(?:\|\s*)?:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*(?:\|\s*)?$/;
const TAG_OPEN = /<\/?[a-zA-Z]/g;

/** What `/<\/?[a-zA-Z][^>]*>/g` removes, in one pass. */
function stripHtmlTags(s: string): string {
  let out = "";
  let from = 0;
  let close = -1;
  TAG_OPEN.lastIndex = 0;
  for (let m = TAG_OPEN.exec(s); m; m = TAG_OPEN.exec(s)) {
    const after = m.index + m[0].length;
    if (close < after) close = s.indexOf(">", after);
    if (close === -1) break;
    out += s.slice(from, m.index);
    from = close + 1;
    TAG_OPEN.lastIndex = from;
  }
  return out + s.slice(from);
}

function inline(s: string): string {
  const linked = s
    .replace(EMBED, "")
    .replace(WIKILINK, (_m, target: string, alias?: string) => {
      const name = target.split("/").pop() ?? target;
      return (alias ?? name).trim();
    })
    .replace(MDLINK, "$1");
  return stripHtmlTags(linked)
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^\w])\*([^*\n]+)\*/g, "$1$2")
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, "$1$2")
    .replace(/==([^=]+)==/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Abbreviations after which a full stop and a capital are no end of a sentence (German and English, lower case). */
const ABBREVIATIONS = new Set([
  "dr", "prof", "hr", "fr", "frau", "herr", "nr", "no", "z.b", "bzw", "ca", "evtl", "ggf", "usw", "u.a", "str", "st",
  "tel", "abs", "art", "bd", "d.h", "etc", "vs", "inkl", "exkl", "max", "min", "mr", "mrs", "ms", "e.g", "i.e", "vgl", "sog",
]);

/** Longer than any abbreviation, so that looking only at the end of a piece cannot turn the tail of a long word into one. */
const TAIL = 32;

function endsWithAbbreviation(piece: string): boolean {
  const m = piece.slice(-TAIL).match(/([\p{L}.]+)\.$/u);
  if (!m) return false;
  const word = (m[1] ?? "").toLowerCase();
  return ABBREVIATIONS.has(word) || /^\p{L}$/u.test(word); // initials like "J."
}

// No lookbehind (older iOS web views): the punctuation is captured and a marker takes the place of the blank behind it.
const SENTENCE_BOUNDARY = /([.!?…])\s+(?=[A-ZÄÖÜ0-9„"'“([])/gu;
const SENTENCE_MARKER = "\u0000";

/** Sentence limits: punctuation, blank, then a capital, digit, quotation mark or bracket. "8.30 Uhr" stays together (no blank after the
 *  stop), "Dr. Müller" by the list of abbreviations. */
export function splitSentences(paragraph: string): string[] {
  const trimmed = paragraph.trim();
  if (!trimmed) return [];
  const pieces = trimmed
    .replace(SENTENCE_BOUNDARY, `$1${SENTENCE_MARKER}`)
    .split(SENTENCE_MARKER)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[][] = [];
  for (const piece of pieces) {
    const sentence = out[out.length - 1];
    if (sentence && endsWithAbbreviation(sentence[sentence.length - 1] ?? "")) sentence.push(piece);
    else out.push([piece]);
  }
  return out.map((parts) => parts.join(" "));
}

/** The chunks of a Markdown body in reading order: code blocks, `%%` comments, embeds and markup are gone; headings, callout titles, list
 *  items and table rows are their own chunk, paragraphs are split into sentences. */
export function prepareSpeech(markdown: string): SpeechChunk[] {
  const body = markdown.replace(FENCE, "").replace(COMMENT, "");
  const chunks: SpeechChunk[] = [];
  let para: string[] = [];

  const push = (text: string, pauseAfterMs: number): void => {
    if (text) chunks.push({ text, pauseAfterMs });
  };
  const flushPara = (): void => {
    const text = inline(para.join(" "));
    para = [];
    if (!text) return;
    const sentences = splitSentences(text);
    sentences.forEach((s, i) => push(s, i === sentences.length - 1 ? PAUSE_MS.paragraph : PAUSE_MS.sentence));
  };

  for (const raw of body.split(/\r?\n/)) {
    const callout = raw.match(CALLOUT);
    if (callout) {
      flushPara();
      push(inline(callout[2] ?? "") || (callout[1] ?? "").trim(), PAUSE_MS.heading);
      continue;
    }
    const line = raw.replace(QUOTE_MARK, "");
    const bare = line.trim();
    if (bare === "" || HRULE.test(line)) {
      flushPara();
      continue;
    }
    const h = line.match(HEADING);
    if (h) {
      flushPara();
      push(inline(h[2] ?? ""), PAUSE_MS.heading);
      continue;
    }
    if (TABLE_SEP.test(line)) continue;
    if (bare.length > 1 && bare.startsWith("|") && bare.endsWith("|")) {
      flushPara();
      const cells = line.split("|").map((c) => inline(c)).filter(Boolean);
      push(cells.join(", "), PAUSE_MS.sentence);
      continue;
    }
    const li = line.match(LIST);
    if (li) {
      flushPara();
      push(inline(li[1] ?? ""), PAUSE_MS.sentence);
      continue;
    }
    para.push(line);
  }
  flushPara();
  return chunks;
}
