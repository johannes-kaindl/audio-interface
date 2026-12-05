// vendored from obsidian-kit@0.131.0, src/obsidian/playback-panel.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Wiedergabe-Leiste für jede Vorlese-Quelle: Status (§8-Status-Indikator), Fortschritt „Abschnitt x von y“, Start-Aktionen des Aufrufers, Pause/Weiter als
 *  Zustands-Knopf (UI-STANDARD §8), Stopp, Stimme und Tempo. Der Zustand kommt als Wert hinein (`update`), Aktionen gehen als Rückrufe hinaus; der Baustein
 *  kennt weder Engine noch Plugin. Texte vom Aufrufer. Vorbild des Zustands: audio-interface `SpeakerState`.
 *
 *  `STATUS_INDICATOR_CSS` und `PLAYBACK_PANEL_CSS` gehören wortgleich in die `styles.css` des Konsumenten.
 *
 *  Zugänglichkeit: native Knöpfe, Auswahl und Regler mit sichtbarer Beschriftung; die Statuszeile ist `role="status"` und wird nur bei einem Wechsel neu
 *  geschrieben (sonst unterbräche die Ansage den Vorlesetext bei jedem Satz); der Fortschritt steht daneben und wird nicht angesagt. Verliert ein fokussierter
 *  Knopf seine Bedienbarkeit (Stopp nach dem Ende), geht der Fokus auf den ersten bedienbaren Start. */
import { setIcon } from "obsidian";
import { buildStatus, paintStatus, type StatusPhase } from "./status-indicator";

export type PlaybackState =
  | { kind: "idle" }
  /** Es wird gerechnet, noch klingt nichts. */
  | { kind: "preparing"; done: number; total: number }
  /** `section` und `sections` nur, wenn die Quelle sie kennt (1-basiert). */
  | { kind: "playing"; paused: boolean; section?: number; sections?: number }
  | { kind: "error"; message: string };

export interface PlaybackVoice { value: string; label: string }

export interface PlaybackModel {
  state: PlaybackState;
  voices?: readonly PlaybackVoice[];
  voice?: string;
  rate?: number;
  /** Je Start-`id`: Grund, warum er gerade nicht geht (steht als Tooltip); `null` oder fehlend heißt bedienbar. */
  blocked?: Readonly<Record<string, string | null>>;
}

export interface PlaybackStart {
  id: string;
  label: string;
  icon?: string;
  run: () => void;
}

export interface PlaybackTexts {
  idle: string;
  preparing: string;
  playing: string;
  paused: string;
  /** „Abschnitt 3 von 12“. */
  section: (section: number, sections: number) => string;
  /** `aria-label` des Fortschrittsbalkens. */
  progress: string;
  /** Zustands-Knopf Pause: die Beschriftung zeigt den Ist-Zustand, der Tooltip nennt zusätzlich die Aktion. */
  pauseOff: string;
  pauseOffTitle: string;
  pauseOn: string;
  pauseOnTitle: string;
  /** Tooltip, solange nichts läuft (der Knopf ist dann gesperrt). */
  pauseIdleTitle: string;
  stop: string;
  voice: string;
  /** Einziger Eintrag, wenn die Stimmenliste leer ist. */
  noVoices: string;
  rate: string;
  rateValue: (rate: number) => string;
}

export interface PlaybackPanelOptions {
  texts: PlaybackTexts;
  /** In Reihenfolge der Anzeige; der erste ist der Primärknopf. */
  starts: readonly PlaybackStart[];
  onTogglePause: () => void;
  onStop: () => void;
  /** Fehlt sie, gibt es keine Stimmzeile. */
  voice?: { onChange: (value: string) => void };
  /** Fehlt es, gibt es keinen Tempo-Regler. Der Rückruf kommt beim Loslassen. */
  rate?: { min: number; max: number; step: number; onChange: (rate: number) => void };
  /** Zusätzliche Klasse des Aufrufers an der Wurzel. */
  cls?: string;
}

export interface PlaybackPanel {
  el: HTMLElement;
  /** Zeichnet den Zustand an Ort und Stelle (kein Neuaufbau, Fokus und Eingaben bleiben). */
  update: (model: PlaybackModel) => void;
}

const HIDDEN = "okit-playback-hidden";

interface Labeled { button: HTMLButtonElement; label: HTMLElement; icon: HTMLElement | null }

function button(parent: HTMLElement, cls: string, text: string, icon: string | undefined): Labeled {
  const el = parent.createEl("button", { cls: `okit-playback-btn ${cls}`, attr: { type: "button" } });
  let iconEl: HTMLElement | null = null;
  if (icon !== undefined) {
    iconEl = el.createSpan({ cls: "okit-playback-icon", attr: { "aria-hidden": "true" } });
    setIcon(iconEl, icon);
  }
  return { button: el, label: el.createSpan({ text }), icon: iconEl };
}

/** Sperrt oder entsperrt und setzt den Tooltip (`null`: keiner). */
function setBlocked(el: HTMLButtonElement, blocked: boolean, title: string | null): void {
  el.disabled = blocked;
  if (title === null) el.removeAttribute("title");
  else el.setAttribute("title", title);
}

function statusLook(state: PlaybackState, texts: PlaybackTexts): { phase: StatusPhase; text: string } {
  switch (state.kind) {
    case "preparing": return { phase: "checking", text: texts.preparing };
    case "playing": return state.paused ? { phase: "idle", text: texts.paused } : { phase: "ok", text: texts.playing };
    case "error": return { phase: "error", text: state.message };
    default: return { phase: "idle", text: texts.idle };
  }
}

function progressOf(state: PlaybackState): { done: number; total: number } | null {
  if (state.kind === "preparing") return state.total > 0 ? { done: state.done, total: state.total } : null;
  if (state.kind === "playing" && state.section !== undefined && state.sections !== undefined && state.sections > 0) return { done: state.section, total: state.sections };
  return null;
}

/** Baut die Leiste unter `parent`. Bis zum ersten `update` sind Pause und Stopp gesperrt. */
export function buildPlaybackPanel(parent: HTMLElement, options: PlaybackPanelOptions): PlaybackPanel {
  const { texts } = options;
  const el = parent.createDiv({ cls: options.cls === undefined ? "okit-playback" : `okit-playback ${options.cls}` });

  const blocked = new Map<string, boolean>();
  const startRow = el.createDiv({ cls: "okit-playback-starts" });
  const starts = options.starts.map((start, i) => {
    const b = button(startRow, "okit-playback-start", start.label, start.icon);
    if (i === 0) b.button.addClass("mod-cta");
    b.button.addEventListener("click", () => { if (blocked.get(start.id) !== true) start.run(); });
    return { id: start.id, ...b };
  });

  const statusRow = el.createDiv({ cls: "okit-playback-statusrow" });
  const status = buildStatus(statusRow, "okit-playback-status");
  status.statusEl.setAttribute("role", "status");
  const section = statusRow.createSpan({ cls: "okit-playback-section" });
  const bar = el.createEl("progress", { cls: `okit-playback-progress ${HIDDEN}`, attr: { "aria-label": texts.progress, max: "1", value: "0" } });

  const controls = el.createDiv({ cls: "okit-playback-controls" });
  const pause = button(controls, "okit-playback-pause", texts.pauseOff, "play");
  const stop = button(controls, "okit-playback-stop", texts.stop, "square");
  pause.button.addEventListener("click", () => { if (!pause.button.disabled) options.onTogglePause(); });
  stop.button.addEventListener("click", () => { if (!stop.button.disabled) options.onStop(); });
  setBlocked(pause.button, true, texts.pauseIdleTitle);
  pause.button.setAttribute("aria-pressed", "false");
  setBlocked(stop.button, true, null);

  let voiceSelect: HTMLSelectElement | null = null;
  const voiceConfig = options.voice;
  if (voiceConfig !== undefined) {
    const field = el.createEl("label", { cls: "okit-playback-field" });
    field.createSpan({ cls: "okit-playback-fieldname", text: texts.voice });
    const select = field.createEl("select", { cls: "dropdown okit-playback-voice" });
    select.addEventListener("change", () => { voiceConfig.onChange(select.value); });
    voiceSelect = select;
  }

  let range: HTMLInputElement | null = null;
  let rateValue: HTMLElement | null = null;
  let dragging = false;
  const rateConfig = options.rate;
  if (rateConfig !== undefined) {
    const field = el.createEl("label", { cls: "okit-playback-field" });
    field.createSpan({ cls: "okit-playback-fieldname", text: texts.rate });
    const input = field.createEl("input", { cls: "slider okit-playback-rate", attr: { type: "range", min: String(rateConfig.min), max: String(rateConfig.max), step: String(rateConfig.step) } });
    const shown = field.createSpan({ cls: "okit-playback-value" });
    input.addEventListener("input", () => { dragging = true; showRate(input, shown, Number(input.value)); });
    input.addEventListener("change", () => { dragging = false; rateConfig.onChange(Number(input.value)); });
    input.addEventListener("blur", () => { dragging = false; });
    range = input;
    rateValue = shown;
  }

  function showRate(input: HTMLInputElement, shown: HTMLElement, rate: number): void {
    const text = texts.rateValue(rate);
    shown.setText(text);
    input.setAttribute("aria-valuetext", text);
  }

  let shownStatus = "";
  let shownVoices = "";

  function paintState(model: PlaybackModel): void {
    const { state } = model;
    const look = statusLook(state, texts);
    const signature = `${look.phase} ${look.text}`;
    if (signature !== shownStatus) {
      paintStatus(status, look.phase, look.text);
      shownStatus = signature;
    }
    const progress = progressOf(state);
    section.setText(progress === null ? "" : texts.section(progress.done, progress.total));
    bar.toggleClass(HIDDEN, progress === null);
    if (progress !== null) {
      bar.setAttribute("max", String(progress.total));
      bar.setAttribute("value", String(progress.done));
    }
    const paused = state.kind === "playing" && state.paused;
    const title = state.kind !== "playing" ? texts.pauseIdleTitle : paused ? texts.pauseOnTitle : texts.pauseOffTitle;
    setBlocked(pause.button, state.kind !== "playing", title);
    pause.button.setAttribute("aria-pressed", paused ? "true" : "false");
    pause.label.setText(paused ? texts.pauseOn : texts.pauseOff);
    if (pause.icon !== null) setIcon(pause.icon, paused ? "pause" : "play");
    setBlocked(stop.button, state.kind !== "playing" && state.kind !== "preparing", null);
    for (const s of starts) {
      const reason = model.blocked?.[s.id] ?? null;
      blocked.set(s.id, reason !== null);
      setBlocked(s.button, reason !== null, reason);
    }
  }

  function paintVoice(select: HTMLSelectElement, model: PlaybackModel): void {
    const voices = model.voices ?? [];
    const signature = JSON.stringify(voices.map((v) => [v.value, v.label]));
    if (signature !== shownVoices || select.children.length === 0) {
      select.empty();
      for (const v of voices.length > 0 ? voices : [{ value: "", label: texts.noVoices }]) {
        select.createEl("option", { text: v.label }).value = v.value;
      }
      shownVoices = signature;
    }
    select.disabled = voices.length === 0;
    select.value = model.voice ?? "";
  }

  function update(model: PlaybackModel): void {
    const active = (el.ownerDocument as Document | undefined)?.activeElement ?? null;
    paintState(model);
    if (voiceSelect !== null) paintVoice(voiceSelect, model);
    if (range !== null && rateValue !== null && !dragging && model.rate !== undefined) {
      range.value = String(model.rate);
      showRate(range, rateValue, model.rate);
    }
    const buttons = [...starts.map((s) => s.button), pause.button, stop.button];
    if (buttons.some((b) => b === active && b.disabled)) starts.find((s) => !s.button.disabled)?.button.focus();
  }

  return { el, update };
}

/** Styles des Bausteins; nur Theme-Variablen, Konsumenten kopieren die Konstante wortgleich in ihre `styles.css`. */
export const PLAYBACK_PANEL_CSS = `
.okit-playback { display: flex; flex-direction: column; gap: var(--size-4-2); }
.okit-playback-starts, .okit-playback-controls { display: flex; flex-wrap: wrap; gap: var(--size-4-2); }
.okit-playback-starts button, .okit-playback-controls button { flex: 1 1 auto; min-width: 0; }
.okit-playback-btn { gap: var(--size-4-1); }
.okit-playback-icon { display: inline-flex; align-items: center; }
.okit-playback-icon svg { width: 14px; height: 14px; }
/* Der gedrückte Zustand trägt Symbol, Text und Rand, nie die Farbe allein. */
.okit-playback-pause[aria-pressed="true"] { border: 1px solid var(--interactive-accent); }
.okit-playback-statusrow { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--size-4-1) var(--size-4-2); }
.okit-playback-status { min-width: 0; overflow-wrap: anywhere; }
.okit-playback-section { color: var(--text-muted); font-size: var(--font-ui-smaller); }
/* Spur und Füllung selbst gezeichnet: die native Darstellung zeigte im hellen Thema keine Füllung. */
.okit-playback-progress { appearance: none; width: 100%; height: var(--size-4-1); border: none; border-radius: var(--radius-s); overflow: hidden; background: var(--background-modifier-border); }
.okit-playback-progress::-webkit-progress-bar { background: var(--background-modifier-border); }
.okit-playback-progress::-webkit-progress-value { background: var(--interactive-accent); }
.okit-playback-hidden { display: none; }
.okit-playback-field { display: flex; flex-wrap: wrap; align-items: center; gap: var(--size-4-1) var(--size-4-2); font-size: var(--font-ui-small); }
.okit-playback-fieldname { flex: 0 0 auto; min-width: var(--size-4-12); color: var(--text-muted); }
.okit-playback-voice { flex: 1 1 8em; min-width: 0; max-width: 100%; }
.okit-playback-rate { flex: 1 1 8em; min-width: 0; }
.okit-playback-value { flex: 0 0 auto; font-variant-numeric: tabular-nums; }
.is-mobile .okit-playback button.okit-playback-btn { min-height: calc(var(--size-4-10) + var(--size-4-1)); }
.is-mobile .okit-playback select.okit-playback-voice { min-height: calc(var(--size-4-10) + var(--size-4-1)); }
`;
