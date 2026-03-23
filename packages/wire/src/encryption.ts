import { z } from 'zod';

export const EncryptedBundleSchema = z.string();
export type EncryptedBundle = z.infer<typeof EncryptedBundleSchema>;

export const EncryptedMessageSchema = z.object({
  t: z.literal('encrypted'),
  c: EncryptedBundleSchema,
});
export type EncryptedMessage = z.infer<typeof EncryptedMessageSchema>;

export interface KeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export interface SessionEncryptionBundle {
  dataKey: Uint8Array;
  encryptedDataKey: string;
}
