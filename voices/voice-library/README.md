# Voice library

154 short voice clips you can listen to in Home and pick from, so you don't have to record anyone. Each voice has a plain name such as "Warm, calm - US woman", plus its accent and tone. No voice carries a person's name.

## Use it

1. In Home, open **Settings**, then **AI and models**, and install **Voice library**.
2. Open **Voices**, press **+ Add voice**, and stay on the **Download** tab.
3. Press **Play** on a voice. Narrow the list with the gender, country and tone buttons.
4. Press **Add** on the one you like. Home copies its clip into your own voice list.

You'll know it worked when the voice shows up in the Voices list with the name you saw.

## Where the clips come from

The clips are from [Voice-Zero](https://github.com/OwenTyme/voice-zero), recordings of volunteer readers from LibriVox, released as CC0 (public domain). Home's attribution view shows the collection and the clip's id for each voice.

Gender and tone come from measuring each clip (pitch, pace, brightness). Accent starts with Voice-Zero's own label, and an accent-check model confirms it. When the two disagree or the check is unsure, the voice stays and is marked "accent unverified". The README of Voice-Zero warns that its accent labels are often guesses.

## For tinkerers

`voices.json` holds one `VoiceLibraryEntry` row per clip (commons `spec` 0.1.552). The rows are built, not written by hand: `bun run src/voice-library.ts tools/voice-sources/voice-zero/source.json <corpus checkout> voices/voice-library` in `tools/`. A new corpus needs a descriptor and a measured file in `tools/voice-sources/`, not a change to Home. Which voices carry the Recommended tag is the `recommended` list in the descriptor.
