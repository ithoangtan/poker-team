const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const toBase64 = (bytes) => {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const toHex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = (text) => subtle.digest('SHA-256', encoder.encode(text));

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomCode(length = 8) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

export async function roomSecrets(code) {
  const topic = toHex(await sha256(`poker-team/topic/${code}`)).slice(0, 24);
  const key = await subtle.importKey('raw', await sha256(`poker-team/key/${code}`), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { base: `poker-team-vn/${topic}`, key };
}

const pipe = async (bytes, transform) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

export const digest = async (text) => toHex(await sha256(text)).slice(0, 24);

export async function seal(key, value) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const body = await subtle.encrypt({ name: 'AES-GCM', iv }, key, await pipe(encoder.encode(JSON.stringify(value)), new CompressionStream('deflate-raw')));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(body))}`;
}

export async function open(key, text) {
  try {
    const [iv, body] = text.split('.');
    const plain = await subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(body));
    return JSON.parse(decoder.decode(await pipe(plain, new DecompressionStream('deflate-raw'))));
  } catch {
    return null;
  }
}

export async function loadIdentity(storage, name = 'poker.identity') {
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  let saved = null;
  try { saved = JSON.parse(storage.getItem(name)); } catch { saved = null; }
  if (!saved?.privateKey || !saved?.pub) {
    const pair = await subtle.generateKey(curve, true, ['deriveKey']);
    saved = {
      privateKey: await subtle.exportKey('jwk', pair.privateKey),
      pub: toBase64(new Uint8Array(await subtle.exportKey('raw', pair.publicKey))),
    };
    storage.setItem(name, JSON.stringify(saved));
  }
  const privateKey = await subtle.importKey('jwk', saved.privateKey, curve, false, ['deriveKey']);
  return { privateKey, pub: saved.pub, id: await idFromPub(saved.pub) };
}

export const idFromPub = async (pub) => toHex(await sha256(pub)).slice(0, 16);

export async function sharedKey(identity, theirPub) {
  const theirs = await subtle.importKey('raw', fromBase64(theirPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return subtle.deriveKey({ name: 'ECDH', public: theirs }, identity.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
