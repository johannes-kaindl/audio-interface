// vendored from code-kit@0.145.0, src/ts/web/pcm-player.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Origin: obsidian-plugins audio-interface `obsidian/pcm-player.ts` (speech playback, one sentence after another), Welle 48 (F30).
// Plays mono PCM over Web Audio. Pause suspends the context, abort stops the running source. The context factory is injected for
// tests and popout windows; the default is one lazily made `AudioContext` per player.
import { abortError } from "./race-abort";
import type { PcmBuffer } from "./pcm";

/** What the player needs of an `AudioContext`. */
export type PlaybackContextLike = Pick<AudioContext, "destination" | "createBuffer" | "createBufferSource" | "resume" | "suspend" | "close">;

export interface PcmPlayer {
  /** Resolves when the audio has played to its end; rejects with an `AbortError` on abort, or with the context's own error. */
  play(pcm: PcmBuffer, signal: AbortSignal): Promise<void>;
  pause(): void;
  resume(): void;
}

export class AudioContextPlayer implements PcmPlayer {
  private ctx: PlaybackContextLike | null = null;

  constructor(private readonly createContext: () => PlaybackContextLike = () => new AudioContext()) {}

  play(pcm: PcmBuffer, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.reject(abortError());
    return new Promise((resolve, reject) => {
      const ctx = (this.ctx ??= this.createContext());
      const buffer = ctx.createBuffer(1, pcm.samples.length, pcm.sampleRate);
      buffer.copyToChannel(pcm.samples as Float32Array<ArrayBuffer>, 0);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      const settle = (): void => {
        source.onended = null;
        signal.removeEventListener("abort", onAbort);
      };
      const fail = (e: unknown): void => {
        settle();
        reject(e instanceof Error ? e : new Error(String(e)));
      };
      const onAbort = (): void => {
        try {
          source.stop();
        } catch {
          /* not started yet, or already over */
        }
        fail(abortError());
      };
      signal.addEventListener("abort", onAbort, { once: true });
      source.onended = () => {
        settle();
        resolve();
      };
      ctx.resume().then(() => {
        // An abort while the context was resuming must not be followed by a start.
        if (!signal.aborted) source.start();
      }).catch(fail);
    });
  }

  pause(): void {
    void this.ctx?.suspend();
  }

  resume(): void {
    void this.ctx?.resume();
  }

  /** Releases the context; a later `play` makes a new one. */
  async close(): Promise<void> {
    const ctx = this.ctx;
    this.ctx = null;
    await ctx?.close();
  }
}
