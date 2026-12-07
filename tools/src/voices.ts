import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, normalize } from "node:path";

// VOICES-05: the checks a voice package passes before it reaches the catalog. Every voice in `voices.json` names an
// SPDX licence that allows commercial use and derivatives, carries attribution where the licence asks for credit, and,
// when it is a named real person's voice, ships the person's consent file inside the package.
const COMMERCIAL_OK = new Set(["CC0-1.0", "CC-BY-4.0", "CC-BY-3.0", "Apache-2.0", "MIT", "BSD-3-Clause", "BSD-2-Clause", "ISC", "Unlicense", "0BSD", "MPL-2.0", "AGPL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later"]);
const NEEDS_CREDIT = (licence: string): boolean => licence.startsWith("CC-BY") || ["Apache-2.0", "MIT", "BSD-3-Clause", "BSD-2-Clause", "ISC", "MPL-2.0"].includes(licence);

interface VoiceRow { id?: unknown; licence?: unknown; attribution?: unknown; person?: unknown; name?: unknown; clip?: { address?: unknown; bytes?: unknown }; source?: { speaker_id?: unknown }; tone_tags?: unknown; accent?: { verified?: unknown } }

// VOICES-10: a package row with a clip is a browsable `VoiceLibraryEntry`. Names are unique and never point at a file or a person,
// every clip is a real file inside the package, and the accent flag is a plain true or false.
function libraryRowErrors(dir: string, rows: VoiceRow[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  for (const row of rows) {
    if (!row.clip) continue;
    const id = String(row.id ?? "(no id)");
    const name = typeof row.name === "string" ? row.name : "";
    if (!name) errors.push(`voice ${id}: a browsable voice needs a plain name`);
    else {
      if (names.has(name.toLowerCase())) errors.push(`voice ${id}: the name "${name}" is used twice; names are unique in a library`);
      names.add(name.toLowerCase());
      if (/[_/\\]|\.(flac|wav|mp3)\b/i.test(name)) errors.push(`voice ${id}: the name "${name}" looks like a file id; build it from gender, accent and tone`);
      const speaker = typeof row.source?.speaker_id === "string" ? row.source.speaker_id : "";
      for (const token of speaker.toLowerCase().split(/[^a-z]+/).filter((t) => t.length >= 3)) {
        if (new RegExp(`\\b${token}\\b`, "i").test(name)) errors.push(`voice ${id}: the name "${name}" repeats a part of the speaker id; a name never points at a person`);
      }
    }
    // The hub lists a row only when its id fits the shared spec (VoiceLibraryEntry.id); a row that does not would be dropped there without a word.
    if (!/^[a-z0-9][a-z0-9_.-]{0,40}\/[a-z0-9][a-z0-9_.-]{0,80}$/.test(id)) errors.push(`voice ${id}: the id must be <source>/<name> using only a-z, 0-9, dot, underscore and dash, or the hub will not list it`);
    const address = typeof row.clip.address === "string" ? row.clip.address : "";
    const inside = address !== "" && !isAbsolute(address) && !normalize(address).startsWith("..");
    const file = inside ? join(dir, address) : "";
    if (!inside || !existsSync(file)) errors.push(`voice ${id}: its clip (${address || "no address"}) is not a file inside the package`);
    else if (typeof row.clip.bytes === "number" && statSync(file).size !== row.clip.bytes) errors.push(`voice ${id}: its clip is ${statSync(file).size} bytes but the row says ${row.clip.bytes}`);
    if (typeof row.accent?.verified !== "boolean") errors.push(`voice ${id}: accent.verified must be true or false`);
    const tones = Array.isArray(row.tone_tags) ? row.tone_tags : null;
    if (!tones || new Set(tones).size !== tones.length || tones.some((tone) => typeof tone !== "string" || !/^[a-z][a-z-]{1,23}$/.test(tone))) errors.push(`voice ${id}: tone_tags must be a list of plain lower-case words with no repeats`);
  }
  return errors;
}

export function voiceCheck(dir: string): { ok: boolean; errors: string[] } {
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) return { ok: true, errors: [] };
  let kind: unknown;
  try { kind = (JSON.parse(readFileSync(manifestPath, "utf-8")) as { kind?: unknown }).kind; } catch { return { ok: true, errors: [] }; }
  if (kind !== "voice") return { ok: true, errors: [] };
  const path = join(dir, "voices.json");
  if (!existsSync(path)) return { ok: false, errors: ["a voice package needs voices.json listing each voice with its licence, attribution and person"] };
  let rows: VoiceRow[];
  try { rows = (JSON.parse(readFileSync(path, "utf-8")) as { voices?: VoiceRow[] }).voices ?? []; } catch { return { ok: false, errors: ["voices.json is not valid JSON"] }; }
  const errors: string[] = [];
  for (const row of rows) {
    const id = String(row.id ?? "(no id)");
    const licence = typeof row.licence === "string" ? row.licence : "";
    if (/(^|-)(NC|ND)(-|$)/.test(licence)) errors.push(`voice ${id}: licence ${licence} is not allowed for a commercial product (no non-commercial or no-derivatives licences)`);
    else if (!COMMERCIAL_OK.has(licence)) errors.push(`voice ${id}: licence "${licence}" is not an accepted SPDX id for voices`);
    else if (NEEDS_CREDIT(licence) && !(typeof row.attribution === "string" && row.attribution.trim())) errors.push(`voice ${id}: ${licence} needs an attribution line`);
    const person = row.person;
    if (person !== null && person !== undefined) {
      const named = person as { name?: unknown; consent_file?: unknown };
      const file = typeof named.consent_file === "string" ? named.consent_file : "";
      const inside = file !== "" && !isAbsolute(file) && !normalize(file).startsWith("..");
      if (!inside || !existsSync(join(dir, file))) errors.push(`voice ${id}: a voice of a named person needs a consent file inside the package (consent_file)`);
    }
  }
  errors.push(...libraryRowErrors(dir, rows));
  return { ok: errors.length === 0, errors };
}
