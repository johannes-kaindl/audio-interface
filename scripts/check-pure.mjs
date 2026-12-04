// uebernommen (Muster) aus 3d-codeblocks/scripts/check-pure.mjs, 2026-08-15 — angepasst:
// `src/core/` muss frei von obsidian-Importen UND DOM-/Browser-Globals bleiben. Das ist die
// Zusicherung, dass Textaufbereitung, Audio-Mathematik, Zustand und Registry ohne Obsidian und
// ohne Renderer node-testbar sind (Spec §2). Bewusst ein Script statt grep-Einzeiler.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Seit dem Umzug ins Kit (Welle 42) liegt die reine Schicht in der vendorten App; `src/core` trägt nur noch das generierte Manifest.
const ROOTS = ["src/core", "src/vendor/kit-app/audio-interface/core"];
const FORBIDDEN_IMPORT = /(?:from|import)\s*\(?\s*["'](obsidian|electron|onnxruntime-web|ephone)(\/[^"']*)?["']/;
const FORBIDDEN_GLOBAL = /\b(document|window|navigator|caches|Worker|AudioContext|speechSynthesis|localStorage|activeWindow|activeDocument)\b/;

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const offenders = [];
for (const file of ROOTS.flatMap(walk).filter((f) => f.endsWith(".ts"))) {
  const src = readFileSync(file, "utf8");
  // Kommentare ausblenden — die Regel gilt fuer Code, nicht fuer Text ueber den Code.
  const code = src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  if (FORBIDDEN_IMPORT.test(code)) offenders.push(`${file}: verbotener Import`);
  if (FORBIDDEN_GLOBAL.test(code)) offenders.push(`${file}: DOM-/Browser-Global`);
}

if (offenders.length > 0) {
  console.error(`${ROOTS.join(" und ")} darf weder obsidian importieren noch DOM-Globals anfassen:`);
  for (const o of offenders) console.error(`  ${o}`);
  process.exit(1);
}
console.log(`check:pure: ${ROOTS.join(" und ")} frei von obsidian/DOM`);
