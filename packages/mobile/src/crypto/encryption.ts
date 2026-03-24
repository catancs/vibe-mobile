/**
 * Crypto operations for the mobile app.
 *
 * decryptDataKey uses @noble/curves + @noble/ciphers + @noble/hashes to implement
 * libsodium's crypto_box_seal_open without any native dependencies or PRNG issues.
 *
 * decryptMessage / encryptMessage use the Web Crypto API (AES-256-GCM).
 */

import { x25519 } from '@noble/curves/ed25519';
import { hsalsa, xsalsa20poly1305 } from '@noble/ciphers/salsa';
import { blake2b } from '@noble/hashes/blake2';

/**
 * Implements libsodium's crypto_box_seal_open:
 *   sealed = ephem_pk (32 bytes) || xsalsa20poly1305_ciphertext
 *   nonce  = blake2b(ephem_pk || recipient_pk, outLen=24)
 *   shared = X25519(recipient_sk, ephem_pk)
 *   k      = HSalsa20(shared, zeros_16)   // crypto_box_beforenm
 *   plain  = xsalsa20poly1305_open(ciphertext, nonce, k)
 */
export async function decryptDataKey(encryptedKey: string, secretKey: Uint8Array): Promise<Uint8Array> {
  const sealed = new Uint8Array(Buffer.from(encryptedKey, 'base64'));

  const ephemPk    = sealed.slice(0, 32);
  const ciphertext = sealed.slice(32);

  // Derive recipient public key (crypto_scalarmult_base)
  const recipientPk = x25519.getPublicKey(secretKey);

  // Nonce = blake2b(ephemPk || recipientPk) with 24-byte output
  const nonceInput = new Uint8Array(64);
  nonceInput.set(ephemPk, 0);
  nonceInput.set(recipientPk, 32);
  const nonce = blake2b(nonceInput, { dkLen: 24 });

  // X25519 shared secret
  const shared = x25519.getSharedSecret(secretKey, ephemPk);

  // crypto_box_beforenm = HSalsa20(shared, zeros_16)
  const k = hsalsa(shared, new Uint8Array(16));

  // Decrypt with XSalsa20-Poly1305
  const plaintext = xsalsa20poly1305(k, nonce).decrypt(ciphertext);

  return plaintext;
}

export async function decryptMessage(dataKey: Uint8Array, encrypted: string): Promise<string> {
  const bundle     = new Uint8Array(Buffer.from(encrypted, 'base64'));
  const nonce      = bundle.subarray(1, 13);
  const ciphertext = bundle.subarray(13);
  const key        = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['decrypt']);
  const plaintext  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

export async function encryptMessage(dataKey: Uint8Array, plaintext: string): Promise<string> {
  const key        = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['encrypt']);
  const nonce      = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(plaintext));
  const bundle     = new Uint8Array(1 + 12 + ciphertext.byteLength);
  bundle[0] = 1;
  bundle.set(nonce, 1);
  bundle.set(new Uint8Array(ciphertext), 13);
  return Buffer.from(bundle).toString('base64');
}
