import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { voiceCheck } from "./voices";

export const ACCEPTED_LICENCES: ReadonlySet<string> = new Set([
  "AGPL-3.0",
  "AGPL-3.0-only",
  "AGPL-3.0-or-later",
  "GPL-3.0",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "LGPL-3.0",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "MPL-2.0",
  "0BSD",
  "Unlicense",
  "CC0-1.0",
  "CC-BY-4.0",
]);

export function licenceCheck(dir: string): { ok: boolean; errors: string[] } {
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) return { ok: false, errors: ["no readable manifest.json"] };

  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
  } catch {
    return { ok: false, errors: ["no readable manifest.json"] };
  }

  const license = typeof manifest === "object" && manifest !== null
    ? (manifest as { license?: unknown }).license
    : undefined;
  const errors: string[] = [];
  if (license === undefined) {
    errors.push("manifest.json has no license field");
  } else if (typeof license !== "string" || !ACCEPTED_LICENCES.has(license)) {
    const value = String(license);
    errors.push(`licence ${value} is not an accepted AGPL-3.0-compatible SPDX id`);
  } else if (!license.startsWith("AGPL-3.0") && !["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "LICENCE.md", "LICENCE.txt", "COPYING"].some((name) => existsSync(join(dir, name)))) {
    errors.push(`${license} package needs its LICENSE file beside manifest.json`);
  }
  errors.push(...voiceCheck(dir).errors);
  return { ok: errors.length === 0, errors };
}
