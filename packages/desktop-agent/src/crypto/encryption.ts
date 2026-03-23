import _sodium from 'libsodium-wrappers';
import type { KeyPair } from '@vibe-mobile/wire';

async function sodium() {
  await _sodium.ready;
  return _sodium;
}

export async function generateKeyPair(): Promise<KeyPair> {
  const s = await sodium();
  const kp = s.crypto_box_keypair();
  return { publicKey: kp.publicKey, secretKey: kp.privateKey };
}

// AES-256-GCM via Web Crypto (Node 22 has globalThis.crypto)
export async function encryptMessage(dataKey: Uint8Array, plaintext: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['encrypt']);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(plaintext));
  // Bundle: version(1) + nonce(12) + ciphertext+tag
  const bundle = new Uint8Array(1 + 12 + ciphertext.byteLength);
  bundle[0] = 1; // version
  bundle.set(nonce, 1);
  bundle.set(new Uint8Array(ciphertext), 13);
  return Buffer.from(bundle).toString('base64');
}

export async function decryptMessage(dataKey: Uint8Array, encrypted: string): Promise<string> {
  const bundle = Buffer.from(encrypted, 'base64');
  const nonce = bundle.subarray(1, 13);
  const ciphertext = bundle.subarray(13);
  const key = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

// X25519 key encapsulation (libsodium crypto_box_seal)
export async function encryptDataKey(dataKey: Uint8Array, recipientPublicKey: Uint8Array): Promise<string> {
  const s = await sodium();
  const sealed = s.crypto_box_seal(dataKey, recipientPublicKey);
  return Buffer.from(sealed).toString('base64');
}

export async function decryptDataKey(encryptedKey: string, secretKey: Uint8Array): Promise<Uint8Array> {
  const s = await sodium();
  const sealed = Buffer.from(encryptedKey, 'base64');
  // Derive public key from secret key
  const publicKey = s.crypto_scalarmult_base(secretKey);
  const dataKey = s.crypto_box_seal_open(sealed, publicKey, secretKey);
  if (!dataKey) throw new Error('Failed to decrypt data key');
  return dataKey;
}
