// vendored from obsidian-kit@0.126.0, src/apps/audio-interface/core/engine-manifest.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Beschreibung der Engines und ihrer Assets. Pur. Die Prüfsummen kommen aus der Datei, die der Build des
// Plugins erzeugt (`src/core/engine-manifest.generated.ts` dort, Größe + SHA-256 je Release-Asset) und die
// `mountAudioInterface` hier einsetzt (`setEngineAssets`), damit main.js jede Asset-Datei vor dem
// Instanziieren gegen SHA-256 prüfen kann (Spec §5). Das Kit kennt diese Summen nicht: sie entstehen erst
// beim Bauen des Workers im Plugin.
//
// Seit 0.3.0 mehrstimmig: die generierte Datei liefert die GETEILTE Laufzeit (Worker + ORT-WASM) und
// je Stimme Modell + Config; die redaktionelle Seite (Label, Werks-Tempo, Lizenz-Kurzform) steht hier.
// Getrennt, weil das eine gemessen ist und das andere entschieden.
import { joinAssetUrl } from "../../../kit/asset-store";
import { missingBytes as missingAssetBytes, sumBytes } from "../../../kit/asset-bytes";

export type AssetKey = "worker" | "wasm" | "model" | "modelConfig";
export type EngineKind = "builtin" | "loadable" | "service";
export type EngineLang = "de" | "en";

export interface AssetFile {
  key: AssetKey;
  fileName: string;
  bytes: number;
  /** Hex, 64 Zeichen. Leer nur im ungebauten Erst-Stand. */
  sha256: string;
  license: string;
}

/** Was `build-assets.mjs` je Stimme misst: Abtastrate aus der Piper-Config, Modell + Config. */
export interface VoiceAssets {
  sampleRate: number;
  assets: AssetFile[];
}

/** Was der Build des Plugins liefert: die geteilte Laufzeit und je Stimme (Schlüssel = Piper-Stimmenname) Modell + Config. */
export interface EngineAssets {
  shared: AssetFile[];
  voices: Record<string, VoiceAssets>;
}

export interface EngineDescriptor {
  id: string;
  kind: EngineKind;
  /** Anzeigename, sprachneutral (Eigenname). */
  label: string;
  lang: EngineLang;
  /** null = Systemstimmen (kein PCM). */
  sampleRate: number | null;
  /** Werks-Tempo als Piper-`length_scale`-Faktor (1 = Modell-Default, < 1 = schneller). Für Thorsten
   *  nach Hörprobe 2026-08-16 auf 0,85 gesetzt: bei 1,0 klingt die Stimme „verschlafen". */
  tempo?: number;
  assets: AssetFile[];
  licenseSummary: string;
}

export const BUILTIN_ENGINE_ID = "system-voices";
export const PIPER_DE_ENGINE_ID = "piper-de-thorsten-medium";
export const PIPER_EN_ENGINE_ID = "piper-en-ljspeech-medium";
/**
 * Woher Laufzeit und Stimm-Modelle nach dem Klick geladen werden.
 *
 * ⚠️ **Forgejo, nicht GitHub — und das ist kein Geschmack.** Bis 2026-09-03 zeigte
 * diese Zeile auf `github.com/johannes-kaindl/…`; nachdem das Konto geflaggt wurde,
 * antwortete es anonym mit 404, während dieselben Dateien mit Token noch da waren.
 * Für jeden Nutzer hiess das: kein Download, also keine ladbare Stimme und kein
 * WAV-Export — lautlos, weil ein bereits gefüllter Cache weiterlief.
 *
 * Forgejo ist ohnehin `origin`. Gemessen (2026-09-03): Release-API anonym 200,
 * Range-Requests 206, Attachment-Limit 2048 MB, und `.onnx` wird als Release-Asset
 * angenommen (die `allowed_types` der Instanz gelten für Releases nicht).
 * Der Cache-Schlüssel ist basisunabhängig, ein Umzug wirft also nichts weg.
 */
export const RELEASE_BASE_URL = "https://git.jkaindl.de/jkaindl/audio-interface/releases/download";

interface PiperVoiceMeta {
  id: string;
  /** Schlüssel in der generierten Datei = Piper-Stimmenname. */
  voice: string;
  label: string;
  lang: EngineLang;
  tempo?: number;
  licenseSummary: string;
}

const PIPER_VOICE_META: PiperVoiceMeta[] = [
  {
    id: PIPER_DE_ENGINE_ID,
    voice: "de_DE-thorsten-medium",
    label: "Piper · Thorsten (de_DE, medium)",
    lang: "de",
    tempo: 0.85,
    licenseSummary: "Voice CC0 · onnxruntime-web MIT · eSpeak-NG/ephone GPL-3.0",
  },
  {
    id: PIPER_EN_ENGINE_ID,
    voice: "en_US-ljspeech-medium",
    label: "Piper · LJSpeech (en_US, medium)",
    lang: "en",
    licenseSummary: "Voice public domain · onnxruntime-web MIT · eSpeak-NG/ephone GPL-3.0",
  },
];

/** Reihenfolge der Assets bleibt worker · wasm · model · modelConfig — die geteilten zuerst. */
function piperEngine(meta: PiperVoiceMeta, assets: EngineAssets): EngineDescriptor | null {
  const gen = assets.voices[meta.voice];
  // Fehlt die Stimme im generierten Manifest, ist `npm run assets` nicht gelaufen. Dann fällt sie weg,
  // statt mit halben Angaben in die Auswahl zu kommen; `check:manifest` fängt den Fall im Gate.
  if (!gen) return null;
  return {
    id: meta.id,
    kind: "loadable",
    label: meta.label,
    lang: meta.lang,
    sampleRate: gen.sampleRate,
    tempo: meta.tempo,
    assets: [...assets.shared, ...gen.assets],
    licenseSummary: meta.licenseSummary,
  };
}

export const ENGINES: EngineDescriptor[] = [
  { id: BUILTIN_ENGINE_ID, kind: "builtin", label: "System voices", lang: "de", sampleRate: null, assets: [], licenseSummary: "" },
];

/** Setzt die ladbaren Stimmen aus dem Manifest des Plugins ein (ersetzt eine frühere Besetzung). Aufrufort: `mountAudioInterface`, vor dem ersten Lesen der Engines. */
export function setEngineAssets(assets: EngineAssets): void {
  const loadable = PIPER_VOICE_META.map((m) => piperEngine(m, assets)).filter((e): e is EngineDescriptor => e !== null);
  ENGINES.splice(1, ENGINES.length - 1, ...loadable);
}

export function engineById(id: string): EngineDescriptor | undefined {
  return ENGINES.find((e) => e.id === id);
}

/** Die ladbaren Stimmen in Anzeige-Reihenfolge (= Reihenfolge der Tabelle oben). */
export function loadableEngines(): EngineDescriptor[] {
  return ENGINES.filter((e) => e.kind === "loadable");
}

export function isLoadableEngineId(id: string): boolean {
  return loadableEngines().some((e) => e.id === id);
}

/** Erstauswahl nach Oberflächensprache: passende Stimme, sonst die erste. Ein Store-Nutzer mit
 *  englischer Oberfläche soll nicht erst eine deutsche Stimme laden, um zu merken, dass es die
 *  falsche ist. Gilt nur für den Erststart — danach zählt die gespeicherte Wahl. */
export function defaultExportEngineId(uiLang: string | null | undefined): string {
  const loadable = loadableEngines();
  const prefix = (uiLang ?? "").toLowerCase().slice(0, 2);
  const pick = loadable.find((e) => e.lang === prefix) ?? loadable[0];
  if (!pick) throw new Error("engine manifest broken");
  return pick.id;
}

export function assetUrl(baseUrl: string, version: string, file: AssetFile): string {
  return joinAssetUrl(baseUrl, `${version}/${file.fileName}`);
}

/** Gesamtgröße der Stimme (code-kit `sumBytes`; eine Datei ohne gültige Größe wirft statt NaN). */
export function totalBytes(e: EngineDescriptor): number {
  return sumBytes(e.assets);
}

/** Was von dieser Stimme noch fehlt, wenn `have` (Dateinamen) schon im Cache liegt — die geteilte
 *  Laufzeit zählt nur einmal, die zweite Stimme kostet deshalb nur ihr Modell. */
export function missingBytes(e: EngineDescriptor, have: ReadonlySet<string>): number {
  return missingAssetBytes(e.assets, (a) => have.has(a.fileName));
}
