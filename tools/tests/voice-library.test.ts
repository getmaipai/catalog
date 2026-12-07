import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildEntries, buildPackage, friendlyName, matchLabels, parseLabelTable, type Measured, type SourceDescriptor } from "../src/voice-library";
import { voiceCheck } from "../src/voices";

const descriptor = JSON.parse(readFileSync(join(import.meta.dir, "..", "voice-sources", "voice-zero", "source.json"), "utf-8")) as SourceDescriptor;
const packageDir = join(import.meta.dir, "..", "..", "voices", "voice-library");
const readme = [
  "| Name or Username  | File Name | Accent | Source |",
  "| ------------ | --------- | ------ | ------ |",
  "| [Reader One](https://example.com/1) | reader_one.flac.flac | American | [Book, Track 1](https://example.com/b) |",
  "| [Reader Two](https://example.com/2) | reader_two.flac<br/>reader_two_b.flac | English, Received Pronunciation | [Book, Track 2](https://example.com/b) |",
  "| [Reader Three](https://example.com/3) | reader_thre.flac | Australian | [Book, Track 3](https://example.com/b) |",
].join("\n");
const measure = (over: Partial<Measured>): Measured => ({ file: "x.flac", gender: "female", accent_check: { top_label: "us", group: "us", group_prob: 0.9 }, tone_tags: ["warm", "calm"], duration_s: 9, bytes: 1000, sha256: "0".repeat(64), ...over });

describe("voice library build (VOICES-10)", () => {
  test("the label table gives one row per file, two files in one row included", () => {
    expect(parseLabelTable(readme, descriptor).map((r) => r.fn)).toEqual(["reader_one.flac.flac", "reader_two.flac", "reader_two_b.flac", "reader_thre.flac"]);
  });
  test("a doubled extension, a typo in the table and a clip with no row all find a label", () => {
    const labels = matchLabels(parseLabelTable(readme, descriptor), ["reader_one", "reader_two", "reader_two_b", "reader_three", "reader_two-extra"], descriptor);
    expect(labels.get("reader_one")).toBe("American");
    expect(labels.get("reader_three")).toBe("Australian");
    expect(labels.get("reader_two-extra")).toBe("English, Received Pronunciation");
  });
  test("a verified accent shows in the name; an unverified one never claims a country in the name", () => {
    const entries = buildEntries(descriptor, parseLabelTable(readme, descriptor), {
      reader_one: measure({}),
      reader_two: measure({ accent_check: { top_label: "us", group: "us", group_prob: 0.95 }, tone_tags: ["deep"] }),
      reader_thre: measure({ accent_check: { top_label: "england", group: "british", group_prob: 0.9 }, tone_tags: ["bright"] }),
    });
    const byStem = Object.fromEntries(entries.map((e) => [e.source.speaker_id, e]));
    expect(byStem.reader_one!.name).toBe("Warm, calm - US woman");
    expect(byStem.reader_one!.accent).toEqual({ label: "American", verified: true });
    // The table says British, the check says US: the voice stays, marked unverified.
    expect(byStem.reader_two!.accent.verified).toBe(false);
    expect(byStem.reader_two!.name).toBe("Deep - woman");
    expect(byStem.reader_two!.detail).toBe("Woman, accent unverified");
    // Australian is no group in this descriptor: kept, unverified, no country.
    expect(byStem.reader_thre!.country).toBeNull();
    expect(byStem.reader_thre!.accent.label).toBe("Australian");
  });
  test("names are unique by a number and a recommended id is flagged", () => {
    const entries = buildEntries({ ...descriptor, recommended: ["a"] }, [], { a: measure({}), b: measure({}) });
    expect(entries.map((e) => e.name)).toEqual(["Warm, calm - woman", "Warm, calm - woman 2"]);
    expect(entries[0]!.recommended).toBe(true);
    expect(entries[1]!.recommended).toBeUndefined();
  });
  test("a clip stem with an apostrophe gets a valid id and keeps its real file name", () => {
    const entries = buildEntries(descriptor, [], { "reader_o'one": measure({}) });
    expect(entries[0]!.id).toBe(`${descriptor.id}/reader_oone`);
    expect(entries[0]!.id).toMatch(/^[a-z0-9][a-z0-9_.-]{0,40}\/[a-z0-9][a-z0-9_.-]{0,80}$/);
    expect(entries[0]!.source.speaker_id).toBe("reader_o'one");
    expect(entries[0]!.clip.address).toBe("clips/reader_o'one.flac");
  });
  test("a name is built from tone, accent and gender only", () => {
    expect(friendlyName({ tones: ["bright"], accentShort: "UK", gender: "man" })).toBe("Bright - UK man");
    expect(friendlyName({ tones: [], accentShort: null, gender: "neutral" })).toBe("Plain - voice");
  });
  test("a clip that changed since it was measured stops the build", () => {
    const raw = mkdtempSync(join(tmpdir(), "voice-lib-raw-")), out = mkdtempSync(join(tmpdir(), "voice-lib-out-"));
    try {
      mkdirSync(join(raw, "voices"));
      writeFileSync(join(raw, "voices", "README.md"), readme);
      writeFileSync(join(raw, "voices", "reader_one.flac"), "not the measured bytes");
      expect(() => buildPackage({ descriptor, rawDir: raw, measured: { reader_one: measure({ file: "reader_one.flac" }) }, outDir: out })).toThrow("changed since it was measured");
    } finally { rmSync(raw, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); }
  });
});

describe("the shipped voice-library package", () => {
  const voices = JSON.parse(readFileSync(join(packageDir, "voices.json"), "utf-8")).voices as ReturnType<typeof buildEntries>;
  test("passes the voice package check", () => { expect(voiceCheck(packageDir).errors).toEqual([]); });
  test("has every Voice-Zero clip, each licensed CC0 with a clip file in the package", () => {
    expect(voices.length).toBe(154);
    for (const v of voices) { expect(v.licence).toBe("CC0-1.0"); expect(existsSync(join(packageDir, v.clip.address))).toBe(true); }
  });
  test("names are unique and never a file id or a speaker id part", () => {
    expect(new Set(voices.map((v) => v.name)).size).toBe(voices.length);
    for (const v of voices) expect(v.name).toMatch(/^[A-Z][a-z]+(, [a-z]+)* - ((US|UK) )?(woman|man|voice)( \d+)?$/);
  });
  test("the four recommended voices are the owner's provisional pick", () => {
    expect(voices.filter((v) => v.recommended).map((v) => v.source.speaker_id).sort()).toEqual(["bill_mosley", "jolie_odell", "ruth_golding", "simon_evers"]);
  });
  test("an accent that the check could not confirm is marked, not dropped", () => {
    expect(voices.filter((v) => !v.accent.verified).length).toBe(31);
  });
  test("the check rejects a repeated name, a name that points at the speaker and a missing clip", () => {
    const dir = mkdtempSync(join(tmpdir(), "voice-lib-check-"));
    try {
      writeFileSync(join(dir, "manifest.json"), JSON.stringify({ kind: "voice", license: "AGPL-3.0" }));
      mkdirSync(join(dir, "clips"));
      writeFileSync(join(dir, "clips", "a.flac"), "x");
      const row = (id: string, name: string, address: string, speaker = "some_reader") => ({ id, name, licence: "CC0-1.0", attribution: "x", source: { speaker_id: speaker }, accent: { verified: true }, tone_tags: ["warm"], clip: { address, bytes: 1 } });
      writeFileSync(join(dir, "voices.json"), JSON.stringify({ voices: [row("s/a", "Warm - US woman", "clips/a.flac"), row("s/b", "warm - us woman", "clips/a.flac"), row("s/c", "Reader - US woman", "clips/a.flac"), row("s/d", "Calm - US man", "clips/none.flac"), row("s/o'e", "Soft - US man", "clips/a.flac")] }));
      const errors = voiceCheck(dir).errors.join("\n");
      expect(errors).toContain("used twice");
      expect(errors).toContain("repeats a part of the speaker id");
      expect(errors).toContain("not a file inside the package");
      expect(errors).toContain("the hub will not list it");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
