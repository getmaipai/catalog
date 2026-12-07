# voices/

One directory per voice package: engine tags (kokoro, piper) and licence. See [docs/PACKAGES.md](https://github.com/getmaipai/.github/blob/main/docs/PACKAGES.md)
in `.github` for the manifest format. Packages: `starter-voices` (see `../docs/dev.md` for the step-0 status) and `voice-library`, about 150 real clips to browse in Home.

Every voice package has a `voices.json` with one row per voice: `id`, `licence` (an SPDX id that allows commercial use and derivatives; no NC or ND), `attribution` (required for CC-BY, MIT, Apache and similar), and `person` (`null`, or `{ "name", "consent_file" }` with the consent file inside the package). `bun run check` in `tools/` rejects a package that breaks these.

A package whose rows carry a `clip` is a browsable voice library (VOICES-10). Each row is a `VoiceLibraryEntry` from commons `spec`: a plain `name` built from gender, accent and tone (unique, never a file id or a person), `accent` with a `verified` flag, `tone_tags`, `source`, `licence`, `attribution`, a `clip.address` that must be a file inside the package, and `render`. The check rejects a repeated name, a name that repeats part of the speaker id, a missing clip and a clip whose size differs from the row. Rows are built by `tools/src/voice-library.ts` from a source descriptor in `tools/voice-sources/<corpus>/` (where the clips are, how the label table reads, which rows are recommended) and that corpus's measured file; a new corpus adds a descriptor, not code in Home.
