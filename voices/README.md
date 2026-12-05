# voices/

One directory per voice package: engine tags (kokoro, piper) and licence. See [docs/PACKAGES.md](https://github.com/getmaipai/.github/blob/main/docs/PACKAGES.md)
in `.github` for the manifest format. First package: `starter-voices`;
see `../docs/dev.md` for the step-0 status.

Every voice package has a `voices.json` with one row per voice: `id`, `licence` (an SPDX id that allows commercial use and derivatives; no NC or ND), `attribution` (required for CC-BY, MIT, Apache and similar), and `person` (`null`, or `{ "name", "consent_file" }` with the consent file inside the package). `bun run check` in `tools/` rejects a package that breaks these.
