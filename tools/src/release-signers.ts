// The real catalog signers (owner decision 2026-12-07): root signer 1 is the
// release signing key already held in the Mac Studio Keychain (the one bot's
// firmware manifest uses); root signer 2 is a second Ed25519 key generated
// here and kept in its own Keychain item. Only PUBLIC keys and key ids live in
// the repo (`keys/`); the private halves are read from the Keychain at signing
// time (sign.ts `keychain:<service>`) and never touch a file or a command line.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateKeychainKey, keyId, publicKeyPemOf } from "./sign";
import type { SignerKey } from "./index-builder";

export const ROOT_1_SERVICE = "maipai-release-signing-key";
export const ROOT_2_SERVICE = "maipai-catalog-signer-2";

interface SignerRecord {
  id: string;
  keychain: string;
  public: string;
  keyid: string;
}

/** Writes keys/root-1.public.pem, keys/root-2.public.pem and keys/signers.json under `keysDir`.
 * Creates the signer 2 Keychain item when it does not exist. Never prints a private key. */
export function initReleaseSigners(keysDir: string): SignerRecord[] {
  mkdirSync(keysDir, { recursive: true });
  const records: SignerRecord[] = [];
  for (const [id, service] of [["root-1", ROOT_1_SERVICE], ["root-2", ROOT_2_SERVICE]] as const) {
    let publicPem: string;
    try {
      publicPem = publicKeyPemOf(`keychain:${service}`);
    } catch (err) {
      if (id === "root-1") throw err;
      publicPem = generateKeychainKey(service);
    }
    writeFileSync(join(keysDir, `${id}.public.pem`), publicPem);
    records.push({ id, keychain: service, public: `${id}.public.pem`, keyid: keyId(publicPem) });
  }
  writeFileSync(join(keysDir, "signers.json"), JSON.stringify({ signers: records }, null, 2) + "\n");
  return records;
}

/** Loads the release signers from `keysDir`. Refuses when a Keychain private
 * key does not match the committed public key. */
export function loadReleaseSigners(keysDir: string): { primary: SignerKey; secondary: SignerKey } {
  const file = join(keysDir, "signers.json");
  if (!existsSync(file)) throw new Error(`No release signers at ${file}: run \`bun run src/release-signers.ts init\` first.`);
  const { signers } = JSON.parse(readFileSync(file, "utf-8")) as { signers: SignerRecord[] };
  if (signers.length !== 2) throw new Error("keys/signers.json must name exactly two signers.");
  const built = signers.map((s) => {
    const publicKeyPath = join(keysDir, s.public);
    const privateKeyPath = `keychain:${s.keychain}`;
    if (keyId(readFileSync(publicKeyPath, "utf-8")) !== s.keyid || keyId(publicKeyPemOf(privateKeyPath)) !== s.keyid) {
      throw new Error(`Signer ${s.id}: the Keychain key "${s.keychain}" does not match the public key ${s.public}.`);
    }
    return { publicKeyPath, privateKeyPath } satisfies SignerKey;
  });
  return { primary: built[0]!, secondary: built[1]! };
}

if (import.meta.main) {
  const keysDir = join(import.meta.dir, "..", "..", "keys");
  if (process.argv[2] !== "init") {
    console.error("usage: bun run src/release-signers.ts init");
    process.exit(1);
  }
  for (const r of initReleaseSigners(keysDir)) console.log(`${r.id}: keyid ${r.keyid} (Keychain item ${r.keychain})`);
}
