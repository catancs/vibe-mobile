import { describe, it, expect } from 'vitest';
import { generateKeyPair, encryptMessage, decryptMessage, encryptDataKey, decryptDataKey } from './encryption.js';

describe('encryption', () => {
  it('round-trips a plaintext message through AES-256-GCM', async () => {
    const dataKey = crypto.getRandomValues(new Uint8Array(32));
    const plaintext = JSON.stringify({ type: 'message', content: 'hello' });
    const encrypted = await encryptMessage(dataKey, plaintext);
    const decrypted = await decryptMessage(dataKey, encrypted);
    expect(decrypted).toBe(plaintext);
  });

  it('round-trips a data key through X25519 box', async () => {
    const { publicKey, secretKey } = await generateKeyPair();
    const dataKey = crypto.getRandomValues(new Uint8Array(32));
    const encryptedKey = await encryptDataKey(dataKey, publicKey);
    const decryptedKey = await decryptDataKey(encryptedKey, secretKey);
    expect(Buffer.from(decryptedKey).toString('hex')).toBe(Buffer.from(dataKey).toString('hex'));
  });
});
