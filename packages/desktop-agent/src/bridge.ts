import { ACPClient } from './acp/client.js';
import { connectSessionSocket } from './relay/socket.js';
import { RelayRestClient } from './relay/rest.js';
import { encryptMessage, decryptMessage, encryptDataKey } from './crypto/encryption.js';
import type { SessionUpdateEvent } from './acp/protocol.js';
import type { KeyPair } from '@vibe-mobile/wire';

export interface BridgeConfig {
  relayUrl: string;
  userToken: string;
  vibeAcpBin?: string;
  workdir?: string;
}

export class Bridge {
  private acp!: ACPClient;
  private rest: RelayRestClient;
  private keyPair!: KeyPair;
  private dataKey!: Uint8Array;
  private acpSessionId!: string;
  private relaySessionId!: string;
  private seq = 0;

  constructor(private config: BridgeConfig) {
    this.rest = new RelayRestClient(config.relayUrl, config.userToken);
  }

  async start() {
    // 1. Load or create persistent identity keypair
    const { loadOrCreateIdentity } = await import('./crypto/identity.js');
    const identity = await loadOrCreateIdentity();
    const publicKeyBytes = Buffer.from(identity.publicKeyHex, 'hex');
    const secretKeyBytes = Buffer.from(identity.secretKeyHex, 'hex');
    this.keyPair = { publicKey: publicKeyBytes, secretKey: secretKeyBytes };

    // Generate fresh session data key, encrypted to our persistent public key
    this.dataKey = crypto.getRandomValues(new Uint8Array(32));
    const encryptedDataKey = await encryptDataKey(this.dataKey, this.keyPair.publicKey);

    console.log(`\n   SECRET KEY for mobile app: ${identity.secretKeyHex}\n`);

    // 2. Create session on relay
    const { sessionId: relayId } = await this.rest.createSession(encryptedDataKey, this.config.workdir);
    this.relaySessionId = relayId;

    // 3. Spawn vibe-acp and initialize
    this.acp = ACPClient.spawn(this.config.vibeAcpBin ?? 'vibe-acp');
    await this.acp.initialize();
    const { sessionId } = await this.acp.newSession({ workdir: this.config.workdir });
    this.acpSessionId = sessionId;

    // 4. Connect to relay socket
    const socket = connectSessionSocket(this.config.relayUrl, relayId, this.config.userToken);

    // 5. Forward ACP events → relay
    this.acp.on('session_update', async (event: SessionUpdateEvent) => {
      try {
        const encrypted = await encryptMessage(this.dataKey, JSON.stringify(event));
        await this.rest.postMessage(relayId, this.seq++, 'agent', encrypted);

        if (event.type === 'permission-request') {
          socket.emit('permission-request', { ...event, sessionId: relayId });
        } else if (event.type === 'task_complete') {
          socket.emit('agent-state', { sessionId: relayId, controlledBy: 'cli', status: 'idle' });
        }
      } catch (err) {
        console.error('[bridge] Failed to forward event:', err);
      }
    });

    // 6. Forward mobile messages → ACP
    socket.on('user-message', async (data: { content: { c: string } }) => {
      try {
        const plaintext = await decryptMessage(this.dataKey, data.content.c);
        const { text } = JSON.parse(plaintext) as { text: string };
        await this.acp.prompt({ sessionId: this.acpSessionId, text });
      } catch (err) {
        console.error('[bridge] Failed to process user message:', err);
      }
    });

    // 7. Forward permission responses from mobile → ACP
    socket.on('permission-response', async (data: { requestId: string; approved: boolean }) => {
      try {
        await this.acp.respondPermission(data);
      } catch (err) {
        console.error('[bridge] Failed to forward permission response:', err);
      }
    });

    // 8. Handle ACP process exit
    this.acp.on('exit', (code) => {
      console.log(`[bridge] vibe-acp exited with code ${code}`);
      socket.disconnect();
    });

    console.log(`\n✓ vibe-bridge started`);
    console.log(`  Relay session ID: ${relayId}`);
    console.log(`  Share this ID with your Vibe Mobile app\n`);
  }

  stop() {
    this.acp?.kill();
  }
}
