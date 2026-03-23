import _sodium from 'libsodium-wrappers';

async function sodium() {
  await _sodium.ready;
  return _sodium;
}

export async function decryptDataKey(encryptedKey: string, secretKey: Uint8Array): Promise<Uint8Array> {
  const s = await sodium();
  const sealed = Buffer.from(encryptedKey, 'base64');
  const publicKey = s.crypto_scalarmult_base(secretKey);
  const dataKey = s.crypto_box_seal_open(sealed, publicKey, secretKey);
  if (!dataKey) throw new Error('Failed to decrypt data key — wrong secret key?');
  return dataKey;
}

export async function decryptMessage(dataKey: Uint8Array, encrypted: string): Promise<string> {
  const bundle = Buffer.from(encrypted, 'base64');
  const nonce = bundle.subarray(1, 13);
  const ciphertext = bundle.subarray(13);
  const key = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['decrypt']);
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

export async function encryptMessage(dataKey: Uint8Array, plaintext: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', dataKey.buffer as ArrayBuffer, 'AES-GCM', false, ['encrypt']);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(plaintext));
  const bundle = new Uint8Array(1 + 12 + ciphertext.byteLength);
  bundle[0] = 1;
  bundle.set(nonce, 1);
  bundle.set(new Uint8Array(ciphertext), 13);
  return Buffer.from(bundle).toString('base64');
}
