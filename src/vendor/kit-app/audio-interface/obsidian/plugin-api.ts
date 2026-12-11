// vendored from obsidian-kit@0.149.0, src/apps/audio-interface/obsidian/plugin-api.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Anbieter-API v1 (Welle 13, Baustein 5) — Vertrag aus dem Kit (`vendor/kit/audio-provider.ts`).
// REGISTRY-Muster „Anbieter-API v1": dünner Adapter vor den internen Backends, nie die Fassade
// selbst; Fehler sind Werte, keine Ausnahmen (außer bei den injizierten Backend-Aufrufen selbst,
// die hier gefangen und in Werte übersetzt werden).
//
// Die Achse ist BACKEND, nicht Fähigkeit: `transcribe()` verzweigt nach `settings.transcribeBackend`
// (Nutzerwahl, beide Wege funktionieren auf dem Desktop); `speak()` bevorzugt Piper, wenn eine
// ladbare Stimme bereit ist, sonst den Kurzbefehl-Weg (falls eingerichtet) — der Konsument sieht
// den Unterschied nie (Spec § Leitentscheidung).
import { AUDIO_PROVIDER_API_VERSION, type AudioProviderApi, type AudioProviderError, type AudioProviderErrorCode } from "../../../kit/audio-provider";
import type { TranscribeFailure, TranscribeOutcome } from "../core/dictation-service";
import { ExportError } from "./exporter";
import { ShortcutTtsError } from "./shortcut-tts";
import { TranscribeTimeoutError } from "./transcriber";
import type { ShortcutResult } from "../../../kit-obsidian/shortcuts-bridge";
import { errorMessage } from "../../../kit/error-message";
import { isAbortError, raceAbort } from "../../../kit/race-abort";

export interface AudioProviderApiDeps {
  /** Das Opt-in „Audiodateien in Text umwandeln“. Aus heißt: kein Backend wird angesprochen, auch nicht über die API. */
  transcribeEnabled: () => boolean;
  /** Belegt die Datei für die Dauer der Umschrift; `null` = sie läuft schon (auch aus der Oberfläche). Der Rückgabewert gibt sie frei. */
  claimTranscription: (vaultPath: string) => (() => void) | null;
  transcribeBackend: () => "localhost" | "shortcuts";
  /** Nur für den localhost-Weg: Erreichbarkeit + Bereitschaft, ohne schon Bytes zu lesen. */
  transcribeLocalhostReady: () => Promise<{ ok: true } | { ok: false; message: string }>;
  /** `null` = Datei existiert nicht. */
  readVaultBytes: (vaultPath: string) => Promise<ArrayBuffer | null>;
  transcribeLocalhost: (bytes: ArrayBuffer) => Promise<TranscribeOutcome>;
  transcribeShortcut: (vaultPath: string) => Promise<TranscribeOutcome>;

  piperReady: () => boolean;
  /** @returns Vault-Pfad. Wirft `ExportError`; bei Abbruch (`signal`) `ExportError("aborted")`, bevor etwas im Vault landet. */
  speakPiper: (text: string, targetFolder: string, signal?: AbortSignal) => Promise<string>;
  ttsShortcutEnabled: () => boolean;
  /** @returns Vault-Pfad. Wirft `ShortcutTtsError`. */
  speakShortcut: (text: string, targetFolder: string) => Promise<string>;
}

function err(error: AudioProviderErrorCode, message: string): AudioProviderError {
  return { error, message };
}

function mapTranscribeFailure(kind: TranscribeFailure): AudioProviderErrorCode {
  switch (kind) {
    case "ungueltige_anfrage":
    case "zu_gross":
      return "unsupported";
    case "nicht_bereit":
      return "backend-unavailable";
    case "dienst_fehler":
      return "failed";
  }
}

// Dieselbe Vokabel wie shortcuts-transcriber.ts: die Brücke unterscheidet
// error/cancel/timeout/busy/file-missing, der Anbieter-Vertrag kennt nur die fünf Kit-Codes.
function mapShortcutReason(reason: Extract<ShortcutResult, { ok: false }>["reason"] | "file-missing"): AudioProviderErrorCode {
  switch (reason) {
    case "timeout":
      return "timeout";
    case "busy":
      return "busy";
    case "error":
    case "cancel":
    case "file-missing":
      return "failed";
  }
}

const ABORTED = "abgebrochen";

/** Abbruch nach Kit-Vertrag (seit 0.93.0): ein schon abgebrochenes Signal liefert `aborted`, ohne das Backend zu rufen;
 *  ein Abbruch währenddessen ebenso — das späte Ergebnis eines Backends, das sich nicht anhalten lässt, wird verworfen. */
async function withAbort<T>(signal: AbortSignal | undefined, work: () => Promise<T | AudioProviderError>): Promise<T | AudioProviderError> {
  // code-kit `raceAbort`: Abbruch als `AbortError`, hier in den Fehlerwert der Anbieter-API übersetzt; beim Gleichstand gewinnt der Abbruch (Kit-Regel).
  try {
    return await raceAbort(work, signal);
  } catch (e) {
    if (signal?.aborted === true && isAbortError(e)) return err("aborted", ABORTED);
    throw e;
  }
}

function mapExportError(e: unknown): AudioProviderError {
  if (e instanceof ExportError) {
    if (e.code === "aborted") return err("aborted", ABORTED);
    if (e.code === "empty") return err("unsupported", "Nichts zu sprechen — der Text ist leer.");
    return err("failed", e.message);
  }
  return err("failed", errorMessage(e));
}

function mapShortcutTtsError(e: unknown): AudioProviderError {
  if (e instanceof ShortcutTtsError) {
    if (e.code === "empty") return err("unsupported", "Nichts zu sprechen — der Text ist leer.");
    return err(mapShortcutReason(e.code), e.message);
  }
  return err("failed", errorMessage(e));
}

async function transcribeWith(deps: AudioProviderApiDeps, vaultPath: string): Promise<string | AudioProviderError> {
  if (deps.transcribeBackend() === "shortcuts") {
    const outcome = await deps.transcribeShortcut(vaultPath);
    return outcome.ok ? outcome.text : err(mapTranscribeFailure(outcome.kind), outcome.detail);
  }
  const ready = await deps.transcribeLocalhostReady();
  if (!ready.ok) return err("backend-unavailable", ready.message);
  const bytes = await deps.readVaultBytes(vaultPath);
  if (bytes === null) return err("not-found", `Datei nicht gefunden: ${vaultPath}`);
  const outcome = await deps.transcribeLocalhost(bytes);
  return outcome.ok ? outcome.text : err(mapTranscribeFailure(outcome.kind), outcome.detail);
}

export function createAudioProviderApi(deps: AudioProviderApiDeps): AudioProviderApi {
  return {
    version: AUDIO_PROVIDER_API_VERSION,

    async transcribe(vaultPath, opts) {
      return withAbort(opts?.signal, async () => {
        if (!deps.transcribeEnabled()) return err("backend-unavailable", "Die Umschrift ist in den Einstellungen von Audio Interface ausgeschaltet.");
        const release = deps.claimTranscription(vaultPath);
        if (release === null) return err("busy", "Diese Datei wird gerade schon umgeschrieben.");
        // Der Vertrag sagt „wirft nie“: Dekodieren, Lesen, Anfrage und Brücke dürfen werfen und werden hier zum Fehlerwert.
        // Freigegeben wird erst, wenn das Backend fertig ist, auch wenn der Aufrufer vorher abgebrochen hat.
        try {
          return await transcribeWith(deps, vaultPath);
        } catch (e) {
          return err(e instanceof TranscribeTimeoutError ? "timeout" : "failed", errorMessage(e));
        } finally {
          release();
        }
      });
    },

    async speak(text, opts) {
      if (opts.signal?.aborted) return err("aborted", ABORTED);
      if (deps.piperReady()) {
        // Piper bekommt das echte Signal: `runExport` bricht vor dem Schreiben ab, im Vault landet dann nichts.
        try {
          return await deps.speakPiper(text, opts.targetFolder, opts.signal);
        } catch (e) {
          return mapExportError(e);
        }
      }
      if (deps.ttsShortcutEnabled()) {
        return withAbort(opts.signal, async () => {
          try {
            return await deps.speakShortcut(text, opts.targetFolder);
          } catch (e) {
            return mapShortcutTtsError(e);
          }
        });
      }
      return err("backend-unavailable", "Weder eine ladbare Stimme noch der Kurzbefehl-Weg für TTS sind eingerichtet.");
    },
  };
}
