# Audio Interface

> 🇬🇧 English · [🇩🇪 Deutsch](https://github.com/johannes-kaindl/audio-interface/blob/main/README.de.md)

**Read your notes aloud and turn them into WAV files — locally, with no cloud, no account, no Python.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/audio-interface?label=release)](https://github.com/johannes-kaindl/audio-interface/releases) [![Obsidian](https://img.shields.io/badge/obsidian-1.16.2%2B%20·%20desktop%20%26%20mobile-7c3aed)](https://obsidian.md)

Reading aloud works the moment you install the plugin, with the voices already on your computer. Exporting a note as a WAV file — say, a mailbox greeting for your phone system — is a deliberate opt-in: you enable it, you press *Download*, and only then does a voice (English or German) arrive on your disk.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/hero.png" width="820" alt="A note titled Mailbox greeting in reading view: three short paragraphs of a generic phone greeting and, below them, the embedded audio player of the exported WAV file"></p>

## Features

- **Read aloud** the current note or selection with your system voices — start, pause/resume and stop from the sidebar workbench, the command palette or the status bar. Nothing to set up.
- **A workbench in the sidebar** (ribbon icon, or the command **Open sidebar**): playback with voice and rate, WAV export with progress and **Cancel**, and a list of the audio files embedded in the current note with a **Transcribe** button each (see [The workbench](#the-workbench)).
- **Export as WAV** with a downloadable voice — **English** (Piper, *LJSpeech*) or **German** (Piper, *Thorsten*), medium quality, switchable in the settings. Choose the **phone-system profile** (8 kHz mono 16 bit — what PBX mailboxes such as 3CX expect) or the voice's native 22.05 kHz. Files land next to the note or in a folder of your choice and are never overwritten.
- **Read aloud with the downloaded voice** instead of the system voice, once it is there.
- **Speech-ready text:** frontmatter, code blocks, images/embeds and comments are skipped; links speak their display text; headings, lists, tables and callouts are read with natural pauses.
- **Turn audio files into text** — right-click any audio file in your vault and choose *Transcribe audio*. The transcript is saved as a note next to the recording, with the audio embedded so you can listen back. Off by default; two backends: a companion program running on your own computer, or an Apple Shortcut (see [How it works](#how-it-works)).
- **Works on mobile, too:** on iOS/iPadOS, an Apple Shortcut transcribes audio files and turns text into a spoken-word file — the two capabilities that need a downloadable voice or a local program on the desktop. See [Set up the Apple Shortcut](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md).
- **Live dictation (desktop, off by default):** speak in the audio workbench, check the recognised text and insert it at the cursor. It needs the companion program [`audio-ui`](https://git.jkaindl.de/jkaindl/audio-ui) 0.3.0 or newer on your computer — see [Live dictation and the microphone](#live-dictation-and-the-microphone).
- **Honest network use:** one download, from this repository's release, only after your click, verified against checksums, removable again. Transcription and dictation talk **only** to an address on your own machine or, if you choose the Apple Shortcut, hand the recording to your Shortcut — where it goes from there is up to that Shortcut. Both only when you turn them on — see [How it works](#how-it-works).

## Requirements

- **Obsidian 1.16.2 or newer**, desktop (macOS, Windows, Linux) or mobile (iOS/iPadOS 26+ for the Apple Shortcut path). The downloadable voice and WAV export are desktop-only; on mobile, use the Apple Shortcut for transcription and spoken-word files.
- **Reading aloud** uses the voices of your operating system. If no German voice is listed, install one in the OS (macOS: System Settings → Accessibility → Spoken Content → System voice).
- **WAV export** needs about 80 MB of free disk space for the first voice and its runtime; a second voice adds about 60 MB, because the runtime is shared.

## Install

### From Obsidian's Community plugins browser (recommended)

1. **Settings → Community plugins → Browse**, search for **"Audio Interface"**, select **Install**.
2. **Enable** it.

Updates then arrive like any other community plugin update.

### With AnySource Sideloader

[AnySource Sideloader](https://git.jkaindl.de/jkaindl/anysource-sideloader) installs and updates plugins from any git forge, independent of the Community Store. Add this repository as a source: `https://git.jkaindl.de/jkaindl/audio-interface`, then install Audio Interface and enable it.

### Manual

Download `main.js`, `manifest.json` and `styles.css` from the [latest Forgejo release](https://git.jkaindl.de/jkaindl/audio-interface/releases/latest) and copy them into `<vault>/.obsidian/plugins/audio-interface/`, then enable the plugin. Or download `audio-interface.zip` from the release — it contains exactly these files — and unpack it into `.obsidian/plugins/`; `checksums.sha256` lets you verify the download: `shasum -a 256 -c checksums.sha256`.

### From source

```bash
git clone https://git.jkaindl.de/jkaindl/audio-interface
cd audio-interface && npm install && npm run build
# main.js manifest.json styles.css → <vault>/.obsidian/plugins/audio-interface/
```

Source: [git.jkaindl.de/jkaindl/audio-interface](https://git.jkaindl.de/jkaindl/audio-interface)

## Usage

1. Open a note and run **Read note aloud** (command palette), or click the ribbon icon to open the workbench and press **Read note aloud** there. Select some text first and use **Read selection aloud** for just that part.
2. **Pause / resume reading** and **Stop reading / cancel export or download** are commands too — or click the status bar item, which shows the progress while the plugin speaks.
3. To export: enable WAV export in the settings and download the voice (see below). The commands **Export note as WAV** and **Export selection as WAV** appear in the palette as soon as the voice is ready. The file is written next to the note (or into your target folder), and a notice tells you where.

<img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/command-palette.png" width="820" alt="The command palette filtered to Audio Interface, listing its commands: open sidebar, read note aloud, export note as WAV, read selection aloud, pause / resume reading, export selection as WAV, stop reading / cancel export or download">

| | |
|---|---|
| <a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/status-bar.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/status-bar.png" width="380" alt="The Obsidian status bar in the lower right corner showing the entry Reading 1/5 while a note is read aloud"></a> | The status bar item shows what is happening — *Reading 1/5*, *Rendering 2/9*, *Downloading 12/78 MB* — and a click stops it. You can hide it with the **Status bar** switch in the settings. |

### The workbench

The ribbon icon (audio lines) and the command **Open sidebar** open a view in the sidebar. It acts on the note in the main area and follows when you switch notes. Without an open note, and with nothing running, it shows only a hint and a button to the settings.

<a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/workbench.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/workbench.png" width="380" alt="The audio workbench in the sidebar for the note Mailbox greeting: under Playback the buttons Read note aloud and Read selection aloud, the state Ready, Pause and Stop, voice and rate; under As audio file the buttons Note as WAV and Selection as WAV; under Transcribe the embedded file Mailbox greeting.wav with a Transcribe button; under Dictate the note that dictation is turned off and an Open settings button"></a>

<sub>Click the preview for the full image.</sub>

- **Playback** — **Read note aloud** and **Read selection aloud** (the selection in the editor or in reading view stays in place when you click), pause, stop, and the current state; with a system voice also *Section x of y*. **Voice** and **Rate** are the same two settings as in the settings tab. **Stop** here ends the reading only.
- **As audio file** — **Note as WAV** and **Selection as WAV** with the progress of the running export and its own **Cancel** button (disabled while the file is being written). The last result stays visible. If export is switched off or the voice is not ready, a button leads to the settings.
- **Transcribe** — every audio file embedded in the note, each with a **Transcribe** button that does the same as *Transcribe audio* in the file menu. It needs *Turn audio files into text* switched on.

### Configuration

The settings are one page with a jump menu; under *Appearance* → *Settings layout* you can switch to subpages. *Storage* appears once WAV export or the spoken-word file is switched on.

| Setting | What it does | Default |
|---|---|---|
| Voice | Which system voice reads aloud; *Automatic* picks the first German one | Automatic |
| Rate | Speech rate for reading aloud (0.5×–2×) | 1.0× |
| Read aloud with the downloaded voice | Use the Piper voice instead of the system voice for reading aloud (only shown once the voice is ready) | off |
| Enable WAV export | Reveals the voice row and the export settings — downloads nothing by itself | off |
| Voice for export | Which downloadable voice speaks: *Piper · LJSpeech (en_US)* or *Piper · Thorsten (de_DE)*. Each entry shows what it still costs to download, or *downloaded* | follows Obsidian's display language |
| Piper · … (the selected voice) | The voice row: size, source and licenses, with **Download** / **Cancel** / **Remove** | not downloaded |
| Output profile | *Phone system — 8 kHz mono* or *Native (voice sample rate)* | Phone system |
| Export folder (section *Storage*) | Vault folder for the WAV files; empty = next to the note | empty |
| Filename template (section *Storage*) | `{note}` and `{date}` are replaced, with a preview below the field; the older form `{{note}}` still works; existing files get `-2`, `-3`, … | `{note}` |
| Insert link into note | Append `![[file.wav]]` at the cursor after a successful export; skipped, with a notice, if you have switched to another note in the meantime | off |

<img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/settings.png" width="820" alt="The section Voice-over and export of the settings page: WAV export enabled, the selector Voice for export showing Piper LJSpeech marked downloaded, below it the LJSpeech voice row marked Ready with a Remove button, output profile and insert link into note">

## How it works

**Reading aloud** uses the browser's speech synthesis inside Obsidian — your operating system's voices, sentence by sentence, with pauses derived from the note's structure. No audio data is produced, which is also why system voices cannot export a file.

**WAV export is an opt-in.** Out of the box the plugin downloads **nothing**. When you enable export and press **Download**, it fetches these files **once, from this repository's Forgejo release** (`https://git.jkaindl.de/jkaindl/audio-interface/releases`); no other server is contacted:

| File | Size | What it is | License |
|---|---|---|---|
| `piper-worker.js` | ≈ 2.8 MB | Synthesis worker (Piper pipeline, eSpeak-NG phonemizer as WASM, English + German dictionaries) | AGPL-3.0-or-later; contains ephone/eSpeak-NG (GPL-3.0-or-later), onnxruntime-web (MIT) |
| `ort-wasm-simd-threaded.wasm` | ≈ 13.5 MB | ONNX Runtime Web (CPU) | MIT |
| `en_US-ljspeech-medium.onnx` + `.json` | ≈ 63.5 MB | Piper voice *LJSpeech* (English, 22.05 kHz) | dataset public domain |
| `de_DE-thorsten-medium.onnx` + `.json` | ≈ 63.2 MB | Piper voice *Thorsten* (German, 22.05 kHz) | dataset CC0 |

Only the voice you selected is fetched — the first two files are shared, so a second voice costs just its model.

<table><tr>
<td><a href="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/download.png"><img src="https://raw.githubusercontent.com/johannes-kaindl/audio-interface/main/docs/images/thumbs/download.png" width="380" alt="The voice row in the settings before the download: name Piper LJSpeech (en_US, medium), a description with size, source and licenses, and a Download button showing 79.8 MB"></a></td>
<td>Every file is checked against a <b>SHA-256 checksum embedded in the plugin</b> before it is used; a mismatch disables the voice and names the file. The files live in the browser cache of the Obsidian app — <b>once per Obsidian profile, shared by all vaults of that profile</b>, <b>outside your vault</b>, never synced, never in your files — and <b>Remove</b> in the settings deletes them again. Sizes are in the table above (counted in units of 1000, as the settings row shows them). The download can be cancelled; partial downloads resume.</td>
</tr></table>

Synthesis then runs in a Web Worker inside Obsidian (ONNX Runtime, CPU), the result is resampled to the chosen profile, encoded as 16-bit WAV and written through Obsidian's vault API. There is no telemetry. Architecture and measurements: [`AGENTS.md`](AGENTS.md).

### Transcription and what leaves your vault

**With the local service, nothing leaves your computer.** (With the Apple Shortcut as backend the recording is handed to your Shortcut, and where it goes from there is up to that Shortcut.) Turning *Turn audio files into text* on lets the plugin talk to one more address — a transcription program that **you** run on your own machine, by default `http://127.0.0.1:8765`. The settings accept **only** local addresses (`127.0.0.1`, `localhost`, `[::1]`); anything else falls back to the default, so a typo cannot send your recordings to a stranger's server. The plugin never starts that program, and never installs it: if it is not running, you get a message and nothing else happens.

When you transcribe a file, the plugin decodes it inside Obsidian, mixes it down to mono, resamples it to 16 kHz and sends that as WAV. Decoding locally is not a detail — the program reads audio through libsndfile, which does **not** understand `webm` or `m4a`, and those are exactly what Obsidian's own audio recorder produces. The transcript is written as a new note next to the recording; nothing is overwritten.

The companion program is [`audio-ui`](https://git.jkaindl.de/jkaindl/audio-ui) — speech recognition (Parakeet) running locally on Apple Silicon. It is optional: without it, the plugin does everything else exactly as before.

### Live dictation and the microphone

**The plugin uses your microphone only for this, and only after you switch *Live dictation* on and press *Start dictation*** (or run the command *Start or stop dictation*). While it is on, the workbench says so. The microphone opens after the local program has answered and is closed again when you press *Stop*, close the workbench, switch the setting off or unload the plugin.

**Network:** the sound goes, as 16 kHz mono, over one WebSocket connection to the program you run yourself at the address from the settings (default `ws://127.0.0.1:8765/listen`; only addresses on this computer are accepted). Nothing is recorded to disk by the plugin, and nothing goes to the internet.

The program cuts the sound at pauses and sends each sentence back as text. The text collects in the workbench, where you can correct it. **Insert at cursor** writes it into the note that is open in editing view, after the cursor; a selection is never replaced. In reading view nothing is written and the text stays. Dictation is desktop-only.

**Where the text is kept:** until it is saved in a note or you discard it, the text is kept on this computer, so it is still there after a restart of Obsidian. It lies unencrypted in Obsidian's own storage for this vault, not in a note and not in the plugin settings, so Obsidian Sync does not carry it to your other devices. It is deleted there as soon as the note is saved or you discard it.

### Spoken-word files and mobile (Apple Shortcut)

On iOS/iPadOS there is no local companion program and no downloadable voice, so two features run through an Apple Shortcut instead: transcription (a second backend next to the local program, switchable in the settings) and a new **spoken-word file** — turn a note or selection into an audio file, saved into the vault. Both work on the desktop too, as a second option. See [Set up the Apple Shortcut](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md) for setup, limits (no streaming, the shortcut chooses the file extension) and troubleshooting.

## Command line

The plugin adds commands to Obsidian's command line interface (it has to be switched on in Obsidian's general settings; the interface exists since Obsidian 1.12.2, and this plugin needs 1.16.2 anyway). They run as `obsidian <command>` or through `obsidian-shell run`, work against the running desktop app and answer in English. A plugin command in a vault that is not the default vault is only reached with `vault=<Name>` **in front of** the command; without it the CLI answers `Error: Command … not found`. The exit code of the CLI is 0 even for errors (`obsidian-shell run` turns them into 20), so add `format=json` in scripts and read `ok`.

| Command | Parameters | What it does |
|---|---|---|
| `audio-interface:status` | | Reads: the commands, what is running (reading, export, download) and the switches of the settings. No address, Shortcut name or folder |
| `audio-interface:stop` | `dry-run` | The command **Stop reading / cancel export or download**: ends the reading, a running WAV export and a running voice download |
| `audio-interface:toggle-pause` | `dry-run` | The command **Pause / resume reading**; refused when nothing is being read |
| `audio-interface:transcribe-text` | exactly one of `path=`, `file=` (an audio file) | Reads: returns the transcript from the local service; writes no note |
| `audio-interface:remove-voice` | `delete`, or `dry-run` | Deletes the downloaded files of the selected voice, like **Remove** in the settings; refused while a download, an export or reading aloud runs |
| `audio-interface:voices` | | Reads: the downloadable voices with what of their files is cached and the voices of this device, marking the ones chosen in the settings; nothing is written, played or downloaded |

`path=` is an exact path from the vault root, `file=` is resolved like a wikilink. `stop` and `toggle-pause` change only what the plugin is doing, no file; `dry-run` shows what they would do.

```text
$ obsidian audio-interface:stop format=json
{"contract":1,"ok":true,"command":"audio-interface:stop","effect":"unchanged","paths":[],"state_only":true,"data":{"stopped":[],"not_cancellable":[]}}

$ obsidian audio-interface:toggle-pause format=json
{"contract":1,"ok":false,"command":"audio-interface:toggle-pause","error":{"code":"refused","message":"nothing is being read aloud","hint":"Start reading in the app first."}}

$ obsidian audio-interface:transcribe-text file=probe.wav
Transcript of memo/probe.wav (40 characters).
invented first line
invented second line
```

- **Transcription needs the same opt-in as the menu:** *Turn audio files into text* has to be on, and the backend has to be the local service. With the Apple Shortcut as backend the command is refused (it would open another app and run your Shortcut); use the file menu then.
- **Waiting time:** `transcribe-text` answers when the service is done. After 240 seconds it fails with `no transcript within 240 s; a late result is dropped` (the service may still finish its work). A model that is still loading or a long recording can run into this. How long real transcriptions take through the command line has not been measured; the examples above come from a stand-in service.
- **Errors:** a service that is not running or has no engine loaded is `refused`; a file that cannot be decoded and a fault of the service are `failed`.

```text
$ obsidian audio-interface:transcribe-text path=memo/probe.wav format=json
{"contract":1,"ok":false,"command":"audio-interface:transcribe-text","error":{"code":"refused","message":"the local transcription service is not reachable or has no engine loaded","hint":"The plugin says: invented: no engine loaded"}}
```

- **Not available on the command line:** reading a note aloud, WAV export, spoken-word files and downloading or removing a voice.
- **What `stop` does not end:** a running transcription, a spoken-word file made by a Shortcut and a call through the plugin API.

## Roadmap

Transcribing audio files and live dictation are available now (see above). Higher-quality voices through the same local program are planned for a later release.

## Contributing

Issues and pull requests on [git.jkaindl.de](https://git.jkaindl.de/jkaindl/audio-interface). Test-driven (`npm run gate`); larger features via brainstorm → spec → plan → TDD (specs and plans live in the maintainer's vault cockpit). See [`AGENTS.md`](AGENTS.md).

## Documentation

- [Documentation index](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/README.md)
- [Getting started](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/getting-started.md) — from reading a note aloud to a WAV file
- [Set up the Apple Shortcut](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/apple-shortcuts.md) — transcription and spoken-word files on mobile
- [Troubleshooting](https://github.com/johannes-kaindl/audio-interface/blob/main/docs/troubleshooting.md) — the messages you may see, what they mean and what to do

## License

- **Code:** AGPL-3.0-or-later ([`LICENSE`](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE)).
- **Documentation:** CC BY-SA 4.0 ([`LICENSE-DOCS`](https://github.com/johannes-kaindl/audio-interface/blob/main/LICENSE-DOCS)).
- **Third-party:** onnxruntime-web (MIT), ephone/eSpeak-NG (GPL-3.0-or-later), Piper voices *LJSpeech* (dataset public domain) and *Thorsten* (dataset CC0) — shipped as release assets, see the table above.

Copyright © 2026 Johannes Kaindl.
