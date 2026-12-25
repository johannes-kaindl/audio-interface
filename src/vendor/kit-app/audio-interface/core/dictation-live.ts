// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/core/dictation-live.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Live-Diktat gegen `WS /listen` des `audio-ui`-Diensts (ab 0.3.0): wie eine Dienst-Nachricht gelesen wird. Pur, ohne `obsidian` und DOM. */

export type ListenEvent =
  | { type: "ready" }
  | { type: "speech"; active: boolean }
  | { type: "segment"; text: string }
  | { type: "done" }
  | { type: "error"; code: string; detail: string };

/** `null` für alles, was nicht zum Vertrag passt (fremde Software auf dem Port). */
export function parseListenEvent(data: unknown): ListenEvent | null {
  if (typeof data !== "string") return null;
  let raw: { type?: unknown; active?: unknown; text?: unknown; code?: unknown; detail?: unknown };
  try {
    const parsed = JSON.parse(data) as unknown;
    if (typeof parsed !== "object" || parsed === null) return null;
    raw = parsed;
  } catch {
    return null;
  }
  switch (raw.type) {
    case "ready":
    case "done":
      return { type: raw.type };
    case "speech":
      return typeof raw.active === "boolean" ? { type: "speech", active: raw.active } : null;
    case "segment":
      return typeof raw.text === "string" ? { type: "segment", text: raw.text } : null;
    case "error":
      return { type: "error", code: typeof raw.code === "string" ? raw.code : "", detail: typeof raw.detail === "string" ? raw.detail : "" };
    default:
      return null;
  }
}
