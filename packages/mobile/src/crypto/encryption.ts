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
import { gcm } from '@noble/ciphers/aes';
import { blake2b } from '@noble/hashes/blake2';

// sigma = "expand 32-byte k" as four little-endian uint32 values
const SIGMA = new Uint32Array([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);

/**
 * crypto_box_beforenm: derives the shared box key via HSalsa20(sigma, shared, zero_16).
 * hsalsa(s, k, i, out) requires Uint32Array arguments — raw Uint8Array crashes Hermes.
 */
function cryptoBoxBeforeNm(shared: Uint8Array): Uint8Array {
  const k32 = new Uint32Array(8);
  for (let i = 0; i < 8; i++) {
    k32[i] = (shared[i * 4])
           | (shared[i * 4 + 1] << 8)
           | (shared[i * 4 + 2] << 16)
           | (shared[i * 4 + 3] << 24);
  }
  const zero32 = new Uint32Array(4);
  const out32  = new Uint32Array(8);
  hsalsa(SIGMA, k32, zero32, out32);
  const result = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    result[i * 4]     =  out32[i]        & 0xff;
    result[i * 4 + 1] = (out32[i] >> 8)  & 0xff;
    result[i * 4 + 2] = (out32[i] >> 16) & 0xff;
    result[i * 4 + 3] = (out32[i] >> 24) & 0xff;
  }
  return result;
}

/**
 * Implements libsodium's crypto_box_seal_open:
 *   sealed = ephem_pk (32 bytes) || xsalsa20poly1305_ciphertext
 *   nonce  = blake2b(ephem_pk || recipient_pk, outLen=24)
 *   shared = X25519(recipient_sk, ephem_pk)
 *   k      = HSalsa20(sigma, shared, zero_16)   // crypto_box_beforenm
 *   plain  = xsalsa20poly1305_open(ciphertext, nonce, k)
 */
export async function decryptDataKey(encryptedKey: string, secretKey: Uint8Array): Promise<Uint8Array> {
  const sealed = new Uint8Array(Buffer.from(encryptedKey, 'base64'));

  const ephemPk    = sealed.slice(0, 32);
  const ciphertext = sealed.slice(32);

  // Derive recipient public key (crypto_scalarmult_base)
  const recipientPk = x25519.getPublicKey(secretKey);

  // nonce = blake2b(ephemPk || recipientPk) with 24-byte output
  const nonceInput = new Uint8Array(64);
  nonceInput.set(ephemPk, 0);
  nonceInput.set(recipientPk, 32);
  const nonce = blake2b(nonceInput, { dkLen: 24 });

  // X25519 shared secret → beforenm box key
  const shared = x25519.getSharedSecret(secretKey, ephemPk);
  const boxKey = cryptoBoxBeforeNm(shared);

  // Decrypt with XSalsa20-Poly1305 (handles second HSalsa20 nonce extension internally)
  return xsalsa20poly1305(boxKey, nonce).decrypt(ciphertext);
}

export async function decryptMessage(dataKey: Uint8Array, encrypted: string): Promise<string> {
  const bundle     = new Uint8Array(Buffer.from(encrypted, 'base64'));
  const nonce      = bundle.subarray(1, 13);
  const ciphertext = bundle.subarray(13);
  // @noble/ciphers gcm appends the 16-byte auth tag to ciphertext — same as Web Crypto
  const plaintext  = gcm(dataKey, nonce).decrypt(ciphertext);
  return new TextDecoder().decode(plaintext);
}

// AES-GCM nonce: 8 bytes from timestamp (ms) + 4 bytes from counter. Unique per message.
let nonceCounter = 0;
function makeNonce(): Uint8Array {
  const nonce = new Uint8Array(12);
  const now = Date.now();
  // Write timestamp as 8 bytes (big-endian)
  for (let i = 7; i >= 0; i--) {
    nonce[i] = now & 0xff;
    // Note: JS bitwise ops are 32-bit, but we need 48+ bits from Date.now()
    // Use division for upper bytes
  }
  const view = new DataView(nonce.buffer);
  const hi = Math.floor(now / 0x100000000);
  view.setUint32(0, hi);
  view.setUint32(4, now >>> 0);
  view.setUint32(8, nonceCounter++);
  return nonce;
}

export async function encryptMessage(dataKey: Uint8Array, plaintext: string): Promise<string> {
  const nonce      = makeNonce();
  const ciphertext = gcm(dataKey, nonce).encrypt(new TextEncoder().encode(plaintext));
  const bundle     = new Uint8Array(1 + 12 + ciphertext.byteLength);
  bundle[0] = 1;
  bundle.set(nonce, 1);
  bundle.set(ciphertext, 13);
  return Buffer.from(bundle).toString('base64');
}
