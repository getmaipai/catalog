import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";

// VOICES-10: builds the `voice-library` package rows from a corpus checkout and a declarative source descriptor.
// A new corpus needs a descriptor (where the clips are, how its labels read, which rows are recommended) and its
// measured data, not a code change here. The descriptor's `labels.parser` names the label reader; `markdown-table`
// is the first one (Voice-Zero's README table). Every row is a `VoiceLibraryEntry` (commons spec 0.1.552), which the
// Home browser reads and nothing else.

export interface AccentGroup { group: string; label: string; short: string; country: string; country_name: string; label_pattern: string; exclude_pattern?: string }
export interface SourceDescriptor {
  id: string; corpus: string; origin: string; origin_commit: string; licence: string; attribution: string; language: string; language_name: string;
  clips: { dir: string; media_type: "audio/flac" | "audio/wav" | "audio/mpeg"; strip_suffix: string };
  labels: { parser: "markdown-table"; file: string; columns: { file: string; accent: string }; multi_file_separator: string; match_cutoff: number; inherit_by_stem_prefix: boolean };
  accent_groups: AccentGroup[];
  accent_check: { min_group_prob: number };
  recommended: string[];
}
export interface Measured {
  file: string; gender: "female" | "male" | "unknown";
  accent_check: { top_label: string; group: string; group_prob: number };
  tone_tags: string[]; duration_s: number; bytes: number; sha256: string;
}
export interface LabelRow { file: string; accent: string }
export interface EntryRow {
  id: string; name: string; detail: string; gender: "woman" | "man" | "neutral"; language: string; language_name: string; country: string | null; country_name: string | null;
  accent: { label: string; verified: boolean }; tone_tags: string[]; recommended?: true;
  source: { id: string; corpus: string; speaker_id: string }; licence: string; attribution: string;
  clip: { address: string; media_type: string; duration_seconds: number; bytes: number }; render: { kind: "clip" };
}

/** The id part of a clip stem: the shared spec allows only a-z, 0-9, dot, underscore and dash, so anything else (an apostrophe in a reader's name) is dropped. The clip file keeps its real name. */
export const idPartOf = (stem: string): string => stem.toLowerCase().replace(/[^a-z0-9_.-]/g, "");

export const stemOf = (file: string, d: Pick<SourceDescriptor, "clips">): string => file.replace(new RegExp(d.clips.strip_suffix), "");

/** Reads the label table: one row per file with the accent text, however many files share a row. */
export function parseLabelTable(markdown: string, d: SourceDescriptor): { fn: string; accent: string }[] {
  const lines = markdown.split(/\r?\n/).filter((line) => line.trimStart().startsWith("|"));
  const header = lines.find((line) => line.includes(d.labels.columns.file) && line.includes(d.labels.columns.accent));
  if (!header) return [];
  const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
  const names = cells(header);
  const fileAt = names.indexOf(d.labels.columns.file), accentAt = names.indexOf(d.labels.columns.accent);
  const rows: { fn: string; accent: string }[] = [];
  for (const line of lines.slice(lines.indexOf(header) + 2)) {
    const c = cells(line);
    if (c.length <= Math.max(fileAt, accentAt)) continue;
    for (const fn of c[fileAt]!.split(d.labels.multi_file_separator)) if (fn.trim()) rows.push({ fn: fn.trim(), accent: c[accentAt]! });
  }
  return rows;
}

function ratio(a: string, b: string): number {
  if (a === b) return 1;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!; prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return 1 - prev[b.length]! / Math.max(a.length, b.length);
}

/** The accent text for each clip stem: exact name, then a near match for a typo in the table, then a sibling's by shared stem prefix. */
export function matchLabels(rows: { fn: string; accent: string }[], stems: string[], d: SourceDescriptor): Map<string, string> {
  const byStem = new Map<string, string>(), used = new Set<string>();
  const rowStem = (fn: string) => stemOf(fn, d);
  for (const row of rows) { const s = rowStem(row.fn); if (stems.includes(s) && !byStem.has(s)) { byStem.set(s, row.accent); used.add(s); } }
  for (const row of rows) {
    const s = rowStem(row.fn);
    if (stems.includes(s)) continue;
    let best: string | null = null, top = d.labels.match_cutoff;
    for (const candidate of stems) { if (used.has(candidate)) continue; const r = ratio(s, candidate); if (r >= top) { top = r; best = candidate; } }
    if (best) { byStem.set(best, row.accent); used.add(best); }
  }
  if (d.labels.inherit_by_stem_prefix) {
    for (const stem of stems) {
      if (byStem.has(stem)) continue;
      const base = stem.replace(/(-[a-z]+|\d+)$/, "");
      const sibling = [...byStem.keys()].find((k) => k === base || k.startsWith(base));
      if (sibling) byStem.set(stem, byStem.get(sibling)!);
    }
  }
  return byStem;
}

export function accentGroupOf(label: string, d: SourceDescriptor): AccentGroup | null {
  const text = label.trim().toLowerCase();
  for (const group of d.accent_groups) {
    if (!new RegExp(group.label_pattern, "i").test(text)) continue;
    if (group.exclude_pattern && new RegExp(group.exclude_pattern, "i").test(text)) continue;
    return group;
  }
  return null;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A name from gender, accent and tone only. Unique inside the list by a number, never by anything that points at a person or a file. */
export function friendlyName(parts: { tones: string[]; accentShort: string | null; gender: "woman" | "man" | "neutral" }): string {
  const tones = parts.tones.map((tone, i) => (i === 0 ? capital(tone) : tone)).join(", ") || "Plain";
  const noun = parts.gender === "neutral" ? "voice" : parts.gender;
  return `${tones} - ${parts.accentShort ? `${parts.accentShort} ` : ""}${noun}`;
}

export function buildEntries(d: SourceDescriptor, labelRows: { fn: string; accent: string }[], measured: Record<string, Measured>): EntryRow[] {
  const stems = Object.keys(measured).sort();
  const labels = matchLabels(labelRows, stems, d);
  const drafts = stems.map((stem) => {
    const m = measured[stem]!;
    const label = labels.get(stem) ?? "";
    const group = accentGroupOf(label, d);
    const verified = group !== null && m.accent_check.group === group.group && m.accent_check.group_prob >= d.accent_check.min_group_prob;
    const gender = m.gender === "female" ? "woman" : m.gender === "male" ? "man" : "neutral";
    const labelText = group ? group.label : (label.split(",")[0] ?? "").replace(/\s*\(.*$/, "").replace(/[?]/g, "").trim() || "Other";
    return { stem, m, group, verified, gender: gender as EntryRow["gender"], labelText };
  });
  const counts = new Map<string, number>();
  return drafts.map(({ stem, m, group, verified, gender, labelText }) => {
    const base = friendlyName({ tones: m.tone_tags, accentShort: verified && group ? group.short : null, gender });
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    const entry: EntryRow = {
      id: `${d.id}/${idPartOf(stem)}`, name: n === 1 ? base : `${base} ${n}`,
      detail: `${capital(gender === "neutral" ? "voice" : gender)}, ${verified && group ? group.country_name : "accent unverified"}`,
      gender, language: d.language, language_name: d.language_name,
      country: group ? group.country : null, country_name: group ? group.country_name : null,
      accent: { label: labelText, verified },
      tone_tags: m.tone_tags,
      source: { id: d.id, corpus: d.corpus, speaker_id: stem },
      licence: d.licence, attribution: d.attribution,
      clip: { address: `clips/${stem}.${d.clips.media_type === "audio/flac" ? "flac" : d.clips.media_type === "audio/mpeg" ? "mp3" : "wav"}`, media_type: d.clips.media_type, duration_seconds: m.duration_s, bytes: m.bytes },
      render: { kind: "clip" },
    };
    if (d.recommended.includes(stem)) entry.recommended = true;
    return entry;
  });
}

/** Writes `voices.json` and the clips into the package directory from a corpus checkout. */
export function buildPackage(opts: { descriptor: SourceDescriptor; rawDir: string; measured: Record<string, Measured>; outDir: string }): EntryRow[] {
  const { descriptor: d, rawDir, measured, outDir } = opts;
  const readme = readFileSync(join(rawDir, d.labels.file), "utf-8");
  const clipDir = join(rawDir, d.clips.dir);
  const onDisk = new Set(readdirSync(clipDir));
  const entries = buildEntries(d, parseLabelTable(readme, d), measured);
  rmSync(join(outDir, "clips"), { recursive: true, force: true });
  mkdirSync(join(outDir, "clips"), { recursive: true });
  for (const entry of entries) {
    const stem = entry.source.speaker_id;
    const file = measured[stem]!.file;
    if (!onDisk.has(file)) throw new Error(`clip ${file} is not in ${clipDir}`);
    const sha = createHash("sha256").update(readFileSync(join(clipDir, file))).digest("hex");
    if (sha !== measured[stem]!.sha256) throw new Error(`clip ${file} changed since it was measured (sha256 differs)`);
    copyFileSync(join(clipDir, file), join(outDir, entry.clip.address));
  }
  writeFileSync(join(outDir, "voices.json"), JSON.stringify({ source: { id: d.id, corpus: d.corpus, origin: d.origin, origin_commit: d.origin_commit, licence: d.licence }, voices: entries }, null, 2) + "\n");
  return entries;
}

if (import.meta.main) {
  const [descriptorPath, rawDir, outDir] = process.argv.slice(2);
  if (!descriptorPath || !rawDir || !outDir) { console.error("usage: bun run src/voice-library.ts <source.json> <corpus checkout dir> <package dir>"); process.exit(2); }
  const descriptor = JSON.parse(readFileSync(descriptorPath, "utf-8")) as SourceDescriptor;
  const measuredPath = join(descriptorPath, "..", "measured.json");
  if (!existsSync(measuredPath)) { console.error(`missing ${measuredPath}`); process.exit(2); }
  const entries = buildPackage({ descriptor, rawDir, measured: JSON.parse(readFileSync(measuredPath, "utf-8")), outDir });
  console.log(`${entries.length} voices written to ${outDir}; ${entries.filter((e) => !e.accent.verified).length} accent unverified`);
}
