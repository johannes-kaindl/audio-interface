# Security Policy

## Supported Versions

Security updates are provided for the most recently released version of Audio Interface. Older versions do not receive backported fixes; please update to the latest release.

## Reporting a Vulnerability

Please do **not** report security vulnerabilities through public issues. Report them privately by email to **code@jkaindl.de** (PGP-encrypted mail is welcome). You will receive a prompt acknowledgement and updates as the fix progresses.

## Data Handling / Scope

Audio Interface works on your device and has no account and no telemetry. These are the points where audio or text can leave the plugin:

- **One download, after your click.** The voice for WAV export and its runtime come from this repository's release on `git.jkaindl.de`. Every file is checked against a SHA-256 checksum built into the plugin before it is used. The files are kept in the app's cache storage, not in your vault, and can be removed in the settings.
- **Transcription and live dictation talk only to your own machine.** The plugin accepts only an address on this device (`127.0.0.1`, `localhost`, `[::1]`) for the companion service. Both are off by default. The security of that service is outside this plugin.
- **The Apple Shortcut path is the other way out, and you choose it.** With an Apple Shortcut, the plugin hands the audio file or the text to the Shortcuts app. What happens to it there is decided by the Shortcut you installed.
- **The microphone is opened only for live dictation,** after you start it, and only on the desktop.
- **Reading aloud uses the voices of your operating system** or the downloaded voice. The downloaded voice runs on your device; whether a system voice works offline is decided by the operating system.
- **Writes to the vault:** WAV files, spoken-word files from the Shortcut and transcript notes, each as a new file. Recognised or transcribed text is inserted into a note only when you ask for it.
- **Other installed plugins can use the plugin API** to have a file transcribed, if transcription is switched on, or to have a text saved as a spoken-word file, if the downloaded voice or the Shortcut for it is set up. It takes the way you chose here.

If you have questions about the plugin's data handling beyond what is described here, the same private contact applies.
