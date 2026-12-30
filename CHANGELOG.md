# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) (without a `v` prefix).

## [Unreleased]

## [0.16.1] — 2026-12-30

### Fixed

- Dictated text is no longer lost when Obsidian is closed or reloaded, or when saving the note fails. It is kept on this computer until it is saved in a note or you discard it, not in the vault and not in the plugin settings, so it is not synced.
- Dictated text and links count as inserted only once the note is saved. If it could not be saved, the text stays in the workbench and a notice names the note.
- A sentence that arrives while the note is being saved stays in the draft for the next insertion.
- After an export, the message says when the link to the WAV file could not be saved in the note.
- An inserted transcript stays text: it cannot add something another plugin would run.
- Saying "done" no longer ends without a message.
- Inserting next to a numbered list leaves its numbers as they are.
- If the settings file cannot be read, the plugin does not start, so it cannot overwrite your settings with default values. A lost save is reported.
- German texts call the section of the settings “Externe Erweiterungen”, as Obsidian does.
- If the plugin is turned off or updated while you are dictating, a notice now says that the last sentence may be missing. Before, it was missing without a message.
- Rare losses of settings: a damaged `data.json` arriving from another device on a device that has none yet is no longer overwritten by your next change, and changes are still saved when the start of the plugin failed after reading its settings.

## [0.16.0] — 2026-12-25

### Added

- **Live dictation** (desktop only, off by default): speak, check and correct the recognised text in the audio workbench, then press **Insert at cursor**. If the tab switches to another note while the text is being inserted, nothing is written and the text stays in the workbench. If the tab was already switching when you pressed the button, the text goes into the new note once it has loaded. It needs the companion program audio-ui 0.3.0 or newer on your computer, and the sound is sent only there.
- New commands **Start or stop dictation** and **Insert dictated text at cursor**. A selection is never replaced, and in reading view nothing is written.
- If the plugin is turned off or updated before you inserted dictated text, the text goes to the clipboard. If copying fails, a dialog shows it.
- New setting **Settings layout** under **Appearance** (desktop only): **Jump menu**, **Subpages** or **Single page**.

### Changed

- On desktop, the settings open as one page with a jump menu instead of one subpage per area. Choose **Subpages** under **Settings layout** to get the earlier form back.
- The command **Open audio workbench** is now called **Open sidebar**. Hotkeys you assigned to it keep working.

### Fixed

- The link after a WAV export is now added only to the exported note, once it is loaded and open for editing. Before, switching notes while the file was being written could drop the link without a message or cost a note some of its text. The link also no longer goes into the properties or a code block.
- If a settings file from another device arrives while the plugin is saving your change, the plugin now reads the file only after saving. Before, your change could be set back to the old value.
- On phones, the settings page no longer shifts sideways because of its dropdowns.
- The description of **Filename template** in the settings is no longer squeezed by its input field.

### Known limits

- If you quit or reload Obsidian before dictated text has been inserted, that text is lost without a message. Insert or discard it first.
- If you turn off or update the plugin while you are dictating, the sentence you are speaking (up to 30 seconds) is lost without a message. Text recognised before that goes to the clipboard. Stop dictation first and wait for the last sentence to appear.

## [0.15.1] — 2026-12-22

### Fixed

- On phones and tablets the downloadable voice and the WAV export are now hidden behind a note that they are desktop only; reading aloud with system voices is unchanged.

## [0.15.0] — 2026-12-13

### Added

- New CLI action `audio-interface:voices`.

### Fixed

- Files are sent to the transcription service one after another, so a short file behind a long one no longer times out; WAVs made through the plugin API carry the local date.

## [0.14.0] — 2026-12-11

### Added

- The help row in the settings has a new button *Request a feature*.

### Fixed

- Transcription via the local service now times out (health check 15 s; transcription 2 min plus 2 s per second of audio), so a hanging service no longer keeps the file locked.

## [0.13.0] — 2026-12-10

### Added

- CLI action `remove-voice delete`.

### Changed

- "Stop reading / cancel export or download" says what it does; settings search tells the two Shortcut rows apart.

### Fixed

- The plugin API `transcribe` now respects "Turn audio files into text" (off: `backend-unavailable`) and returns errors instead of throwing; the same file can no longer be transcribed twice at once.
- In reading view, read aloud and WAV export (note and selection) use the text shown, and the WAV link is no longer silently lost (you get a notice).
- The workbench shows an export result only on its own note and keeps keyboard focus while saving; the transcription setting describes the Apple Shortcut backend correctly.

## [0.12.0] — 2026-12-08

### Changed

- The settings page is laid out in areas with subpages, in the same overview as the other plugins of this family. Folders and the file name template are on the subpage *Storage* (*Target folder* is now *Export folder*, *File name pattern* is now *Filename template*). The two Apple Shortcut time limits are entered in seconds (stored as before), and the file name pattern for exports shows a preview. Nothing to migrate.
- Shared libraries updated (obsidian-kit 0.136.0, code-kit 0.115.0).

### Fixed

- An empty file name pattern falls back to `{note}` in the preview as it already did when exporting.

## [0.11.0] — 2026-12-06

### Changed

- **The ribbon icon now opens the audio workbench** instead of reading the note aloud at once; *Read note aloud* is one click inside it and remains a command.
- The plugin's code now lives in the shared library (obsidian-kit, app `audio-interface`); this repository keeps the entry point, the engine manifest, the build and the docs. Settings, commands, the provider API and the command-line actions are unchanged.
- The speech worker is rebuilt from the new place (same pipeline); the runtime files are published with each release as before.
- Shared libraries updated (obsidian-kit 0.131.0, code-kit 0.109.0): the spinner of the voice row no longer restarts on every progress step; error answers on the command line always follow the command-line contract.

### Added

- **Audio workbench in the sidebar:** playback with voice and rate, WAV export with progress and cancel, and a list of the audio files embedded in the current note with a *Transcribe* button each. New command *Open audio workbench*.
- **Commands for Obsidian's command line:** `audio-interface:status`, `audio-interface:stop`, `audio-interface:toggle-pause` (both with `dry-run`) and `audio-interface:transcribe-text`, which returns the transcript of an audio file from the local service without writing a note. It needs *Turn audio files into text* switched on and the local service as backend, and fails after 240 seconds. See the README, section *Command line*.

### Fixed

- *Insert link into note* no longer writes the link into another note when you switched notes in the same tab while the export was running; a notice says that the link was not inserted.

## [0.10.0] — 2026-12-02

### Changed

- **Obsidian 1.15.1 or newer is now required.**
- The voice row in the settings shows its state with a symbol and a word (**Not downloaded**, **Downloading**, **Ready**, **Failed**) and a progress bar; a partly downloaded voice offers **Resume** and **Remove**. If only the runtime shared with another voice is present, the voice counts as not downloaded and the button names the remaining size. The help row uses the shared texts.
- Download progress is shown with units and, in German, a decimal comma (settings row and status bar).
- Cancelling a voice download now also takes effect right after the file in transit arrives.
- Shared libraries updated (obsidian-kit 0.116.0, code-kit 0.97.0).

## [0.9.1] — 2026-12-01

### Fixed
- Two transcript notes or two WAV exports created at the same moment under the same name no longer silently overwrite each other: the path is now reserved while it is being written (obsidian-kit 0.115.0).

## [0.9.0] — 2026-11-25

### Changed

- The provider API now honours cancellation (Kit contract 0.93.0): `transcribe` and `speak` return `aborted` right away when the caller's signal is already aborted, without calling a backend, and also when it is aborted during the call. Piper stops before writing, so nothing lands in the vault; a Shortcuts call cannot be stopped, its late result is discarded.
- Kit pins raised to obsidian-kit 0.111.0 and code-kit 0.91.1.
- A transcript note and an exported WAV whose name is taken now get ` 2`, ` 3` … like the other plugins of the family (was `-2`, `-3`); the transcript note is created through the shared building block, so an installed Filename Sanitizer applies its rules to the name.
- The export folder is created level by level through the shared `ensureDir`, which accepts a folder that appeared meanwhile.

## [0.8.1] — 2026-11-14

### Fixed

- Internal: the release gate is reproducible again. The voice files are now fetched from a pinned revision of rhasspy/piper-voices (and cached per revision) instead of `main`; after the upstream retrained the German voice on 2026-11-09, a fresh build produced a different manifest than a build from an old cache, and the CI gate failed for 0.8.0. The pinned revision is the one the 0.7.4 manifest was built from: the voices, their sizes and checksums do not change, and nobody has to download anything again.

## [0.8.0] — 2026-11-14

### Added

- **A "Status bar" switch in the settings (Reading group), on by default.** It shows or hides the plugin's status-bar entry (reading, rendering, download progress). An existing install keeps the entry; turning the switch off removes it from the bar and turning it on puts it back at the end of the bar. The entry is not shown on phones, the plugin works there as before.

### Fixed

- A voice whose files are not downloaded yet is reported as "asset not downloaded: <file>" instead of a checksum error with an empty "got" value.

### Changed

- A custom asset address kept in the app's local storage (used by the smoke test and for mirrors) is only accepted if it is an `https:` address or an `http:` address on this machine (`127.0.0.1`, `localhost`, `[::1]`); anything else falls back to the release address.
- Internal: the download address builder and the loopback check now come from code-kit 0.63.0 (`asset-store` was 0.49.0).
- Internal: the numbering of an export or transcript name that already exists (`name-2.wav`) now comes from `firstFreeName` of code-kit 0.68.0 instead of a private loop; the names stay the same.

## [0.7.4] — 2026-10-25

### Changed

- **The voice-download row and the README now say where the files live and who shares them.** The files are stored once per Obsidian profile (in the browser cache of the app, outside your vault) and are shared by all vaults of that profile. Same change in the German texts.
- The README size table now shows the sizes the settings row shows (2.8 MB, 13.5 MB, 63.2 MB German, 63.5 MB English) instead of rounded figures in other units.
- The status-bar screenshot in the README is cropped to the status-bar pill instead of showing two thirds of empty space.

## [0.7.3] — 2026-10-14

### Changed

- **File sizes are counted in units of 1000, and the progress figures agree with them.** The voice row said "60,3 MB" where the documentation says "63,2 MB" for the same 63 201 294 bytes, and the download progress counted in units of 1024 next to it. Row, progress in the settings and progress in the status bar now all use 1000 (`formatBytes` from code-kit 0.27.0).
- **The export file name's `{{date}}` is the date of your local day.** Shortly after midnight it used to name the day before (UTC).
- Vendored `obsidian-kit` 0.60.1 (was 0.57.0) and `code-kit` 0.27.1 (was 0.24.0). The other releases in between change nothing you see in this plugin.

### Fixed

- `README.de.md` is brought in line with the English README: it claimed the plugin is desktop-only (it is not), and it lacked transcription, the Apple Shortcut route for mobile and the roadmap.

## [0.7.2] — 2026-10-12

### Fixed

- A voice download from a server that compresses its response no longer aborts with "incomplete", and the progress bar can no longer run past 100 %. The download code now ignores the size header when the response is encoded, and checks the size against the voice manifest instead. The release files on GitHub and Forgejo are not compressed, so you are unlikely to have seen this; it matters for a custom asset address.

### Changed

- Internal: the shared building blocks the plugin copies from the kit are updated (obsidian-kit 0.57.0, code-kit 0.24.0); six of them (text strings, time limit, run state, settings check, number parsing, cache download) now come from code-kit. Everything else in those releases (the settings tab refresh helper, the longer test double) is not used by this plugin and changes nothing you can see.

## [0.7.1] — 2026-10-03

### Changed

- Internal design notes moved out of the repository; the user documentation is unchanged.

## [0.7.0] — 2026-09-30

### Added

- The plugin now works on mobile (iOS/iPadOS): a second backend for transcription and a new "spoken-word file" feature both run through an Apple Shortcut instead of the desktop-only local service and downloaded voice. See [Set up the Apple Shortcut](docs/apple-shortcuts.md).
- New commands **Save note as spoken-word file (Shortcut)** and **Save selection as spoken-word file (Shortcut)**, with their own settings group.
- New setting **Backend** for transcription: the existing local service, or an Apple Shortcut.
- A plugin API (`app.plugins.plugins["audio-interface"].api`, version 1) for other plugins to transcribe an audio file or generate a spoken-word file, without knowing which backend is used.

### Changed

- `isDesktopOnly` is now `false`.

## [0.6.0] — 2026-09-26

### Added

- The GitHub release now also carries a ready-to-unpack `audio-interface.zip` (the plugin folder with `main.js`, `manifest.json` and `styles.css`) and a `checksums.sha256` file. For a manual install, download the zip and unpack it into `.obsidian/plugins/` instead of creating the folder and saving three files by hand.

## [0.5.0] — 2026-09-26

### Added

- Help row at the top of the settings with links to the documentation and the issue tracker.

## [0.4.0] — 2026-09-03

### Added

- **Turn audio files into text.** Right-click any audio file in your vault and choose *Transcribe audio*: the transcript is saved as a note next to the recording, with the audio embedded above it so you can listen back. Off by default. It needs a transcription program running on your own computer — the plugin never starts it, and only local addresses (`127.0.0.1`, `localhost`, `[::1]`) are accepted, so a typo cannot send recordings to a stranger's server.
  - Formats: everything Obsidian treats as audio, **including `webm` and `m4a`** — the ones its own audio recorder produces. Those are decoded inside Obsidian and sent as 16 kHz mono WAV, because the receiving program reads audio through libsndfile and does not understand them.

### Fixed

- **The downloadable voices could not be downloaded any more.** Runtime and voice models were fetched from a GitHub account that has been flagged; anonymous requests returned 404, so WAV export, the second voice and *read aloud with the downloaded voice* silently stopped working for anyone who had not already cached them. They now come from the Forgejo release instead.
- **Install instructions pointed nowhere:** the README offered the Community Store ("once listed") and BRAT via the unavailable GitHub mirror. It now leads with AnySource Sideloader and the Forgejo release.

### Changed

- Shared logic (run state, cached downloads, settings validation, vault paths) now comes from `obsidian-kit` 0.27.0 instead of local copies. Three behaviours change, all of them fixes that no test covered before:
  - **Export folder**: backslashes and repeated slashes in the folder field are now normalised (`Audio\Sub` and `Audio//Sub` both become `Audio/Sub`). The field is free text, so this is visible — previously such a path was passed through unchanged.
  - **Downloads**: a response without a usable `content-length` header no longer counts as size 0, so a complete download is no longer reported as *incomplete*.
  - **Status messages**: once an export has finished or been cancelled, a later error no longer overwrites that outcome — you keep seeing what actually happened.

## [0.3.0] — 2026-08-16

### Added

- **A second downloadable voice: English** (Piper *LJSpeech*, en_US, medium, dataset public domain) next to the German *Thorsten*. A new setting **Voice for export** switches between them; it also applies to reading aloud with the downloaded voice.
- On first start the voice follows Obsidian's display language (English UI → English voice). A choice you have made is never overwritten.

### Changed

- Worker and ONNX runtime are now **shared between voices**: a second voice downloads only its model (≈ 60 MB instead of ≈ 75 MB), the voice list shows what each one still costs, and **Remove** keeps the shared runtime as long as another voice needs it.
- The synthesis worker carries both eSpeak-NG dictionaries (English and German), ≈ 2.8 MB instead of ≈ 2.2 MB; only the one the selected voice needs is loaded at runtime.

## [0.2.0] — 2026-08-16

### Changed

- Factory tempo of the Piper voice is now 0.85× (`length_scale`) for export and for reading aloud with the downloaded voice — chosen by listening test; the *Rate* setting still scales relative to it.

## [0.1.1] — 2026-08-16

### Fixed

- The voice download from the GitHub release failed inside Obsidian (`Failed to fetch`): the renderer's `fetch` is blocked by CORS on GitHub's redirect. Downloads now go through Obsidian's `requestUrl` (per-file timeout 15 min). Progress advances per file rather than per byte, and cancelling takes effect between files.
- Cache keys of the downloaded assets no longer depend on the download URL (version + file name), so a different source (mirror, local server) never hides an existing download.

### Changed

- Settings: the engine row says “Ready · v0.1.0” instead of repeating the size; the decimal separator of sizes follows the UI language.

## [0.1.0] — 2026-08-16

### Added

- Read notes or the current selection aloud with the system voices (`speechSynthesis`): start, pause/resume, stop, voice and rate settings, status bar item, ribbon icon.
- WAV export as an **opt-in**: enable it in the settings, then press *Download* to fetch the German Piper voice (`de_DE-thorsten-medium`) plus its runtime (ONNX Runtime WASM, eSpeak-NG phonemizer) from this repository's GitHub release — nothing is downloaded before that click. Assets are verified against SHA-256 checksums embedded in `main.js`, kept in the browser cache outside the vault, and can be removed again from the settings.
- Output profiles: *phone system* (8 kHz mono 16 bit, e.g. for 3CX mailboxes) or the voice's native 22.05 kHz; target folder, file-name pattern (`{{note}}`, `{{date}}`), optional link insertion; files are never overwritten (`-2`, `-3` suffixes).
- Optionally read aloud with the downloaded voice instead of the system voice.
- Markdown is turned into speech text before synthesis: frontmatter, code blocks, embeds and comments are dropped; links speak their display text; headings, lists, tables and callouts become chunks with natural pauses.
