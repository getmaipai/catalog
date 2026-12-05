import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, normalize } from "node:path";

// VOICES-05: the checks a voice package passes before it reaches the catalog. Every voice in `voices.json` names an
// SPDX licence that allows commercial use and derivatives, carries attribution where the licence asks for credit, and,
// when it is a named real person's voice, ships the person's consent file inside the package.
const COMMERCIAL_OK = new Set(["CC0-1.0", "CC-BY-4.0", "CC-BY-3.0", "Apache-2.0", "MIT", "BSD-3-Clause", "BSD-2-Clause", "ISC", "Unlicense", "0BSD", "MPL-2.0", "AGPL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later"]);
const NEEDS_CREDIT = (licence: string): boolean => licence.startsWith("CC-BY") || ["Apache-2.0", "MIT", "BSD-3-Clause", "BSD-2-Clause", "ISC", "MPL-2.0"].includes(licence);

interface VoiceRow { id?: unknown; licence?: unknown; attribution?: unknown; person?: unknown }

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
  return { ok: errors.length === 0, errors };
}
