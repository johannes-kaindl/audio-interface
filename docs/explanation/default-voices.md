---
plugin: audio-interface
bereich: explanation
summary: "The downloadable export voices are LJSpeech (English) and Thorsten (German), both Piper voices in medium quality."
---

# Why these two voices

The downloadable export voices are *LJSpeech* (English) and *Thorsten* (German), both Piper voices in medium quality. They were picked by listening to short samples rendered with the same pipeline the plugin uses, within one hard limit: the licence.

## The licence comes first

The plugin ships the voice files with its releases, so a default has to be free to redistribute and to use commercially. That admits voices whose training data is public domain or CC0, such as LJSpeech and Thorsten. Voices under a non-commercial licence, a licence that requires attribution, or a licence that is only given as "see this link" were left out, even where they sounded good. Check the licence of the dataset, not only of the model file, before adding a voice.

## Speed

Thorsten at its own speed sounds sleepy for reading notes, so the plugin renders it slightly faster (Piper `length_scale` 0.85). The setting changes no download. LJSpeech is used at its own speed.

## English dictionaries

Piper voices for US English declare two different eSpeak languages (`en` or `en-us`). The worker therefore loads the `en-all` language pack rather than `en-us`, so that a later voice of either kind can be added without a failing voice switch.
