import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { licenceCheck } from "../src/licence";
import { voiceCheck } from "../src/voices";

function pack(voices: unknown, files: Record<string, string> = {}, kind = "voice"): string {
  const dir = mkdtempSync(join(tmpdir(), "maipai-catalog-voices-test-"));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ kind, license: "AGPL-3.0" }));
  if (voices !== undefined) writeFileSync(join(dir, "voices.json"), JSON.stringify({ voices }));
  for (const [name, content] of Object.entries(files)) { mkdirSync(join(dir, name, ".."), { recursive: true }); writeFileSync(join(dir, name), content); }
  return dir;
}
const errorsOf = (voices: unknown, files: Record<string, string> = {}) => {
  const dir = pack(voices, files);
  try { return voiceCheck(dir).errors; } finally { rmSync(dir, { recursive: true, force: true }); }
};
const good = { id: "starter-warm", licence: "CC0-1.0", attribution: "Anonymous donation", person: null };

describe("voice package check (VOICES-05)", () => {
  test("a clean voice passes", () => { expect(errorsOf([good])).toEqual([]); });
  test("a non-commercial or no-derivatives licence is rejected", () => {
    expect(errorsOf([{ ...good, licence: "CC-BY-NC-4.0" }])[0]).toContain("not allowed for a commercial product");
    expect(errorsOf([{ ...good, licence: "CC-BY-ND-4.0" }])[0]).toContain("not allowed for a commercial product");
    expect(errorsOf([{ ...good, licence: "Proprietary" }])[0]).toContain("not an accepted");
  });
  test("a licence that needs credit rejects a voice with no attribution", () => {
    expect(errorsOf([{ ...good, licence: "CC-BY-4.0", attribution: "" }])[0]).toContain("attribution");
    expect(errorsOf([{ ...good, licence: "CC-BY-4.0", attribution: "Recorded by a volunteer, CC-BY-4.0" }])).toEqual([]);
  });
  test("a voice that names a real person needs its consent file in the package", () => {
    const named = { ...good, person: { name: "A Reader", consent_file: "consent/a-reader.txt" } };
    expect(errorsOf([named])[0]).toContain("consent");
    expect(errorsOf([named], { "consent/a-reader.txt": "I agree." })).toEqual([]);
    expect(errorsOf([{ ...good, person: { name: "A Reader" } }])[0]).toContain("consent");
  });
  test("a consent file outside the package is rejected", () => {
    expect(errorsOf([{ ...good, person: { name: "A Reader", consent_file: "../x.txt" } }])[0]).toContain("consent");
  });
  test("a voice package without voices.json fails, and other kinds are not checked", () => {
    expect(errorsOf(undefined)[0]).toContain("voices.json");
    const dir = pack(undefined, {}, "plugin");
    try { expect(voiceCheck(dir).errors).toEqual([]); } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test("the package licence check runs it", () => {
    const dir = pack([{ ...good, licence: "CC-BY-NC-4.0" }]);
    try { expect(licenceCheck(dir).ok).toBe(false); } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
