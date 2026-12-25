// styles.css ist die wortgleiche Kopie der Kit-Konstanten (das Kit injiziert kein CSS). Nach jedem Neu-Vendoring: `npm run styles`; tests/kit_css.test.ts wird rot, wenn eine Konstante der vendorten Bausteine fehlt.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const kit = JSON.parse(readFileSync("src/vendor/kit-app/audio-interface/VENDOR.json", "utf8"));
const teile = [
  ["MODAL_TITLE_CSS", "kit-obsidian/confirm"],
  ["AUDIO_INTERFACE_CSS", "kit-app/audio-interface/styles"],
  ["STATUS_INDICATOR_CSS", "kit-obsidian/status-indicator"],
  ["PLAYBACK_PANEL_CSS", "kit-obsidian/playback-panel"],
  ["MODEL_ROW_CSS", "kit-obsidian/model-row"],
  ["SHOW_TEXT_CSS", "kit-obsidian/show-text"],
  ["SETTING_BODY_HOST_CSS", "kit-obsidian/setting-body-host"],
  ["SETTINGS_OVERVIEW_CSS", "kit-obsidian/settings-overview"],
  ["SETTING_STATUS_CSS", "kit-obsidian/setting-status"],
];
const out = await build({
  stdin: { contents: teile.map(([n, p]) => `export { ${n} } from "./src/vendor/${p}";`).join("\n"), resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", logLevel: "error",
  // Die Kit-Module importieren `obsidian`; für das Lesen einer Konstante reicht ein Stumpf.
  plugins: [{ name: "obsidian-stub", setup(b) {
    b.onResolve({ filter: /^obsidian$/ }, () => ({ path: "obsidian", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = new Proxy({}, { get: (_t, k) => k === '__esModule' ? false : class {} });", loader: "js" }));
  } }],
});
const werte = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
const head = `/* Audio Interface — styles. Wortgleiche Kopie der Kit-Konstanten ${teile.map(([n]) => n).join(", ")} (obsidian-kit ${kit.version}); nicht hier ändern, sondern im Kit, dann \`npm run styles\`. */\n`;
const css = head + teile.map(([n]) => werte[n].trim()).join("\n\n") + "\n";
writeFileSync("styles.css", css);
console.log(`styles.css: ${css.length} Zeichen aus obsidian-kit ${kit.version}`);
