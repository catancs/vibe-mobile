import { readFile, writeFile, mkdir } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';
import { generateKeyPair } from './encryption.js';

const IDENTITY_DIR = join(homedir(), '.vibe-bridge');
const IDENTITY_FILE = join(IDENTITY_DIR, 'identity.json');

export interface Identity {
  secretKeyHex: string;
  publicKeyHex: string;
}

export async function loadOrCreateIdentity(): Promise<Identity> {
  try {
    const raw = await readFile(IDENTITY_FILE, 'utf8');
    return JSON.parse(raw) as Identity;
  } catch {
    // First run — generate and save
    const { publicKey, secretKey } = await generateKeyPair();
    const identity: Identity = {
      secretKeyHex: Buffer.from(secretKey).toString('hex'),
      publicKeyHex: Buffer.from(publicKey).toString('hex'),
    };
    await mkdir(IDENTITY_DIR, { recursive: true });
    await writeFile(IDENTITY_FILE, JSON.stringify(identity, null, 2), { mode: 0o600 });
    console.log(`\n🔑 First run — generated identity key pair`);
    console.log(`   Saved to: ${IDENTITY_FILE}`);
    console.log(`\n   Your SECRET KEY (enter this in the mobile app):`);
    console.log(`   ${identity.secretKeyHex}\n`);
    return identity;
  }
}
