import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { signBytes, verifyBytes, keyId, publicKeyPemOf } from "../src/sign";
import { initReleaseSigners, loadReleaseSigners } from "../src/release-signers";

// A fake `security` backed by a directory: find-generic-password -s S -w prints
// the item; `-i` reads "add-generic-password -s S -a A -w HEX" on stdin.
let work: string;
const savedBin = process.env.MAIPAI_SECURITY_BIN;
function fakeSecurity(dir: string): string {
  const path = join(dir, "security");
  writeFileSync(path, `#!/usr/bin/env bash
store="${dir}/items"; mkdir -p "$store"
if [[ "$1" == "-i" ]]; then
  read -r line; set -- $line; svc=""; val=""
  while [[ $# -gt 0 ]]; do case "$1" in -s) svc="$2"; shift 2;; -w) val="$2"; shift 2;; *) shift;; esac; done
  printf '%s' "$val" > "$store/$svc"; exit 0
fi
svc=""; w=0
while [[ $# -gt 0 ]]; do case "$1" in -s) svc="$2"; shift 2;; -w) w=1; shift;; *) shift;; esac; done
[[ -f "$store/$svc" ]] || exit 44
[[ $w == 1 ]] && cat "$store/$svc"; exit 0
`);
  chmodSync(path, 0o755);
  return path;
}
function seedRoot1(dir: string): string {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const hex = Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).toString("hex");
  writeFileSync(join(dir, "items", "maipai-release-signing-key"), hex);
  return publicKey.export({ type: "spki", format: "pem" }).toString();
}

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), "maipai-release-signers-"));
  process.env.MAIPAI_SECURITY_BIN = fakeSecurity(work);
  Bun.spawnSync(["mkdir", "-p", join(work, "items")]);
});
afterEach(() => {
  if (savedBin === undefined) delete process.env.MAIPAI_SECURITY_BIN;
  else process.env.MAIPAI_SECURITY_BIN = savedBin;
  rmSync(work, { recursive: true, force: true });
});

describe("release signers", () => {
  test("signs with a Keychain key and verifies against its public key", () => {
    const pub = seedRoot1(work);
    const sig = signBytes(Buffer.from("hello"), "keychain:maipai-release-signing-key");
    expect(verifyBytes(Buffer.from("hello"), sig, pub)).toBe(true);
    expect(publicKeyPemOf("keychain:maipai-release-signing-key")).toBe(pub);
  });

  test("a missing Keychain item is a plain error", () => {
    expect(() => signBytes(Buffer.from("x"), "keychain:nope")).toThrow(/Keychain/);
  });

  test("init creates signer 2 once, writes only public keys, and load verifies the match", () => {
    const pub1 = seedRoot1(work);
    const keys = join(work, "keys");
    const first = initReleaseSigners(keys);
    expect(first[0]!.keyid).toBe(keyId(pub1));
    expect(first[1]!.keyid).not.toBe(first[0]!.keyid);
    const again = initReleaseSigners(keys);
    expect(again[1]!.keyid).toBe(first[1]!.keyid);
    for (const f of ["root-1.public.pem", "root-2.public.pem", "signers.json"]) {
      expect(readFileSync(join(keys, f), "utf-8")).not.toContain("PRIVATE");
    }
    const loaded = loadReleaseSigners(keys);
    expect(loaded.primary.privateKeyPath).toBe("keychain:maipai-release-signing-key");
    expect(loaded.secondary.privateKeyPath).toBe("keychain:maipai-catalog-signer-2");
    expect(readdirSync(keys).sort()).toEqual(["root-1.public.pem", "root-2.public.pem", "signers.json"]);
  });

  test("load refuses a public key that does not match the Keychain key", () => {
    seedRoot1(work);
    const keys = join(work, "keys");
    initReleaseSigners(keys);
    writeFileSync(join(work, "items", "maipai-release-signing-key"), Buffer.from(generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }).toString()).toString("hex"));
    expect(() => loadReleaseSigners(keys)).toThrow(/does not match/);
  });
});
