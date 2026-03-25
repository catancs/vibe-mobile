import { ACPClient } from './acp/client.js';
import { connectSessionSocket } from './relay/socket.js';
import { RelayRestClient } from './relay/rest.js';
import { encryptMessage, decryptMessage, encryptDataKey } from './crypto/encryption.js';
import { loadOrCreateIdentity } from './crypto/identity.js';
import type { KeyPair } from '@vibe-mobile/wire';
import qrcode from 'qrcode-terminal';
import os from 'node:os';

// Map ACP session/update payloads to SessionEvent format the mobile understands
function normalizeUpdate(update: { sessionUpdate: string; [key: string]: unknown }): Record<string, unknown> | null {
  switch (update.sessionUpdate) {
    case 'agent_message_chunk': {
      // content is an object { type: 'text', text: '...' } or array of content blocks
      const content = update.content as { type: string; text: string } | Array<{ type: string; content: { text: string } }>;
      const text = Array.isArray(content)
        ? content.map(c => c.content?.text ?? '').join('')
        : content.text;
      return { type: 'text', content: text };
    }
    case 'tool_call': {
      // vibe-acp emits tool_call twice: first with just title, then with rawInput
      // skip the first (no rawInput yet)
      if (!update.rawInput) return null;
      let input: unknown = update.rawInput;
      try { if (typeof update.rawInput === 'string') input = JSON.parse(update.rawInput); } catch {}
      return { type: 'tool-call-start', tool: update.title, toolCallId: update.toolCallId, input };
    }
    case 'tool_call_update': {
      // rawOutput = JSON string of result, status = 'completed' | 'error'
      let output: unknown = update.rawOutput;
      try { if (typeof update.rawOutput === 'string') output = JSON.parse(update.rawOutput); } catch {}
      return { type: 'tool-call-end', tool: update.title, toolCallId: update.toolCallId, output, status: update.status };
    }
    case 'availableCommands':
    case 'available_commands_update':
      return null; // don't forward
    default:
      return null; // skip unknown updates
  }
}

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
  private secretKeyHex!: string;
  private seq = 0;

  constructor(private config: BridgeConfig) {
    this.rest = new RelayRestClient(config.relayUrl, config.userToken);
  }

  async start() {
    // 1. Load or create persistent identity keypair
    const identity = await loadOrCreateIdentity();
    const publicKeyBytes = Buffer.from(identity.publicKeyHex, 'hex');
    const secretKeyBytes = Buffer.from(identity.secretKeyHex, 'hex');
    this.keyPair = { publicKey: publicKeyBytes, secretKey: secretKeyBytes };

    // Generate fresh session data key, encrypted to our persistent public key
    this.dataKey = crypto.getRandomValues(new Uint8Array(32));
    const encryptedDataKey = await encryptDataKey(this.dataKey, this.keyPair.publicKey);

    this.secretKeyHex = identity.secretKeyHex;

    // 2. Create session on relay
    const { sessionId: relayId } = await this.rest.createSession(encryptedDataKey, this.config.workdir);
    this.relaySessionId = relayId;

    // 3. Spawn vibe-acp and initialize
    this.acp = ACPClient.spawn(this.config.vibeAcpBin ?? 'vibe-acp');
    await this.acp.initialize();
    const { sessionId } = await this.acp.newSession({ cwd: this.config.workdir ?? process.cwd() });
    this.acpSessionId = sessionId;

    // 4. Connect to relay socket
    const socket = connectSessionSocket(this.config.relayUrl, relayId, this.config.userToken);

    // 5. Forward ACP session/update events → relay
    this.acp.on('session_update', async (event: { sessionId: string; update: { sessionUpdate: string; [key: string]: unknown } }) => {
      try {
        // Normalize to a format the mobile app understands
        const normalized = normalizeUpdate(event.update);
        if (!normalized) return; // skip uninteresting updates (available_commands, etc)

        const encrypted = await encryptMessage(this.dataKey, JSON.stringify(normalized));
        await this.rest.postMessage(relayId, this.seq++, 'agent', encrypted);
      } catch (err) {
        console.error('[bridge] Failed to forward event:', err);
      }
    });

    // 6. Forward mobile messages → ACP
    socket.on('user-message', async (data: { content: { c: string } }) => {
      try {
        const plaintext = await decryptMessage(this.dataKey, data.content.c);
        const { text } = JSON.parse(plaintext) as { text: string };
        await this.acp.prompt({ session_id: this.acpSessionId, prompt: [{ type: 'text', text }] });
      } catch (err) {
        console.error('[bridge] Failed to process user message:', err);
      }
    });

    // 7. Handle permission requests from vibe-acp
    this.acp.on('permission_request', (data: { sessionId: string; toolCall: { name: string; input: unknown }; _requestId: number }) => {
      // Forward to mobile via relay socket
      socket.emit('permission-request', {
        requestId: String(data._requestId),
        tool: data.toolCall.name,
        input: data.toolCall.input,
        sessionId: relayId,
      });
      // Also encrypt and persist to relay for mobile to see
      encryptMessage(this.dataKey, JSON.stringify({
        type: 'permission-request',
        requestId: String(data._requestId),
        tool: data.toolCall.name,
        input: data.toolCall.input,
      })).then(encrypted => {
        this.rest.postMessage(relayId, this.seq++, 'agent', encrypted).catch(() => {});
      });
    });

    // Forward permission responses from mobile → ACP
    socket.on('permission-response', (data: { requestId: string; approved: boolean }) => {
      try {
        this.acp.sendResponse(Number(data.requestId), { approved: data.approved });
      } catch (err) {
        console.error('[bridge] Failed to forward permission response:', err);
      }
    });

    // 8. Handle ACP process exit
    this.acp.on('exit', (code) => {
      console.log(`[bridge] vibe-acp exited with code ${code}`);
      socket.disconnect();
    });

    // Generate pairing payload — replace localhost with LAN IP for mobile access
    const mobileRelayUrl = this.config.relayUrl.replace(/localhost|127\.0\.0\.1/, () => {
      const nets = os.networkInterfaces();
      for (const addrs of Object.values(nets)) {
        for (const addr of addrs ?? []) {
          if (addr.family === 'IPv4' && !addr.internal) return addr.address;
        }
      }
      return 'localhost';
    });
    const pairPayload = JSON.stringify({ r: mobileRelayUrl, s: relayId, t: this.config.userToken, k: this.secretKeyHex });

    console.log(`\n✓ vibe-bridge started`);
    console.log(`  Relay session ID: ${relayId}`);
    console.log(`\n  Scan this QR code with Vibe Mobile to connect:\n`);
    qrcode.generate(pairPayload, { small: true }, (code: string) => {
      // Indent each line for nicer terminal output
      console.log(code.split('\n').map(l => '  ' + l).join('\n'));
      console.log(`\n  Or enter manually:`);
      console.log(`    Relay URL:   ${this.config.relayUrl}`);
      console.log(`    Session ID:  ${relayId}`);
      console.log(`    Auth Token:  ${this.config.userToken}`);
      console.log(`    Secret Key:  ${this.secretKeyHex}\n`);
    });
  }

  stop() {
    this.acp?.kill();
  }
}
