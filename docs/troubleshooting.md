---
plugin: audio-interface
bereich: how-to
summary: "Each entry starts with what you see — the wording is the plugin's own English text (a German Obsidian shows the German equivalents) — then the cause and what to do."
---

# Troubleshooting

Each entry starts with what you see — the wording is the plugin's own English text (a German Obsidian shows the German equivalents) — then the cause and what to do. If yours is not here, see [Getting help](#getting-help).

## Open a Markdown note first

> Open a Markdown note first.

**Cause:** no Markdown note is active — a canvas, an image or an empty tab has the focus.

**Fix:** click into the note and run the command again.

## Select some text first

> Select some text first.

**Cause:** you ran **Read selection aloud** or **Export selection as WAV** without a selection.

**Fix:** select the passage, or use **Read note aloud** / **Export note as WAV** for the whole note.

## Nothing to read

> Nothing to read — the note has no spoken text.

**Cause:** after frontmatter, code blocks, images, embeds and comments are removed, nothing is left to speak.

**Fix:** check that the note has ordinary text; a note that only embeds other notes has none of its own.

## No system voices found

> No system voices found — install one in your operating system.

**Cause:** reading aloud uses the voices of your operating system, and none is installed or visible to Obsidian. If only non-German voices exist, *Automatic* has no German voice to pick.

**Fix:** install a voice in the operating system (macOS: *System Settings → Accessibility → Spoken Content → System voice*), restart Obsidian, and pick it under **Voice**. Or use the downloaded voice: switch on **Read aloud with the downloaded voice**.

## Reading aloud failed

> Reading aloud failed: …

**Cause:** the speech engine reported an error; the text after the colon says which.

**Fix:** try another system voice under **Voice**. If it persists, restart Obsidian and include the message when you [ask for help](#getting-help).

## The link was not inserted

> The WAV file is saved, but the link was not inserted: the note is no longer open.

**Cause:** **Insert link into note** is on, and while the export was running you switched to another note in the same tab. The link would have landed in the wrong note.

**Fix:** open the original note and add `![[file.wav]]` yourself; the file name is in the **WAV saved** notice.

## The export commands are missing

**Cause:** **Export note as WAV** and **Export selection as WAV** appear in the command palette only when export is enabled, the voice is downloaded and ready, a Markdown note is open and no export is running already. The voice condition is on purpose: a listed command that always fails would be worse.

**Fix:** *Settings* → *Audio Interface* → switch on **Enable WAV export**, then press **Download** and wait for **Ready**.

## The downloadable voice is not ready

> The downloadable voice is not ready — check the plugin settings.

**Cause:** you started an export, or reading with the downloaded voice, while the voice is missing, still downloading or unusable.

**Fix:** open the voice row in the settings. It says what to do: **Download**, *Partially downloaded — resume*, or the reason after *Unavailable: …*.

## Unavailable / download stops

> Unavailable: …

> Partially downloaded — resume

**Cause:** the download was interrupted (network, sleep, a closed window), or a file did not match its built-in checksum — in that case the voice is disabled and the message names the file. The files come from this repository's release on the maintainer's Forgejo server; if that server is not reachable, the download cannot start.

**Fix:** press **Retry** or **Download** again — partial downloads resume where they stopped. If the checksum message persists, press **Remove** and download again; if it still persists, [open an issue](#getting-help) with the file name from the message.

## Export failed

> Export failed: …

**Cause:** synthesis or writing the file failed; the text after the colon says which. Frequent reasons: the target folder cannot be created, or the voice was removed during the run.

**Fix:** check **Export folder** (or leave it empty to save next to the note) and that the voice row shows **Ready**, then try again.

## Export cancelled

> Export cancelled.

**Cause:** you ran **Stop reading / cancel export or download** or clicked the status bar item while the export was running.

**Fix:** none needed; run **Export note as WAV** again. Files that already exist are never overwritten — a new one gets `-2`, `-3` and so on.

## The transcription program is not answering

> The transcription program on this computer is not answering. Start it, or check its address in the plugin settings.

**Cause:** **Turn audio files into text** is on, but nothing listens at **Address of the program** (default `http://127.0.0.1:8765`). The plugin never starts or installs the program itself.

**Fix:** start the companion program ([audio-ui](https://git.jkaindl.de/jkaindl/audio-ui)) on this computer, or correct the address. Only addresses on this computer (`127.0.0.1`, `localhost`, `[::1]`) are accepted; anything else falls back to the default.

> The transcription program is running but not ready yet: …

**Cause:** the program is up but still loading its speech model.

**Fix:** wait a moment and try **Transcribe audio** again.

> Transcription failed: …

**Fix:** the text after the colon names the reason; try the file again and include the message when you [ask for help](#getting-help).

## The "Transcribe audio" entry is missing

**Cause:** the entry appears in the context menu of audio files only when **Turn audio files into text** is switched on; it is off by default.

**Fix:** *Settings* → *Audio Interface* → **Transcribe (speech to text)** → switch it on, then right-click the audio file.

## The shortcut does not answer

> Transcription failed: keine Antwort innerhalb von … ms / no response within … ms

> Could not generate the spoken-word file: no response within … ms

**Cause:** the shortcut was deleted, renamed, or is stuck — a broken shortcut never reports an error back to Obsidian (Apple limitation), so the plugin can only wait and give up after the timeout.

**Fix:** open the Shortcuts app and confirm the shortcut still exists under the exact name configured in the plugin settings. See [Set up the Apple Shortcut](apple-shortcuts.md) to reinstall it.

## Could not generate the spoken-word file

> Could not generate the spoken-word file: …

**Cause:** the shortcut ran but reported an error, was cancelled, or Obsidian could not find the resulting audio file in the vault after the shortcut finished.

**Fix:** try again; if it persists, run the shortcut manually in the Shortcuts app with the same text to see what it reports.

## Save note/selection as spoken-word file is missing

**Cause:** the commands appear only when **Enable spoken-word file via Shortcut** is switched on; it is off by default.

**Fix:** *Settings* → *Audio Interface* → **Spoken-word file (Apple Shortcut)** → switch it on. See [Set up the Apple Shortcut](apple-shortcuts.md).

## Audio Interface does not start

> Audio Interface has not started, because its settings file cannot be read (…).

**Cause:** the plugin's `data.json` is damaged, only half synced or held by another program. Until it can be read, the commands, the ribbon icon, the sidebar and the settings are missing. The settings file stays as it is. If you closed the notice, **Audio Interface: Check settings file** in the command palette shows it again.

**Fix:** if a sync is still running or another program is using the file, let it finish. Otherwise restore the file from a backup or from the version history of Obsidian Sync. Audio Interface then starts by itself.

If there is no good version, press **Start over with default settings** in the notice. All settings go back to their defaults, your notes and audio files are not touched. Your synced devices get the new settings too. The damaged file stays in the plugin folder as `data-unreadable-….json`. Delete it when you no longer need it.

## Getting help

Still stuck? [Open an issue](https://github.com/johannes-kaindl/audio-interface/issues) with your Obsidian version, the plugin version (*Settings* → *Community plugins*), your operating system and what you expected to happen.
