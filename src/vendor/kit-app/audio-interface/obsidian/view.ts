// vendored from obsidian-kit@0.169.0, src/apps/audio-interface/obsidian/view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Werkbank: die eine Seitenleisten-Ansicht von Audio Interface (UI-STANDARD §1). Vier Bereiche (Wiedergabe, Als Audiodatei, Transkribieren, Diktieren) und ein Leerzustand.
 *  Die Ansicht kennt weder Plugin noch Engine: das Modell kommt fertig aus dem Host, Aktionen gehen als Rückrufe hinaus. Das Gerüst wird einmal gebaut und dann an Ort und Stelle
 *  gezeichnet, damit Fokus, Regler und die Knöpfe unter dem Mauszeiger beim Wechsel der Notiz bestehen bleiben. */
import { ItemView, type App, type WorkspaceLeaf } from "obsidian";
import { buildPlaybackPanel, type PlaybackPanel } from "../../../kit-obsidian/playback-panel";
import { buildStatus, paintStatus, type StatusParts } from "../../../kit-obsidian/status-indicator";
import { openSidebarView } from "../../../kit-obsidian/sidebar-view";
import { SPEAK_RATE } from "../core/settings-types";
import { t } from "../strings";
import type { WorkbenchModel } from "./workbench-model";

export const VIEW_TYPE_AUDIO_INTERFACE = "audio-interface-view";

export type SpeakScope = "note" | "selection";

/** Schmaler Host-Vertrag (UI-STANDARD §4): ein Leser, `void`-Aktionen, ein Abonnement. */
export interface WorkbenchHost {
  model(): WorkbenchModel;
  speak(scope: SpeakScope): void;
  togglePause(): void;
  stopReading(): void;
  setVoice(uri: string): void;
  setRate(rate: number): void;
  exportWav(scope: SpeakScope): void;
  cancelExport(): void;
  transcribe(path: string): void;
  startDictation(): void;
  stopDictation(): void;
  /** Der Beenden-Knopf: wie `stopDictation`, im hängenden Abschluss beendet er das Warten. */
  pressDictationStop(): void;
  setDictationDraft(text: string): void;
  insertDictation(): void;
  discardDictation(): void;
  openSettings(): void;
  /** Meldet sich an; der Rückgabewert meldet wieder ab. */
  onChange(cb: () => void): () => void;
}

const HIDDEN = "audio-interface-hidden";

interface Parts {
  empty: HTMLElement;
  body: HTMLElement;
  note: HTMLElement;
  panel: PlaybackPanel;
  voiceHint: HTMLElement;
  starts: HTMLElement;
  startButtons: HTMLButtonElement[];
  exportHint: HTMLElement;
  exportHintText: HTMLElement;
  run: HTMLElement;
  runStatus: StatusParts;
  runCount: HTMLElement;
  runBar: HTMLProgressElement;
  cancel: HTMLButtonElement;
  outcome: StatusParts;
  transcribeHint: HTMLElement;
  transcribeHintText: HTMLElement;
  transcribeSettings: HTMLButtonElement;
  list: HTMLElement;
  dictationHint: HTMLElement;
  dictationHintText: HTMLElement;
  dictationSettings: HTMLButtonElement;
  dictation: HTMLElement;
  dictationStatus: StatusParts;
  dictationStart: HTMLButtonElement;
  dictationStop: HTMLButtonElement;
  draft: HTMLTextAreaElement;
  dictationInsert: HTMLButtonElement;
  dictationDiscard: HTMLButtonElement;
}

interface Row { path: string; button: HTMLButtonElement }

export class AudioWorkbenchView extends ItemView {
  private parts: Parts | null = null;
  private rows: Row[] = [];
  private listSignature = "";
  private runStatusText = "";
  private outcomeText = "";
  private dictationStateText = "";
  private unsubscribe: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly host: WorkbenchHost) {
    super(leaf);
  }

  getViewType(): string { return VIEW_TYPE_AUDIO_INTERFACE; }
  getDisplayText(): string { return t("view.title"); }
  getIcon(): string { return "audio-lines"; }

  onOpen(): Promise<void> {
    this.contentEl.empty();
    const root = this.contentEl.createDiv({ cls: "audio-interface-view" });
    this.listSignature = "";
    this.runStatusText = "";
    this.outcomeText = "";
    this.dictationStateText = "";
    this.rows = [];
    const empty = this.buildEmpty(root);
    const body = root.createDiv({ cls: "audio-interface-body" });
    const note = body.createDiv({ cls: "audio-interface-note" });
    const playback = this.buildSection(body, t("view.playback.heading"));
    const panel = this.buildPanel(playback);
    const voiceHint = playback.createDiv({ cls: "audio-interface-hint" });
    const exportParts = this.buildExport(this.buildSection(body, t("view.export.heading")));
    const transcribe = this.buildTranscribe(this.buildSection(body, t("view.transcribe.heading")));
    const dictation = this.buildDictation(this.buildSection(body, t("view.dictation.heading")));
    this.parts = { empty, body, note, panel, voiceHint, ...exportParts, ...transcribe, ...dictation };

    this.unsubscribe = this.host.onChange(() => { this.render(); });
    // Die Aktionen beziehen sich auf die Notiz im Hauptbereich: Liste und Zustand folgen dem Wechsel und den Änderungen.
    const repaint = (): void => { this.render(); };
    this.registerEvent(this.app.workspace.on("active-leaf-change", repaint));
    this.registerEvent(this.app.workspace.on("file-open", repaint));
    this.registerEvent(this.app.workspace.on("layout-change", repaint));
    this.registerEvent(this.app.metadataCache.on("changed", repaint));
    this.registerEvent(this.app.vault.on("create", repaint));
    this.registerEvent(this.app.vault.on("delete", repaint));
    this.registerEvent(this.app.vault.on("rename", repaint));
    this.render();
    return Promise.resolve();
  }

  onClose(): Promise<void> {
    // Ohne Ansicht gäbe es keinen sichtbaren Hinweis auf das offene Mikrofon.
    this.host.stopDictation();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.contentEl.empty();
    this.parts = null;
    this.rows = [];
    return Promise.resolve();
  }

  private buildSection(parent: HTMLElement, heading: string): HTMLElement {
    const section = parent.createEl("section", { cls: "audio-interface-section", attr: { "aria-label": heading } });
    section.createEl("h4", { cls: "audio-interface-heading", text: heading });
    return section;
  }

  private settingsButton(parent: HTMLElement, cls: string): HTMLButtonElement {
    const button = parent.createEl("button", { cls, text: t("view.openSettings"), attr: { type: "button" } });
    button.addEventListener("click", () => { this.host.openSettings(); });
    return button;
  }

  private buildEmpty(root: HTMLElement): HTMLElement {
    const empty = root.createDiv({ cls: `audio-interface-empty ${HIDDEN}` });
    empty.createDiv({ cls: "audio-interface-empty-heading", text: t("view.noNote") });
    empty.createDiv({ cls: "audio-interface-hint", text: t("view.noNoteDesc") });
    this.settingsButton(empty, "mod-cta");
    return empty;
  }

  private buildPanel(parent: HTMLElement): PlaybackPanel {
    const panel = buildPlaybackPanel(parent, {
      cls: "audio-interface-playback",
      texts: {
        idle: t("view.playback.ready"),
        preparing: t("view.playback.preparing"),
        playing: t("view.playback.playing"),
        paused: t("view.playback.paused"),
        section: (section, sections) => t("view.playback.section", section, sections),
        progress: t("view.playback.progress"),
        pauseOff: t("view.playback.pauseOff"),
        pauseOffTitle: t("view.playback.pauseOffTitle"),
        pauseOn: t("view.playback.pauseOn"),
        pauseOnTitle: t("view.playback.pauseOnTitle"),
        pauseIdleTitle: t("view.playback.pauseIdleTitle"),
        stop: t("view.playback.stop"),
        voice: t("settings.speakVoiceUri.name"),
        noVoices: t("view.playback.noVoices"),
        rate: t("settings.speakRate.name"),
        rateValue: (rate) => `${rate.toFixed(1)}×`,
      },
      starts: [
        { id: "note", label: t("cmd.speakNote"), icon: "play", run: () => { this.host.speak("note"); } },
        { id: "selection", label: t("cmd.speakSelection"), icon: "text-select", run: () => { this.host.speak("selection"); } },
      ],
      onTogglePause: () => { this.host.togglePause(); },
      onStop: () => { this.host.stopReading(); },
      voice: { onChange: (uri) => { this.host.setVoice(uri); } },
      rate: { min: SPEAK_RATE.min, max: SPEAK_RATE.max, step: SPEAK_RATE.step, onChange: (rate) => { this.host.setRate(rate); } },
    });
    this.keepSelectionOnPress(panel.el, ".okit-playback-start");
    return panel;
  }

  /** Ein Mausdruck auf einen Start nimmt dem Editor sonst Fokus und (im Lesemodus) Markierung; die Tastatur ist davon unberührt. */
  private keepSelectionOnPress(el: HTMLElement, selector: string): void {
    el.addEventListener("mousedown", (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.(selector)) e.preventDefault();
    });
  }

  private buildExport(section: HTMLElement): Pick<Parts, "starts" | "startButtons" | "exportHint" | "exportHintText" | "run" | "runStatus" | "runCount" | "runBar" | "cancel" | "outcome"> {
    const exportHint = section.createDiv({ cls: `audio-interface-export-hint ${HIDDEN}` });
    const exportHintText = exportHint.createDiv({ cls: "audio-interface-hint" });
    this.settingsButton(exportHint, "audio-interface-settings");
    const starts = section.createDiv({ cls: "audio-interface-starts" });
    const startButtons = (["note", "selection"] as const).map((scope) => {
      const button = starts.createEl("button", { cls: "audio-interface-export-start", text: t(scope === "note" ? "view.export.note" : "view.export.selection"), attr: { type: "button" } });
      button.addEventListener("click", () => { if (!button.disabled) this.host.exportWav(scope); });
      return button;
    });
    this.keepSelectionOnPress(starts, ".audio-interface-export-start");
    const run = section.createDiv({ cls: `audio-interface-run ${HIDDEN}` });
    const head = run.createDiv({ cls: "audio-interface-run-head" });
    const runStatus = buildStatus(head, "audio-interface-run-status");
    runStatus.statusEl.setAttribute("role", "status");
    const runCount = head.createSpan({ cls: "audio-interface-count" });
    const runBar = run.createEl("progress", { cls: "audio-interface-progress", attr: { "aria-label": t("view.export.progress") } });
    const cancel = run.createEl("button", { cls: "audio-interface-cancel", text: t("view.export.cancel"), attr: { type: "button" } });
    cancel.addEventListener("click", () => { if (cancel.getAttribute("aria-disabled") !== "true") this.host.cancelExport(); });
    const outcome = buildStatus(section, `audio-interface-outcome ${HIDDEN}`);
    outcome.statusEl.setAttribute("role", "status");
    return { starts, startButtons, exportHint, exportHintText, run, runStatus, runCount, runBar, cancel, outcome };
  }

  private buildTranscribe(section: HTMLElement): Pick<Parts, "transcribeHint" | "transcribeHintText" | "transcribeSettings" | "list"> {
    const transcribeHint = section.createDiv({ cls: `audio-interface-transcribe-hint ${HIDDEN}` });
    const transcribeHintText = transcribeHint.createDiv({ cls: "audio-interface-hint" });
    const transcribeSettings = this.settingsButton(transcribeHint, "audio-interface-settings");
    const list = section.createEl("ul", { cls: "audio-interface-list" });
    return { transcribeHint, transcribeHintText, transcribeSettings, list };
  }

  private buildDictation(section: HTMLElement): Pick<Parts, "dictationHint" | "dictationHintText" | "dictationSettings" | "dictation" | "dictationStatus" | "dictationStart" | "dictationStop" | "draft" | "dictationInsert" | "dictationDiscard"> {
    const dictationHint = section.createDiv({ cls: `audio-interface-dictation-hint ${HIDDEN}` });
    const dictationHintText = dictationHint.createDiv({ cls: "audio-interface-hint" });
    const dictationSettings = this.settingsButton(dictationHint, "audio-interface-settings");
    const dictation = section.createDiv({ cls: `audio-interface-dictation ${HIDDEN}` });
    const button = (parent: HTMLElement, cls: string, text: string, run: () => void): HTMLButtonElement => {
      const el = parent.createEl("button", { cls, text, attr: { type: "button" } });
      // `aria-disabled` statt `disabled`: der Fokus bleibt auf dem Knopf, wenn er gesperrt wird.
      el.addEventListener("click", () => { if (el.getAttribute("aria-disabled") !== "true") run(); });
      return el;
    };
    const controls = dictation.createDiv({ cls: "audio-interface-starts" });
    const dictationStart = button(controls, "audio-interface-dictation-start", t("view.dictation.start"), () => { this.host.startDictation(); });
    const dictationStop = button(controls, "audio-interface-dictation-stop", t("view.dictation.stop"), () => { this.host.pressDictationStop(); });
    const dictationStatus = buildStatus(dictation, "audio-interface-dictation-status");
    dictationStatus.statusEl.setAttribute("role", "status");
    const draft = dictation.createEl("textarea", { cls: "audio-interface-draft", attr: { rows: "5", placeholder: t("view.dictation.placeholder"), "aria-label": t("view.dictation.draft") } });
    draft.addEventListener("input", () => { this.host.setDictationDraft(draft.value); });
    const actions = dictation.createDiv({ cls: "audio-interface-starts" });
    const dictationInsert = button(actions, "audio-interface-dictation-insert", t("view.dictation.insert"), () => { this.host.insertDictation(); });
    const dictationDiscard = button(actions, "audio-interface-dictation-discard", t("view.dictation.discard"), () => { this.host.discardDictation(); });
    return { dictationHint, dictationHintText, dictationSettings, dictation, dictationStatus, dictationStart, dictationStop, draft, dictationInsert, dictationDiscard };
  }

  private renderDictation(parts: Parts, model: WorkbenchModel): void {
    const d = model.dictation;
    parts.dictationHint.toggleClass(HIDDEN, d.availability === "ready");
    parts.dictationHintText.setText(d.availability === "desktop-only" ? t("view.dictation.desktopOnly") : t("view.dictation.off"));
    parts.dictationSettings.toggleClass(HIDDEN, d.availability !== "off");
    parts.dictation.toggleClass(HIDDEN, !d.visible);
    const enable = (el: HTMLButtonElement, on: boolean): void => { el.setAttribute("aria-disabled", on ? "false" : "true"); };
    enable(parts.dictationStart, d.canStart);
    enable(parts.dictationStop, d.canStop);
    if (parts.dictationStop.textContent !== d.stopLabel) parts.dictationStop.setText(d.stopLabel);
    enable(parts.dictationInsert, d.canInsert);
    enable(parts.dictationDiscard, d.hasDraft);
    parts.dictationStatus.statusEl.toggleClass(HIDDEN, d.state === null);
    if (d.state !== null && d.state.text !== this.dictationStateText) paintStatus(parts.dictationStatus, d.state.phase, d.state.text);
    this.dictationStateText = d.state?.text ?? "";
    // Nur bei Abweichung schreiben, sonst sprünge die Einfügemarke beim Tippen ans Ende.
    if (parts.draft.value !== d.draft) {
      const { selectionStart, selectionEnd } = parts.draft;
      parts.draft.value = d.draft;
      parts.draft.setSelectionRange?.(selectionStart, selectionEnd);
    }
  }

  /** Zeichnet das Gerüst aus dem Modell des Hosts neu. */
  render(): void {
    const parts = this.parts;
    if (!parts) return;
    const model = this.host.model();
    parts.empty.toggleClass(HIDDEN, !model.empty);
    parts.body.toggleClass(HIDDEN, model.empty);
    parts.note.setText(model.noteName === null ? t("view.noNote") : t("view.note", model.noteName));
    parts.panel.update(model.playback);
    parts.voiceHint.setText(model.voiceHint ?? "");
    parts.voiceHint.toggleClass(HIDDEN, model.voiceHint === null);
    this.renderExport(parts, model);
    this.renderTranscribe(parts, model);
    this.renderDictation(parts, model);
  }

  private renderExport(parts: Parts, model: WorkbenchModel): void {
    const { availability, run, outcome, startBlocked } = model.export;
    const focused = (parts.cancel.ownerDocument as Document | undefined)?.activeElement ?? null;
    const wasOnCancel = focused === parts.cancel;
    const wasOnStart = parts.startButtons.some((b) => b === focused);
    parts.exportHint.toggleClass(HIDDEN, availability === "ready" || run !== null);
    parts.exportHintText.setText(availability === "desktop-only" ? t("view.export.desktopOnly") : availability === "off" ? t("view.export.off") : t("view.export.notReady"));
    parts.starts.toggleClass(HIDDEN, availability !== "ready" || run !== null);
    for (const button of parts.startButtons) {
      button.disabled = startBlocked !== null;
      if (startBlocked === null) button.removeAttribute("title");
      else button.setAttribute("title", startBlocked);
    }
    parts.run.toggleClass(HIDDEN, run === null);
    if (run !== null) {
      if (run.text !== this.runStatusText) {
        paintStatus(parts.runStatus, "checking", run.text);
        this.runStatusText = run.text;
      }
      parts.runCount.setText(run.total > 0 ? t("view.export.count", run.done, run.total) : "");
      if (run.total > 0) {
        parts.runBar.setAttribute("max", String(run.total));
        parts.runBar.setAttribute("value", String(run.done));
      } else {
        parts.runBar.removeAttribute("value");
      }
      // `aria-disabled` statt `disabled`: ein gesperrter Knopf verlöre den Tastaturfokus, und er käme nach dem Lauf nicht zu den Starts zurück.
      parts.cancel.setAttribute("aria-disabled", run.canAbort ? "false" : "true");
      if (wasOnStart) parts.cancel.focus();
    } else {
      this.runStatusText = "";
    }
    parts.outcome.statusEl.toggleClass(HIDDEN, outcome === null || run !== null);
    if (outcome !== null && outcome.text !== this.outcomeText) {
      paintStatus(parts.outcome, outcome.phase, outcome.text);
      this.outcomeText = outcome.text;
    }
    if (outcome === null) this.outcomeText = "";
    if (run === null && wasOnCancel) parts.startButtons.find((b) => !b.disabled)?.focus();
  }

  private renderTranscribe(parts: Parts, model: WorkbenchModel): void {
    const { availability, files } = model.transcribe;
    const hint = availability === "off" ? t("view.transcribe.off") : files.length === 0 ? t("view.transcribe.none") : null;
    parts.transcribeHint.toggleClass(HIDDEN, hint === null);
    parts.transcribeHintText.setText(hint ?? "");
    parts.transcribeSettings.toggleClass(HIDDEN, availability !== "off");
    parts.list.toggleClass(HIDDEN, files.length === 0);
    const signature = JSON.stringify(files.map((f) => [f.path, f.name]));
    if (signature !== this.listSignature) {
      this.listSignature = signature;
      parts.list.empty();
      this.rows = files.map((file) => {
        const item = parts.list.createEl("li", { cls: "audio-interface-row" });
        item.createSpan({ cls: "audio-interface-file", text: file.name, attr: { title: file.path } });
        const button = item.createEl("button", { cls: "audio-interface-transcribe-btn", attr: { type: "button" } });
        // `aria-disabled` statt `disabled`: der Fokus bleibt auf dem Knopf, solange die Datei bearbeitet wird.
        button.addEventListener("click", () => { if (button.getAttribute("aria-disabled") !== "true") this.host.transcribe(file.path); });
        return { path: file.path, button };
      });
    }
    for (const row of this.rows) {
      const file = files.find((f) => f.path === row.path);
      if (!file) continue;
      row.button.setText(file.busy ? t("view.transcribe.busy") : t("view.transcribe.button"));
      row.button.setAttribute("aria-label", file.busy ? t("view.transcribe.busyLabel", file.name) : t("view.transcribe.label", file.name));
      row.button.setAttribute("aria-disabled", file.busy ? "true" : "false");
    }
  }
}

/** Öffnet die Werkbank und macht sie sichtbar (Kit `openSidebarView`). */
export async function openWorkbench(app: App): Promise<void> {
  await openSidebarView(app.workspace, VIEW_TYPE_AUDIO_INTERFACE);
}
