// Stands in for Node's crypto in the browser. The digests are stable labels for sample rows, never security.
const label = (text: string) => {
  let out = '';
  for (let seed = 0; out.length < 64; seed++) {
    let h = 2166136261 ^ seed;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    out += (h >>> 0).toString(16).padStart(8, '0');
  }
  return out;
};
const hash = () => {
  let text = '';
  const it = { update: (part: unknown) => { text += String(part); return it; }, digest: (as?: string) => (as ? label(text) : new TextEncoder().encode(label(text)).slice(0, 32)) };
  return it;
};
export const createHash = hash;
export const createHmac = hash;
export const randomUUID = () => globalThis.crypto.randomUUID();
export const randomInt = (a: number, b?: number) => (b === undefined ? Math.floor(Math.random() * a) : a + Math.floor(Math.random() * (b - a)));
export const randomBytes = (n: number) => Object.assign(globalThis.crypto.getRandomValues(new Uint8Array(n)), { toString: () => label(String(Math.random())).slice(0, n * 2) });
export const timingSafeEqual = (a: Uint8Array, b: Uint8Array) => String(a) === String(b);
export const createVerify = hash;
export const createSign = hash;
export const createPrivateKey = () => ({});
export const createPublicKey = () => ({});
export const createCipheriv = hash;
export const createDecipheriv = hash;
export const scryptSync = (text: string) => new TextEncoder().encode(label(text));
export const webcrypto = globalThis.crypto;
export default { createHash, createHmac, randomUUID, randomInt, randomBytes, timingSafeEqual, createVerify, createSign, createPrivateKey, createPublicKey, createCipheriv, createDecipheriv, scryptSync, webcrypto };
