// vendored from obsidian-kit@0.172.0, src/apps/audio-interface/obsidian/live-dictation.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Eine Diktat-Sitzung: Verbindung zum lokalen Dienst (`WS /listen`), Mikrofon (code-kit `startRecorder`, PCM-Abgriff), Segmente heraus.
 *  Das Mikrofon öffnet erst nach dem „ready“ des Diensts und wird auf jedem Ausgang wieder freigegeben. Aufgenommen wird nichts auf die Platte. */
import { resample, toInt16 } from "../../../kit/pcm";
import { startRecorder, type RecorderDeps, type RecorderHandle } from "../../../kit/recorder";
import { parseListenEvent } from "../core/dictation-live";

/** Zielformat des Diensts. */
const RATE = 16000;
/** Der erste Aufbau lädt drüben den Sprachaktivitätsdetektor (gemessen rund 11 s). */
export const READY_TIMEOUT_MS = 40_000;
/** Nach „stop“ rechnet der Dienst das letzte Segment. */
export const DONE_TIMEOUT_MS = 60_000;
/** Nach dem Stopp läuft das Mikrofon noch so lange weiter, damit die letzten Silben (gepufferte PCM-Blöcke) ankommen. */
export const TAIL_MS = 300;
/** So lange nach dem Nachlauf ist der Abschluss Sache des Diensts; danach darf der Nutzer das Warten beenden. Nicht sofort: ein Doppelklick auf „Beenden“ kostete sonst den letzten Satz. */
export const PATIENCE_MS = 2000;

export type DictationStatus = "idle" | "connecting" | "listening" | "finishing";

export type DictationFailure =
  | { kind: "connect" }
  | { kind: "lost" }
  | { kind: "timeout" }
  | { kind: "service"; detail: string }
  | { kind: "mic"; reason: "permission-denied" | "no-device" | "unsupported" | "failed" };

export interface DictationSocket {
  send(data: ArrayBuffer | string): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
}

export interface LiveDictationDeps {
  /** Basis-URL aus den Einstellungen; nur localhost (Schema-geprüft). */
  baseUrl: () => string;
  createSocket: (url: string) => DictationSocket;
  recorder: RecorderDeps;
  setTimeout: (fn: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
  onState: () => void;
  onSegment: (text: string) => void;
  onFailure: (failure: DictationFailure) => void;
}

export class LiveDictation {
  status: DictationStatus = "idle";
  /** Der Dienst hört gerade Sprache. */
  speaking = false;
  /** Der Abschluss dauert schon {@link PATIENCE_MS}: {@link endNow} wirkt. */
  canEndNow = false;
  private patience = 0;
  private socket: DictationSocket | null = null;
  private recorder: RecorderHandle | null = null;
  private timer = 0;
  /** Zählt Sitzungen: was aus einer beendeten Sitzung noch eintrifft, wird verworfen. */
  private session = 0;
  /** Stopp gedrückt, das Mikrofon läuft noch {@link TAIL_MS} nach. */
  private tail = false;
  /** Mikrofon-Meldung, die erst nach dem Abschluss der Sitzung fällig ist (Spur beendet). */
  private pending: DictationFailure | null = null;

  constructor(private readonly deps: LiveDictationDeps) {}

  start(): void {
    if (this.status !== "idle") return;
    const session = ++this.session;
    let socket: DictationSocket;
    try {
      socket = this.deps.createSocket(`${this.deps.baseUrl().replace(/\/+$/, "").replace(/^http/i, "ws")}/listen`);
    } catch {
      this.deps.onFailure({ kind: "connect" });
      return;
    }
    this.socket = socket;
    let ready = false;
    socket.onmessage = (message) => {
      if (session !== this.session) return;
      const event = parseListenEvent(message.data);
      if (event === null) return;
      if (event.type === "ready") {
        if (ready || this.status !== "connecting") return;
        ready = true;
        this.disarm();
        void this.openMicrophone(session);
      } else if (event.type === "speech") {
        this.speaking = event.active && this.status === "listening";
        this.deps.onState();
      } else if (event.type === "segment") {
        this.deps.onSegment(event.text);
        // Der Dienst rechnet noch: die Frist zählt ab dem letzten Segment, nicht ab dem Stopp.
        if (this.status === "finishing" && !this.tail) this.arm(DONE_TIMEOUT_MS);
      } else if (event.type === "done") {
        // Ohne unseren Stopp ist „done“ ein Abbruch: Der laufende Satz kommt nicht mehr, oder das Diktat hat gar nicht begonnen. Im Nachlauf ist „stop“ noch nicht verschickt; eine wartende Mikrofon-Meldung nennt dann die Ursache.
        const answered = this.status === "finishing" && !this.tail;
        this.end(answered ? null : (this.pending ?? { kind: ready ? "lost" : "connect" }));
      } else {
        this.end({ kind: "service", detail: event.detail !== "" ? event.detail : event.code });
      }
    };
    socket.onclose = () => {
      if (session === this.session) this.end({ kind: ready ? "lost" : "connect" });
    };
    this.arm(READY_TIMEOUT_MS);
    this.set("connecting");
  }

  /** Mikrofon zu, offenes Segment abwarten. Während des Verbindens bricht es ab. */
  stop(): void {
    if (this.status === "connecting") {
      this.cancel();
      return;
    }
    if (this.status !== "listening") return;
    this.speaking = false;
    this.tail = true;
    this.arm(TAIL_MS, () => { this.finish(); });
    this.set("finishing");
  }

  private finish(): void {
    this.tail = false;
    this.releaseMicrophone();
    this.arm(DONE_TIMEOUT_MS);
    this.patience = this.deps.setTimeout(() => {
      this.patience = 0;
      this.canEndNow = true;
      this.deps.onState();
    }, PATIENCE_MS);
    this.send(JSON.stringify({ type: "stop" }));
  }

  /** Der Nutzer wartet nicht länger auf den hängenden Dienst: Schluss, das letzte Segment entfällt. Eine wartende Mikrofon-Meldung kommt noch. */
  endNow(): void {
    if (this.status === "finishing" && this.canEndNow) this.end(null);
  }

  /** Sofort Schluss, ohne auf offene Segmente zu warten (Abschalten, Entladen). */
  cancel(): void {
    this.pending = null;
    if (this.status !== "idle") this.end(null);
  }

  private async openMicrophone(session: number): Promise<void> {
    const result = await startRecorder(
      {
        timesliceMs: 1000,
        frameMs: 100,
        processing: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        onPcm: (block, sampleRate) => {
          if (session !== this.session || (this.status !== "listening" && !this.tail)) return;
          const pcm = toInt16(resample({ samples: block, sampleRate }, RATE).samples);
          this.send(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer);
        },
        onPcmUnavailable: () => {
          if (session === this.session) this.end({ kind: "mic", reason: "unsupported" });
        },
        onChunk: () => Promise.resolve(),
        onFrame: () => {},
        onEnded: (reason) => {
          if (session !== this.session || reason === "stopped") return;
          const failure: DictationFailure = { kind: "mic", reason: "failed" };
          // Beim Zuhören: was schon gesprochen wurde, soll noch ankommen; die Meldung folgt nach „done“.
          if (this.status === "listening" || this.status === "finishing") {
            this.pending = failure;
            this.stop();
          } else this.end(failure);
        },
      },
      this.deps.recorder,
    );
    if ("kind" in result) {
      if (session === this.session) this.end({ kind: "mic", reason: result.kind });
      return;
    }
    // Inzwischen gestoppt oder abgebrochen: das eben geöffnete Mikrofon sofort wieder zu.
    if (session !== this.session || this.status !== "connecting") {
      void result.stop();
      return;
    }
    this.recorder = result;
    this.set("listening");
  }

  private send(data: ArrayBuffer | string): void {
    try {
      this.socket?.send(data);
    } catch {
      this.end({ kind: "lost" });
    }
  }

  private end(failure: DictationFailure | null): void {
    this.session++;
    this.disarm();
    if (this.patience !== 0) this.deps.clearTimeout(this.patience);
    this.patience = 0;
    this.canEndNow = false;
    this.tail = false;
    failure ??= this.pending;
    this.pending = null;
    this.releaseMicrophone();
    const socket = this.socket;
    this.socket = null;
    if (socket !== null) {
      socket.onmessage = null;
      socket.onclose = null;
      try { socket.close(); } catch { /* schon zu */ }
    }
    this.speaking = false;
    this.set("idle");
    if (failure !== null) this.deps.onFailure(failure);
  }

  private releaseMicrophone(): void {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder !== null) void recorder.stop();
  }

  private arm(ms: number, then: () => void = () => { this.end({ kind: "timeout" }); }): void {
    this.disarm();
    this.timer = this.deps.setTimeout(then, ms);
  }

  private disarm(): void {
    if (this.timer !== 0) this.deps.clearTimeout(this.timer);
    this.timer = 0;
  }

  private set(status: DictationStatus): void {
    this.status = status;
    this.deps.onState();
  }
}
