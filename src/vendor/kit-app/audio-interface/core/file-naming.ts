// vendored from obsidian-kit@0.145.0, src/apps/audio-interface/core/file-naming.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Dateinamen für den Export. Pur.
// Die Vault-Pfad-Rechnung liegt seit 2026-08-27 im Kit (src/vendor/kit/vault-path.ts, obsidian-kit
// 0.27.0) und wird hier nur noch re-exportiert — der Name `joinVaultPath` stammt aus dieser Datei und
// ist mit ihr ins Kit gewandert (Modulkopf dort). Das Schema wertet seit der Einstellungs-Angleichung (Runde 2) code-kit `buildFilename`
// aus; die Namens-Nummerierung ist seit 2026-11-14 `firstFreeName` aus code-kit 0.68.0 (Stil `dash`, Aufrufer Export und Umschrift).
import type { FilenameOptions } from "../../../kit/filename-template";
import { joinVaultPath } from "../../../kit/vault-path";

export { joinVaultPath };

/** Die Optionen des Exports: doppelte Klammern (`{{note}}`, auch `{{ note }}`) gelten weiter neben den einfachen, ungültige Zeichen werden zum Strich. Ein leeres Schema fällt auf `{note}` zurück, wie es `normalizeSettings` beim Speichern tut (sonst zeigte die Vorschau „audio“, der Export aber den Notiznamen); ein leeres Ergebnis heißt „audio“.
 *  Export und Vorschau der Einstellungszeile bekommen dieselben, sonst zeigte die Vorschau etwas anderes, als entsteht. */
export const AUDIO_FILENAME_OPTIONS: FilenameOptions = { doubleBraces: true, onInvalid: "dash", fallbacks: ["{note}"], lastResort: "audio" };
