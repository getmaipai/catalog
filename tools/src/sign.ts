// Ed25519 signing (session-d-packages-and-store.md step 6,
// docs/PACKAGES.md: "signs it with the offline Ed25519 key"). Uses
// node:crypto's own native Ed25519 support - no third-party crypto
// library needed, per the org's "prebuilt over hand-built" principle,
// and one less dependency to audit for something this security-
// sensitive. Every key is a PEM file the caller names explicitly; this
// module never reads a fixed path or an environment variable for a
// private key, since "the offline key file outside the repo" means a
// maintainer's own machine decides where it lives, never this repo.
import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createPublicKey,
  createPrivateKey,
  createHash,
  type KeyObject,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

export interface KeyPairFiles {
  privateKeyPath: string;
  publicKeyPath: string;
}

/** Generates a new Ed25519 keypair and writes it to two PEM files. Never
 * called by CI or `check` - key generation is a one-time, offline,
 * maintainer-only action (docs/PACKAGES.md's own "a second signer slot
 * from day one, a written key-loss recovery" names a real, human process
 * around this, not something this function's return value can capture). */
export function generateKeyPair(privateKeyPath: string, publicKeyPath: string): KeyPairFiles {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  writeFileSync(privateKeyPath, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  writeFileSync(publicKeyPath, publicKey.export({ type: "spki", format: "pem" }));
  return { privateKeyPath, publicKeyPath };
}

/** A public key's own stable id: the sha256 of its DER-encoded SPKI form,
 * hex-encoded - TUF's own convention for a "keyid," used by root.json to
 * name which key satisfies which role's threshold without embedding the
 * whole PEM inline everywhere a key needs to be referenced. */
export function keyId(publicKeyPem: string): string {
  const key = createPublicKey(publicKeyPem);
  const der = key.export({ type: "spki", format: "der" });
  return createHash("sha256").update(der).digest("hex");
}

/** Signs `data` with the private key at `privateKeyPath`, returning the
 * signature as a base64 string - TUF metadata's own convention, so
 * root/targets/timestamp JSON can carry a signature as a plain string
 * field. Ed25519's own algorithm is self-contained (no separate digest
 * algorithm to name, unlike RSA/ECDSA), so `sign(null, ...)` is correct
 * here, not a placeholder for "figure out the hash later." */
export function signBytes(data: Buffer, privateKeyPath: string): string {
  const privateKey: KeyObject = createPrivateKey(readPrivateKeyPem(privateKeyPath));
  return cryptoSign(null, data, privateKey).toString("base64");
}

export function signFile(dataPath: string, privateKeyPath: string): string {
  return signBytes(readFileSync(dataPath), privateKeyPath);
}

export function verifyBytes(data: Buffer, signatureBase64: string, publicKeyPem: string): boolean {
  try {
    return cryptoVerify(null, data, createPublicKey(publicKeyPem), Buffer.from(signatureBase64, "base64"));
  } catch {
    // A malformed signature/key is a verification FAILURE, never an
    // exception a caller has to handle specially - the tamper suite
    // (a swapped manifest, a bad hash) relies on this returning false,
    // not throwing, for every malformed-input shape it tries.
    return false;
  }
}

// Release keys live in the macOS Keychain, never in a file in a repo. A
// private key "path" of the form `keychain:<service>` names a Keychain item
// holding the key PEM (stored hex-encoded, the convention bot's
// signing-key.sh reads, so a multi-line PEM survives `security -w`). The key
// is read into memory for one signature and never written to disk, put on a
// command line or logged. MAIPAI_SECURITY_BIN swaps the `security` binary
// (tests only).
const KEYCHAIN_PREFIX = "keychain:";

function securityBin(): string {
  return process.env.MAIPAI_SECURITY_BIN ?? "security";
}

export function isKeychainSpec(spec: string): boolean {
  return spec.startsWith(KEYCHAIN_PREFIX);
}

/** The private key PEM for a file path or a `keychain:<service>` spec. */
export function readPrivateKeyPem(spec: string): string {
  if (!isKeychainSpec(spec)) return readFileSync(spec, "utf-8");
  const service = spec.slice(KEYCHAIN_PREFIX.length);
  if (service === "") throw new Error("Keychain key name is empty: use keychain:<service>.");
  let raw: string;
  try {
    raw = execFileSync(securityBin(), ["find-generic-password", "-s", service, "-w"], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    throw new Error(`Could not read signing key "${service}" from the Keychain: unlock the login keychain or check the item name, then run again.`);
  }
  const pem = /^[0-9a-fA-F]+$/.test(raw) ? Buffer.from(raw, "hex").toString("utf-8") : raw;
  if (!pem.startsWith("-----BEGIN")) throw new Error(`Keychain item "${service}" does not hold a private key PEM.`);
  return pem;
}

/** The public key PEM that belongs to a private key (file path or keychain spec). */
export function publicKeyPemOf(privateKeySpec: string): string {
  return createPublicKey(createPrivateKey(readPrivateKeyPem(privateKeySpec))).export({ type: "spki", format: "pem" }).toString();
}

/** Generates an Ed25519 keypair, stores the private half in the Keychain
 * under `service` (hex-encoded PEM, fed to `security -i` on stdin so it never
 * appears in a process argument list) and returns only the PUBLIC PEM. Refuses
 * to overwrite an existing item. */
export function generateKeychainKey(service: string, account = "maipai"): string {
  const exists = (() => {
    try {
      execFileSync(securityBin(), ["find-generic-password", "-s", service], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  if (exists) throw new Error(`Keychain item "${service}" already exists; refusing to overwrite a signing key.`);
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const hex = Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }).toString()).toString("hex");
  execFileSync(securityBin(), ["-i"], {
    input: `add-generic-password -s ${service} -a ${account} -w ${hex}\n`,
    stdio: ["pipe", "ignore", "ignore"],
  });
  return publicKey.export({ type: "spki", format: "pem" }).toString();
}
