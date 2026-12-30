// vendored from obsidian-kit@0.172.0, src/apps/audio-interface/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Audio Interface als App im Kit: liest Notizen mit Systemstimmen vor (auch aus der Seitenleisten-Werkbank, `obsidian/view`), exportiert sie mit einer nachladbaren Piper-Stimme als WAV, schreibt Audiodateien um (lokaler Dienst oder Kurzbefehl) und trägt die Anbieter-API v1.
 *  Das Plugin im Repo trägt Manifest, `main.ts` (Klasse `extends Plugin`, ruft `mountAudioInterface` mit dem generierten Engine-Manifest, legt `api` aus dem Controller an), den Asset-Build samt Manifest (Größe + SHA-256 des Piper-Workers, den er aus `./worker/` baut)
 *  und `styles.css` (`AUDIO_INTERFACE_CSS` aus `./styles`, `STATUS_INDICATOR_CSS`, `PLAYBACK_PANEL_CSS`, `MODEL_ROW_CSS`; der Index exportiert das CSS nicht, sonst läge es auch in `main.js`).
 *  Kein Export über das Haupt-Barrel; vendort wird `src/apps/audio-interface/` über `tools/kit-sync` nach `src/vendor/kit-app/audio-interface/`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { setEngineAssets, type EngineAssets } from "./core/engine-manifest";
import { AudioInterfaceController } from "./obsidian/controller";
import { AUDIO_INTERFACE_STRINGS } from "./strings";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

export { AUDIO_INTERFACE_STRINGS, AUDIO_INTERFACE_STRINGS_EN, AUDIO_INTERFACE_STRINGS_DE } from "./strings";
export { AudioInterfaceController } from "./obsidian/controller";
export type { AssetFile, EngineAssets, VoiceAssets } from "./core/engine-manifest";

/** Registriert Texte, Stimmen, Einstellungen, Statusleiste, Einstellungs-Tab, Werkbank-Ansicht, Befehle, Menü, CLI und Ribbon (öffnet die Werkbank); die Abmeldung hängt an `plugin.register`.
 *  `assets` ist das Manifest, das der Build des Plugins erzeugt. Rückgabe ist der Controller (Zustand und Abläufe) für `main.ts`, Verdrahtungstest und GUI-Smoke; seine `api` ist die Anbieter-API v1. Aufrufort: `onload`. */
export async function mountAudioInterface(plugin: Plugin, assets: EngineAssets): Promise<AudioInterfaceController> {
  // Die Sprache vor jedem sichtbaren Text: Obsidian liest Befehlsnamen nur beim Registrieren.
  initPluginLanguage({ strings: AUDIO_INTERFACE_STRINGS });
  setEngineAssets(assets);
  const controller = new AudioInterfaceController(plugin, assets.releaseBaseUrl);
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => controller.settings, (data) => controller.reloadSettings(data));
  await external.start(async () => {
    await controller.load();
    // Auch nach einem Warten: `main.ts` liest `api` schon am Ende von `onload`.
    Object.assign(plugin, { api: controller.api });
    plugin.register(() => { controller.unload(); });
  });
  return controller;
}
