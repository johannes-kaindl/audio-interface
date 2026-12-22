// vendored from obsidian-kit@0.160.0, src/apps/audio-interface/obsidian/transcriber.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import type { RequestUrlParam, RequestUrlResponse } from "obsidian";
import { requestWithTimeout } from "../../../kit-obsidian/request";
import { encodeWav, mixToMono, resample } from "../../../kit/pcm";
import { runExclusive } from "../../../kit/run-exclusive";
import type { TimeoutTimers } from "../../../kit/timeout";
import { serviceStatus, transcribeOutcome, type ServiceStatus, type TranscribeOutcome } from "../core/dictation-service";

/** Der Dienst arbeitet intern mit 16 kHz Mono — wir liefern es gleich so. */
export const SERVICE_SAMPLE_RATE = 16000;

/** Frist für `GET /health`. Die Antwort braucht keine Rechenzeit; wer nach 15 s schweigt, hängt (gemessen 2026-09-01: über 5 min, solange ein macOS-Dialog wartet). */
export const HEALTH_TIMEOUT_MS = 15_000;

/**
 * Frist für `POST /transcribe`: Sockel plus Zuschlag je Sekunde Audio. Eine feste Grenze wäre falsch, weil eine lange Datei legitim lange braucht:
 * der Zuschlag erlaubt eine Erkennung mit halber Echtzeit, der Sockel fängt den Anlauf ab. Auf eine davor laufende Datei muss die Frist nicht warten:
 * der Dienst arbeitet je Engine nacheinander, deshalb schickt {@link Transcriber.transcribeFile} erst, wenn die vorige Anfrage beantwortet oder abgelaufen ist.
 * Der Dienst nimmt höchstens 600 s Audio an, die längste Frist ist damit 22 Minuten.
 */
export const TRANSCRIBE_TIMEOUT_BASE_MS = 120_000;
export const TRANSCRIBE_TIMEOUT_PER_AUDIO_SECOND_MS = 2_000;

/** Der Dienst hat innerhalb der Frist nicht geantwortet. */
export class TranscribeTimeoutError extends Error {
  /** Die Frist in ganzen Minuten, aufgerundet — für die Meldung. */
  readonly minutes: number;
  constructor(readonly timeoutMs: number) {
    super(`Der Umschrift-Dienst hat nicht binnen ${Math.ceil(timeoutMs / 60_000)} Minuten geantwortet.`);
    this.name = "TranscribeTimeoutError";
    this.minutes = Math.ceil(timeoutMs / 60_000);
  }
}

export interface HttpRequest {
  url: string;
  method: "GET" | "POST";
  body?: ArrayBuffer;
  contentType?: string;
  /** Höchstens so lange auf die Antwort warten. Pflicht: ohne Frist hält ein hängender Dienst die Datei für immer gesperrt. */
  timeoutMs: number;
}

export interface HttpResponse {
  status: number;
  json: unknown;
}

export interface DecodedAudio {
  channels: Float32Array[];
  sampleRate: number;
}

export interface TranscriberDeps {
  /** Basis-URL aus den Einstellungen; nur localhost (Schema-geprüft). */
  baseUrl: () => string;
  /** HTTP. In Produktion Obsidians `requestUrl` — injiziert, damit Tests ohne Netz laufen. */
  request: (req: HttpRequest) => Promise<HttpResponse>;
  /**
   * Dekodiert beliebiges Audio zu Kanälen. In Produktion `AudioContext.decodeAudioData`.
   *
   * Der Grund, warum es das überhaupt gibt: der Dienst liest über `soundfile`
   * (libsndfile) und kennt damit **kein webm und kein m4a** — gemessen am
   * 2026-09-03, beide Male HTTP 400. Genau die erzeugt aber Obsidians
   * Audio-Recorder. Der Renderer kann sie nativ, also dekodieren wir hier und
   * schicken WAV. Nebeneffekt: der Dienst bekommt immer sein Zielformat und muss
   * nicht selbst resampeln.
   */
  decode: (bytes: ArrayBuffer) => Promise<DecodedAudio>;
}

/**
 * HTTP für den Dienst über das Kit `requestWithTimeout`. Ein Status außerhalb 2xx ist eine Antwort (dort steht das `detail`),
 * eine abgelaufene Frist wirft `TranscribeTimeoutError`, ein Netzfehler wirft seine Meldung.
 */
export function serviceRequest(options: { request?: (p: RequestUrlParam) => Promise<RequestUrlResponse>; timers?: TimeoutTimers } = {}): TranscriberDeps["request"] {
  return async (req) => {
    const res = await requestWithTimeout(
      { url: req.url, method: req.method, body: req.body, contentType: req.contentType },
      { timeoutMs: req.timeoutMs, ...options },
    );
    if (!res.ok && res.kind === "timeout") throw new TranscribeTimeoutError(req.timeoutMs);
    if (!res.ok && res.kind === "network") throw new Error(res.message);
    let json: unknown = null;
    try {
      json = JSON.parse(res.text) as unknown;
    } catch {
      json = null; // fremde Software auf dem Port antwortet kein JSON
    }
    return { status: res.status, json };
  };
}

export class Transcriber {
  constructor(private readonly deps: TranscriberDeps) {}

  /**
   * Fragt `GET /health`. Antwortet niemand, ist das `nicht_erreichbar` — der
   * dritte Zustand entsteht hier, nicht im Dienst.
   */
  async health(): Promise<ServiceStatus> {
    try {
      const res = await this.deps.request({ url: `${this.base()}/health`, method: "GET", timeoutMs: HEALTH_TIMEOUT_MS });
      if (res.status !== 200) return serviceStatus({ reachable: false });
      return serviceStatus({ reachable: true, body: res.json });
    } catch {
      return serviceStatus({ reachable: false });
    }
  }

  /** Dekodiert, mischt zu Mono, taktet auf 16 kHz und schickt das Ergebnis als WAV. */
  async transcribeFile(bytes: ArrayBuffer): Promise<TranscribeOutcome> {
    const decoded = await this.deps.decode(bytes);
    const mono = { samples: mixToMono(decoded.channels), sampleRate: decoded.sampleRate };
    const wav = encodeWav(resample(mono, SERVICE_SAMPLE_RATE));
    const audioSeconds = mono.samples.length / mono.sampleRate;
    const url = `${this.base()}/transcribe`;
    // Der Dienst transkribiert je Engine mit genau einem Thread (audio-ui `service/modell.py`); parallel geschickte Dateien warteten dort,
    // während ihre Frist schon lief. Die Frist beginnt deshalb erst, wenn die Anfrage an der Reihe ist.
    const res = await runExclusive(`audio-interface:${url}`, () =>
      this.deps.request({
        url,
        method: "POST",
        body: wav.buffer.slice(wav.byteOffset, wav.byteOffset + wav.byteLength) as ArrayBuffer,
        contentType: "audio/wav",
        timeoutMs: TRANSCRIBE_TIMEOUT_BASE_MS + Math.ceil(audioSeconds) * TRANSCRIBE_TIMEOUT_PER_AUDIO_SECOND_MS,
      }),
    );
    return transcribeOutcome({ status: res.status, body: res.json });
  }

  /** Ohne Schrägstrich am Ende, damit `${base}/health` nicht `//health` wird. */
  private base(): string {
    return this.deps.baseUrl().replace(/\/+$/, "");
  }
}
