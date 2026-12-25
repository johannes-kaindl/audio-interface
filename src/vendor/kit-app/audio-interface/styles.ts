// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/styles.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { DROPDOWN_MEASURE_CSS } from "../../kit-obsidian/dropdown-measure";
/** Das Stylesheet von Audio Interface (Präfix `audio-interface-`): nur Theme-Variablen (UI-STANDARD §3). Das Plugin kopiert die Konstante in seine `styles.css` (Store-Artefakt), danach `STATUS_INDICATOR_CSS` (`status-indicator`), `PLAYBACK_PANEL_CSS` (`playback-panel`), `MODEL_ROW_CSS` (`model-row`), `SETTINGS_OVERVIEW_CSS` (`settings-overview`, Warnzeile der Einstellungsseite) und `SETTING_STATUS_CSS` (`setting-status`, Vorschau des Dateinamen-Schemas). */
export const AUDIO_INTERFACE_CSS = DROPDOWN_MEASURE_CSS + `/* audio-interface — nur Theme-Variablen (UI-STANDARD). */
.audio-interface-status.is-hidden {
  display: none;
}
.audio-interface-status {
  cursor: pointer;
}
.audio-interface-view {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-3);
}
.audio-interface-view .audio-interface-hidden {
  display: none;
}
.audio-interface-body {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-3);
}
.audio-interface-note {
  color: var(--text-muted);
  font-size: var(--font-ui-smaller);
  overflow-wrap: anywhere;
}
.audio-interface-section {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-2);
  border-top: 1px solid var(--background-modifier-border);
  padding-top: var(--size-4-3);
}
.audio-interface-heading {
  margin: 0;
  font-size: var(--font-ui-medium);
}
.audio-interface-hint {
  color: var(--text-muted);
  font-size: var(--font-ui-small);
  overflow-wrap: anywhere;
}
.audio-interface-export-hint,
.audio-interface-dictation-hint,
.audio-interface-transcribe-hint,
.audio-interface-empty,
.audio-interface-run {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--size-4-2);
}
.audio-interface-empty-heading {
  font-weight: var(--font-semibold);
}
.audio-interface-dictation {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-2);
}
.audio-interface-draft {
  width: 100%;
  resize: vertical;
}
.audio-interface-starts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--size-4-2);
}
.audio-interface-starts button {
  flex: 1 1 auto;
  min-width: 0;
}
.audio-interface-run-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  align-self: stretch;
  gap: var(--size-4-1) var(--size-4-2);
}
.audio-interface-count {
  color: var(--text-muted);
  font-size: var(--font-ui-smaller);
  font-variant-numeric: tabular-nums;
}
/* Spur und Füllung selbst gezeichnet wie in obsidian/playback-panel: die native Darstellung zeigte im hellen Thema keine Füllung. */
.audio-interface-progress {
  appearance: none;
  width: 100%;
  height: var(--size-4-1);
  border: none;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: var(--background-modifier-border);
}
.audio-interface-progress::-webkit-progress-bar {
  background: var(--background-modifier-border);
}
.audio-interface-progress::-webkit-progress-value {
  background: var(--interactive-accent);
}
.audio-interface-outcome {
  min-width: 0;
  overflow-wrap: anywhere;
}
.audio-interface-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--size-4-2);
}
.audio-interface-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--size-4-2);
}
.audio-interface-file {
  min-width: 0;
  overflow-wrap: anywhere;
}
.audio-interface-row button {
  flex: 0 0 auto;
}
.audio-interface-row button[aria-disabled="true"],
.audio-interface-cancel[aria-disabled="true"],
.audio-interface-dictation button[aria-disabled="true"] {
  opacity: 0.6;
  cursor: default;
}
.is-mobile .audio-interface-view button {
  min-height: calc(var(--size-4-10) + var(--size-4-1));
}
.audio-interface-status:focus-visible { outline: 2px solid var(--interactive-accent); outline-offset: -2px; }
`;
