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
 *
 * Die Zeile bleibt im Plugin: `tools/release/lib/asset-manifest.mjs` (`leseAssetPlan`) liest sie aus genau dieser Datei und
 * prüft damit nach dem Release, ob die Assets abrufbar sind. Fehlt die Datei, prüft das Release-Werkzeug still nichts.
 */
export const RELEASE_BASE_URL = "https://git.jkaindl.de/jkaindl/audio-interface/releases/download";
