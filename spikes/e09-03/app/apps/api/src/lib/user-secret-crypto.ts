// NEW (KataStudio, E09-03). VideoQ `apps/api/src/lib/secret-encryption.ts` has lines from a non-author
// account (E09-01 §8.2), so it is not copied. Minimal AES-256-GCM with Web Crypto: `v1.<iv>.<ciphertext>`
// (base64url). Enough for the spike to store a value that is not the plaintext; key rotation, AAD and
// key derivation are out of scope.
import type { Bindings } from "../types/bindings";

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function hexKey(hex: string): Uint8Array<ArrayBuffer> {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("USER_SECRET_KEY must be 64 hex characters");
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function encryptUserSecret(env: Pick<Bindings, "USER_SECRET_KEY">, plaintext: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", hexKey(env.USER_SECRET_KEY), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}
