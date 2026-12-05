import { Plugin } from "obsidian";
import { RELEASE_BASE_URL } from "./core/engine-manifest";
import { PIPER_SHARED_ASSETS, PIPER_VOICES } from "./core/engine-manifest.generated";
import { mountAudioInterface, type AudioInterfaceController } from "./vendor/kit-app/audio-interface";
import type { AudioProviderApi } from "./vendor/kit/audio-provider";

/** Alles Fachliche liegt im Kit (`obsidian-kit` `src/apps/audio-interface/`, vendort unter `src/vendor/kit-app/`); dieses Plugin ruft nur den Einstieg und reicht ihm das Engine-Manifest, das sein eigener Build erzeugt. */
export default class AudioInterfacePlugin extends Plugin {
  /** Anbieter-API v1: Nachbar-Plugins lesen `app.plugins.plugins["audio-interface"].api`. */
  api!: AudioProviderApi;
  /** Zustand und Abläufe; GUI-Smoke und README-Bilder lesen sie über `app.plugins.plugins["audio-interface"].controller`. */
  controller!: AudioInterfaceController;

  async onload(): Promise<void> {
    this.controller = await mountAudioInterface(this, { releaseBaseUrl: RELEASE_BASE_URL, shared: PIPER_SHARED_ASSETS, voices: PIPER_VOICES });
    this.api = this.controller.api;
  }
}
