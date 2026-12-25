/**
 * README-Bilder aufnehmen (Skill readme-shots) — das plugin-spezifische Rezept.
 *
 * Bruecke, Aufnahme-Primitive und Fixture→Vault liegen zentral im Dach
 * (`obsidian-plugins/tools/obsidian-cdp/`, seit 2026-08-16 — vorher vendored unter
 * `scripts/lib/`); die Bruecke teilt sich dieser Treiber mit dem GUI-Smoke.
 *
 * ## Ablauf (Zweitinstanz, eigener Port — die reguläre Instanz auf 9222 bleibt tabu)
 *
 * Dieses Rezept braucht je Lauf eine frische Instanz. Gefahren wird sie als Zweitinstanz mit eigenem Profil und eigenem
 * Port (Dach-AGENTS § Staging-Vaults); ein Quit der regulären Instanz träfe fremde Sessions. Der Treiber hat keinen
 * Standardport.
 *
 * ```bash
 * UD=/tmp/obs-test-audio-interface; PORT=<freier Port>               # lsof -nP -iTCP:$PORT -sTCP:LISTEN muss leer sein
 * npm run build && npm run shots -- --setup                           # Vault aus docs/images/fixture bauen
 * # $UD/obsidian.json: Vault unter $STAGING_VAULTS_DIR + "language":"en"; localStorage "language" = "en";
 * # .asar der regulären Instanz ins Profil; Obsidian mit --user-data-dir=$UD --remote-debugging-port=$PORT starten,
 * # Vertrauensdialog bestätigen, Restricted Mode aufheben
 * python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label audio-interface \
 *   --intent "shots.ts" --exclusive focus --port $PORT --ttl 600
 * npm run shots -- --port $PORT --assets http://127.0.0.1:8790/assets   # alle Bilder (Assets für settings.png vom lokalen Server)
 * npm run shots -- --port $PORT --only hero.png                         # ein Bild nachziehen (mehrere: durch Komma getrennt)
 * npm run shots:check                                                   # Vertrag ↔ Dateien ↔ README
 * ```
 *
 * Aufnahmesprache ist **Englisch** (README.md ist kanonisch): der Treiber setzt Obsidians
 * `language` NICHT selbst — das ist eine App-weite Einstellung, die einen Neustart braucht;
 * `--setup` sagt, was zu tun ist. Er prueft aber vor dem ersten Bild, ob die Oberflaeche
 * englisch ist, und bricht sonst mit Klartext ab.
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";

import { attachTo, bereiteInstanzVor, Cdp, oeffneBereich, oeffnePluginEinstellungen, openExisting, pollUntil, setAppConfig } from "../../../tools/obsidian-cdp/cdp.js";
import { boxOf, capture, setWindowSize, withMetrics, writeShot, type Rect, type ShotOptions } from "../../../tools/obsidian-cdp/shot.js";
import { buildVault, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";

const PLUGIN_ID = "audio-interface";
const REPO_NAME = "audio-interface";
const OUT_DIR = "docs/images";
const CAPTURE_WIDTH = 1200;
const THUMB_WIDTH = 380;
const PADDING = 12;
const FENSTER_BREITE = 1440;
const FENSTER_HOEHE = 900;
const NOTE = "Mailbox greeting.md";
const ASSET_KEY = "audio-interface-asset-base";

interface Shot {
  name: string;
  klasse: "hero" | "feature" | "detail";
  run(cdp: Cdp): Promise<Rect | null>;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Notiz in der Lesefläche, gerendert (Text UND der eingebettete Audio-Player sichtbar). */
async function notizBereit(cdp: Cdp): Promise<boolean> {
  await openExisting(cdp, NOTE, "preview");
  const ok = await pollUntil<boolean>(cdp, `
    const view = [...document.querySelectorAll(".markdown-preview-view")].find((e) => e.getBoundingClientRect().width > 1);
    if (!view) return null;
    const text = view.innerText.trim().length;
    const audio = view.querySelector("audio");
    return text > 100 && audio && audio.getBoundingClientRect().width > 1 ? true : null;
  `, 10_000, 250);
  if (!ok) {
    const diag = await cdp.evaluate<string>(`
      const view = [...document.querySelectorAll(".markdown-preview-view")].find((e) => e.getBoundingClientRect().width > 1);
      return JSON.stringify({ vault: app.vault.getName(), datei: app.workspace.getActiveFile()?.path ?? null,
        leseflaeche: view ? view.innerText.trim().length : -1, audio: !!view?.querySelector("audio"),
        pluginAn: !!app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}] });`);
    console.log(`      · Notiz nicht bereit — ${diag}`);
  }
  return Boolean(ok);
}

/** Rechteck eines Elements ueber eine frei formulierte Suche (fuer Zeilen, die nur ueber ihren Text erreichbar sind). */
async function boxWhere(cdp: Cdp, finder: string, padding = 0): Promise<Rect | null> {
  const raw = await cdp.evaluate<string | null>(`
    const el = (() => { ${finder} })();
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return JSON.stringify({ x: r.x, y: r.y, width: r.width, height: r.height });
  `);
  if (!raw) return null;
  const r = JSON.parse(raw) as Rect;
  return { x: Math.max(0, r.x - padding), y: Math.max(0, r.y - padding), width: r.width + padding * 2, height: r.height + padding * 2 };
}

/** Wie capture(), aber mit doppelter Pixeldichte — fuer kleine Ausschnitte (Statusleiste, eine
 *  Settings-Zeile), die writeShot sonst von ~400 px auf 1200 px hochrechnen muesste. */
async function captureScharf(cdp: Cdp, clip: Rect): Promise<Buffer> {
  return capture(cdp, clip, 2);
}

async function paletteSchliessen(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`document.querySelector(".modal-bg")?.click(); await new Promise((r) => setTimeout(r, 200)); return true;`);
}

const SHOTS: Shot[] = [
  {
    name: "hero.png",
    klasse: "hero",
    async run(cdp) {
      if (!(await notizBereit(cdp))) return null;
      // Von der Ueberschrift bis unter den eingebetteten Player, volle Blattbreite: die beiden
      // Faehigkeiten (vorlesen, vertonen) an einem Gegenstand — ohne die leere Flaeche darunter.
      // Lesbare Zeilenlaenge an: der Text steht dann als Spalte, das Bild wird hoeher als ein Streifen.
      const sizer = await boxOf(cdp, ".workspace-leaf.mod-active .markdown-preview-sizer", 0);
      const h1 = await boxOf(cdp, ".workspace-leaf.mod-active .markdown-preview-view h1", 0);
      const audio = await boxOf(cdp, ".workspace-leaf.mod-active .markdown-preview-view audio", 0);
      if (!sizer || !h1 || !audio) return null;
      const top = h1.y - 36;
      return { x: sizer.x - 40, y: top, width: sizer.width + 80, height: audio.y + audio.height + 40 - top };
    },
  },
  {
    name: "command-palette.png",
    klasse: "feature",
    async run(cdp) {
      if (!(await notizBereit(cdp))) return null;
      await cdp.evaluate(`app.commands.executeCommandById("command-palette:open"); return true;`);
      const ok = await pollUntil<boolean>(cdp, `
        const input = document.querySelector(".prompt-input");
        if (!input) return null;
        if (input.value !== "Audio Interface") { input.value = "Audio Interface"; input.dispatchEvent(new Event("input", { bubbles: true })); return null; }
        const items = [...document.querySelectorAll(".prompt-results .suggestion-item")];
        return items.length >= 7 ? true : null;
      `, 6_000, 200);
      if (!ok) {
        console.log("      · Palette zeigt nicht alle Kommandos (Export-Kommandos erscheinen erst mit bereiter Stimme — settings.png zuerst)");
        await paletteSchliessen(cdp);
        return null;
      }
      return boxOf(cdp, ".prompt", PADDING);
    },
  },
  {
    name: "workbench.png",
    klasse: "detail",
    async run(cdp) {
      if (!(await notizBereit(cdp))) return null;
      // Export (Stimme aus dem settings-Schritt) und Umschrift eingeschaltet, damit alle drei Bereiche ihre Knöpfe zeigen.
      await cdp.evaluate(`
        const q = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
        q.settings.exportEnabled = true; q.settings.transcribeEnabled = true; await q.saveSettings(); q.piper.setEnabled(true); await q.refreshReadiness();
        app.commands.executeCommandById("${PLUGIN_ID}:open-view"); return true;`);
      const ok = await pollUntil<boolean>(cdp, `
        const v = document.querySelector('.workspace-leaf-content[data-type="audio-interface-view"] .view-content');
        return v && v.getBoundingClientRect().width > 1 && /Mailbox greeting\.wav/.test(v.textContent) ? true : null;`, 8_000, 250);
      if (!ok) return null;
      await wait(500);
      const view = await boxOf(cdp, '.workspace-leaf-content[data-type="audio-interface-view"] .view-content', 0);
      const letzte = await boxOf(cdp, '.workspace-leaf-content[data-type="audio-interface-view"] .view-content > * > *:last-child', 0)
        ?? await boxOf(cdp, '.workspace-leaf-content[data-type="audio-interface-view"] .view-content > *:last-child', 0);
      if (!view) return null;
      return { x: view.x, y: view.y, width: view.width, height: letzte ? Math.min(view.height, letzte.y + letzte.height + 16 - view.y) : view.height };
    },
  },
  {
    name: "status-bar.png",
    klasse: "detail",
    async run(cdp) {
      if (!(await notizBereit(cdp))) return null;
      await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-note"); return true;`);
      const ok = await pollUntil<boolean>(cdp, `
        const el = document.querySelector(".audio-interface-status");
        return el && !el.classList.contains("is-hidden") && el.textContent.trim() ? true : null;`, 6_000, 150);
      if (!ok) return null;
      // Nur die Statusleisten-Pille mit schmalem Rand. Obsidians Sync-Symbol gehoert nicht ins Bild
      // (Fixture schaltet das Core-Plugin aus; zur Laufzeit hier ebenfalls). Die Pille sitzt buendig rechts
      // unten im Fenster; der Rand rechts und unten endet an der Fensterkante. Frueher lief der Ausschnitt
      // 300 px nach links und 48 px nach oben und zeigte zu zwei Dritteln Weissraum (readme_lint
      // `image-whitespace`, 64 % identische Zeilen, 2026-10-25).
      await cdp.evaluate(`const sync = app.internalPlugins?.plugins?.sync; if (sync?.enabled) { await sync.disable(true); await new Promise((r) => setTimeout(r, 300)); } return true;`).catch(() => undefined);
      const bar = await boxOf(cdp, ".status-bar", 0);
      if (!bar) return null;
      const vp = JSON.parse(await cdp.evaluate<string>("return JSON.stringify({ w: window.innerWidth, h: window.innerHeight });")) as { w: number; h: number };
      // Links 12 px Rand, oben nur 4: die Pille ist 27 px hoch, ein breiterer Streifen darueber waere wieder Weissraum.
      const x = Math.max(0, bar.x - 12);
      const y = Math.max(0, bar.y - 4);
      return { x, y, width: Math.min(vp.w, bar.x + bar.width + 12) - x, height: Math.min(vp.h, bar.y + bar.height + 4) - y };
    },
  },
];

const BEREICH_EXPORT = ["Voice-over & export", "Vertonen & Export"];

/** Der Abschnitt **Voice-over & export** samt Überschrift. Ab Werk stehen am Desktop alle Bereiche auf einer Seite mit Sprungmenü. */
async function abschnittExport(sicht: Cdp, padding: number): Promise<Rect | null> {
  const roh = await sicht.evaluate<string | null>(`
    const namen = ${JSON.stringify(BEREICH_EXPORT)};
    const kopf = [...document.querySelectorAll(".vertical-tab-content .setting-item-heading")]
      .find((e) => e.getClientRects().length > 0 && namen.includes(e.querySelector(".setting-item-name")?.textContent.trim()));
    const zeile = [...document.querySelectorAll(".vertical-tab-content .okit-model-row")].find((e) => e.getClientRects().length > 0);
    if (!kopf || !zeile) return null;
    // Die kleinste gemeinsame Hülle von Überschrift und Modellzeile ist der Abschnitt; enthält sie weitere Überschriften, endet er an der nächsten.
    let huelle = kopf.parentElement;
    while (huelle && !huelle.contains(zeile)) huelle = huelle.parentElement;
    if (!huelle) return null;
    const koepfe = [...huelle.querySelectorAll(".setting-item-heading")].filter((e) => e.getClientRects().length > 0);
    const ende = koepfe[koepfe.indexOf(kopf) + 1]?.getBoundingClientRect().top ?? Infinity;
    const zeilen = [...huelle.querySelectorAll(".setting-item")].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0 && r.bottom <= ende + 1);
    const k = kopf.getBoundingClientRect();
    const links = Math.min(...zeilen.map((r) => r.left)), rechts = Math.max(...zeilen.map((r) => r.right)), unten = Math.max(...zeilen.map((r) => r.bottom));
    return JSON.stringify({ x: links, y: k.top, width: rechts - links, height: unten - k.top });
  `);
  if (!roh) return null;
  const r = JSON.parse(roh) as Rect;
  return { x: Math.max(0, r.x - padding), y: Math.max(0, r.y - padding), width: r.width + padding * 2, height: r.height + padding * 2 };
}

/** Einstellungen sind in Obsidian ≥ 1.13 ein eigenes Fenster. Zwei Bilder in einem Zug: `download.png` (Zeile vor dem Download) und
 *  `settings.png` (Abschnitt mit bereiter Stimme). */
async function settingsBilder(cdp: Cdp, opts: ShotOptions, assets: string | undefined, nur: readonly string[] | undefined): Promise<string[]> {
  const out: string[] = [];
  const willDownload = !nur || nur.includes("download.png");
  const willSettings = !nur || nur.includes("settings.png");
  if (!willDownload && !willSettings) return out;

  // Auslieferungszustand, Cache leer → Zeile „Download (…)“. Eingeschaltet wird über den Tab (setControlValue): Obsidian rendert aus
  // gecachten Definitionen, und nur dieser Weg stößt das update() an — direkt am Plugin gesetzt bliebe die Engine-Zeile unsichtbar.
  await cdp.evaluate(`
    const c = await caches.open("audio-interface-engines"); for (const k of await c.keys()) await c.delete(k);
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
    if (p.settings.exportEnabled) { p.settings.exportEnabled = false; await p.saveSettings(); p.piper.setEnabled(false); }
    return true;`);
  if (willDownload) {
    const e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
    try {
      await cdp.evaluate(`await app.setting.activeTab.setControlValue("exportEnabled", true); await new Promise((r) => setTimeout(r, 900)); return true;`);
      await oeffneBereich(e.sicht, BEREICH_EXPORT);
      const png = await withMetrics(e.sicht, 1200, 4000, async () => {
        await wait(600);
        const row = await boxWhere(e.sicht, `
          return [...document.querySelectorAll(".setting-item")].find((e) => /Download \\(/.test(e.textContent) && e.getBoundingClientRect().width > 1);`, 6);
        return row ? captureScharf(e.sicht, row) : null;
      });
      out.push(png ? await writeShot(e.sicht, "download.png", png, { ...opts, thumb: true }) : "download.png — Engine-Zeile mit Download-Knopf nicht gefunden");
    } finally {
      await e.schliessen();
    }
  }
  if (!willSettings) return out;
  if (!assets) {
    out.push("settings.png — uebersprungen (kein --assets; die Zeile „Ready“ braucht die geladenen Assets)");
    return out;
  }
  // Download vom lokalen Server: Asset-Basis nur für diesen Schritt setzen, Plugin damit neu laden, laden, Basis wieder entfernen und
  // OHNE sie neu laden — der Cache-Schlüssel ist basisunabhängig, die Zeile zeigt danach die echte Quelle, nicht die Smoke-URL.
  await cdp.evaluate(`
    app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, ${JSON.stringify(assets)});
    await app.plugins.disablePlugin(${JSON.stringify(PLUGIN_ID)}); await app.plugins.enablePlugin(${JSON.stringify(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 800));
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
    p.settings.exportEnabled = true; await p.saveSettings(); p.piper.setEnabled(true);
    await p.store.download(p.piper.deps.descriptor, () => {}, new AbortController().signal);
    app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, null);
    await app.plugins.disablePlugin(${JSON.stringify(PLUGIN_ID)}); await app.plugins.enablePlugin(${JSON.stringify(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 1200));
    await app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller.refreshReadiness();
    return true;`);
  const e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
  try {
    await oeffneBereich(e.sicht, BEREICH_EXPORT);
    const bereit = await pollUntil<boolean>(e.sicht, `
      const st = document.querySelector(".okit-model-row .okit-model-row-info"); return st && /Ready|Bereit/.test(st.textContent) ? true : null;`, 15_000, 500);
    if (!bereit) out.push("settings.png — Zustand „Ready“ kam nicht zustande");
    else {
      // Die Seite ist höher als das Fenster: für die Aufnahme simuliert höher machen. 2x aufnehmen: der Inhalt ist schmaler als die
      // Aufnahmebreite, bei 1x liefe das Bild unter der Anzeigebreite (readme_lint „image-scale“, 2026-08-16).
      const png = await withMetrics(e.sicht, 1200, 4000, async () => {
        await wait(600);
        const clip = await abschnittExport(e.sicht, 24);
        return clip ? captureScharf(e.sicht, clip) : null;
      });
      out.push(png ? await writeShot(e.sicht, "settings.png", png, { ...opts, thumb: false }) : "settings.png — Abschnitt „Voice-over & export“ nicht gefunden");
    }
  } finally {
    await e.schliessen();
  }
  return out;
}

function flag(name: string): string | undefined {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
}

async function main(): Promise<void> {
  const repoRoot = cwd();
  const outDir = join(repoRoot, OUT_DIR);

  if (argv.includes("--list")) {
    for (const s of SHOTS) console.log(`  ${s.klasse.padEnd(8)} ${s.name}`);
    console.log("  detail   download.png\n  feature  settings.png");
    return;
  }

  if (argv.includes("--setup")) {
    const vaultDir = stagingVaultDir(REPO_NAME);
    console.log(`Aufnahme-Vault: ${vaultDir}`);
    for (const zeile of buildVault({ repoRoot, vaultDir, fixtureDir: join(repoRoot, "docs/images/fixture"), generator: "make-audio.mjs", pluginId: PLUGIN_ID })) console.log(`  ${zeile}`);
    console.log(
      "\nZweitinstanz mit eigenem Profil und eigenem Port starten, diesen Vault in ihrer obsidian.json eintragen (Rezept im Kopf dieser Datei).\n" +
      "Aufnahmesprache Englisch: obsidian.json \"language\":\"en\" UND localStorage language = en. Vertrauensdialog bestätigen, Restricted Mode aufheben.",
    );
    return;
  }

  const portArg = flag("--port") ?? env.SHOTS_PORT;
  if (!portArg || !Number.isInteger(Number(portArg))) {
    throw new Error("--port <Port> ist Pflicht (Zweitinstanz, Rezept im Kopf dieser Datei). Es gibt keinen Standardport: 9222 ist die reguläre Instanz.");
  }
  const port = Number(portArg);
  const nur = flag("--only")?.split(",");
  const assets = flag("--assets");
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  const cdp = await attachTo("workspace", port, REPO_NAME);
  if (!cdp) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${REPO_NAME}" auf Port ${port}. Den Aufnahme-Vault oeffnen: open -a Obsidian "$STAGING_VAULTS_DIR/${REPO_NAME}"`);
  console.log(`Verbunden auf Port ${port}.\n`);
  await cdp.mitschnitt((zeile) => console.log(`      » ${zeile}`));
  await wait(3000);

  // Frisches Profil: Vertrauensdialog bestätigen, Restricted Mode aufheben, Plugin laden, Aufnahmesprache setzen. Ohne den Aufruf zeigt jedes Bild
  // den Vertrauensdialog, und das Plugin fehlt im Renderer (Brücke README § Frisches Profil vorbereiten).
  const vor = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
  console.log(`Instanz: ${vor.hinweis}`);

  const lang = await cdp.evaluate<string>(
    `return document.documentElement.lang || (window.localStorage && localStorage.getItem("language")) || "en";`,
  );
  if (lang !== "en") throw new Error(`Obsidian laeuft auf "${lang}" — Aufnahmesprache ist Englisch (Settings → General → Language, dann Neustart).`);

  // Sicherstellen, dass keine Asset-Basis eines frueheren Laufs haengt: die Zeilen zeigen die Quelle.
  await cdp.evaluate(`app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, null); return true;`);

  await setWindowSize(cdp, FENSTER_BREITE, FENSTER_HOEHE);
  await setAppConfig(cdp, "readableLineLength", true);
  await setAppConfig(cdp, "showInlineTitle", false);
  await cdp.evaluate(`
    if (document.querySelector(".workspace-tabs.mod-stacked")) { app.commands.executeCommandById("workspace:toggle-stacked-tabs"); await new Promise((r) => setTimeout(r, 400)); }
    // Linke Seitenleiste zu — der Datei-Explorer ist nicht der Gegenstand.
    if (!app.workspace.leftSplit.collapsed) app.workspace.leftSplit.collapse();
    if (!app.workspace.rightSplit.collapsed) app.workspace.rightSplit.collapse();
    await new Promise((r) => setTimeout(r, 300));
    return true;`);

  let ok = 0;
  let fehlend = 0;
  // Settings-Bilder zuerst: danach ist die Stimme geladen und Export eingeschaltet — die Palette
  // zeigt dann alle sechs Kommandos (die Export-Kommandos sind ohne bereite Stimme ausgeblendet).
  for (const zeile of await settingsBilder(cdp, { outDir, captureWidth: CAPTURE_WIDTH, thumbWidth: THUMB_WIDTH }, assets, nur)) {
    const gut = / KB/.test(zeile);
    console.log(`  ${gut ? "✓" : "✗"} ${zeile}`);
    if (gut) ok++; else fehlend++;
  }
  for (const shot of SHOTS) {
    if (nur && !nur.includes(shot.name)) continue;
    try {
      const box = await shot.run(cdp);
      // Scharf (2x) fuer alles, was schmaler als die Aufnahmebreite ist — sonst wird hochgerechnet.
      const png = box ? (box.width < CAPTURE_WIDTH ? await captureScharf(cdp, box) : await capture(cdp, box)) : null;
      // Aufraeumen: Palette zu, Vorlesen aus — welcher Zustand zurueckbleibt, darf das naechste Bild nicht bestimmen.
      await paletteSchliessen(cdp);
      await cdp.evaluate(`app.commands.executeCommandById("${PLUGIN_ID}:speak-stop"); return true;`);
      if (!png) { console.log(`  ✗ ${shot.name} — Zustand kam nicht zustande`); fehlend++; continue; }
      console.log(`  ✓ ${await writeShot(cdp, shot.name, png, { outDir, captureWidth: CAPTURE_WIDTH, thumbWidth: THUMB_WIDTH, thumb: shot.klasse === "detail" })}`);
      ok++;
    } catch (err) {
      console.log(`  ✗ ${shot.name} — ${(err as Error).message}`);
      fehlend++;
    }
  }
  // Auslieferungszustand: Export aus, Engine-Cache leer, Asset-Basis zurueck.
  await cdp.evaluate(`
    const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]?.controller;
    if (p) { p.settings.exportEnabled = false; await p.saveSettings(); p.piper.setEnabled(false); }
    const c = await caches.open("audio-interface-engines"); for (const k of await c.keys()) await c.delete(k);
    return true;`).catch(() => undefined);

  if (assets) await cdp.evaluate(`app.saveLocalStorage(${JSON.stringify(ASSET_KEY)}, null); return true;`).catch(() => undefined);
  cdp.close();
  console.log(`\n${ok} Bild(er) geschrieben, ${fehlend} offen.`);
  if (fehlend) exit(1);
}

main().catch((err: Error) => {
  console.error(err.message);
  exit(1);
});
