/**
 * End-to-end test: simulates the mobile app connecting to a live vibe-acp session.
 *
 * Flow:
 *   1. Fetch session from relay (like Connect screen)
 *   2. Decrypt data key with secret key (X25519 / libsodium crypto_box_seal_open)
 *   3. Connect to relay via Socket.IO /user namespace (like chat screen)
 *   4. Send an encrypted message to vibe-acp
 *   5. Receive and decrypt agent responses, print them live
 *   6. Handle permission requests (auto-approve)
 */

import { io } from 'socket.io-client';
import { decryptDataKey, decryptMessage, encryptMessage } from './src/crypto/encryption.js';

// ─── Config ───────────────────────────────────────────────────────────────────

const RELAY_URL  = process.env.RELAY_URL  ?? 'http://localhost:3001';
const USER_TOKEN = process.env.USER_TOKEN ?? 'dev-secret';
const SESSION_ID = process.env.SESSION_ID ?? '';
const SECRET_KEY = process.env.SECRET_KEY ?? '';
const PROMPT     = process.env.PROMPT     ?? 'Hello! What files are in the current working directory? Use the bash tool to run ls -la.';

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   Vibe Mobile — End-to-End Test              ║');
  console.log('╚══════════════════════════════════════════════╝\n');

  // ── Step 1: Fetch session ──────────────────────────────────────────────────
  console.log(`[1/5] Fetching session from relay...`);
  console.log(`      URL: ${RELAY_URL}/v1/sessions/${SESSION_ID}`);
  const res = await fetch(`${RELAY_URL}/v1/sessions/${SESSION_ID}`, {
    headers: { Authorization: `Bearer ${USER_TOKEN}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Relay returned ${res.status}: ${body}`);
  }
  const { sessionId, encryptedDataKey } = await res.json() as { sessionId: string; encryptedDataKey: string };
  console.log(`      ✓ Session found: ${sessionId}\n`);

  // ── Step 2: Decrypt data key ───────────────────────────────────────────────
  console.log(`[2/5] Decrypting data key with secret key...`);
  const secretKeyBytes = Buffer.from(SECRET_KEY, 'hex');
  const dataKey = await decryptDataKey(encryptedDataKey, secretKeyBytes);
  console.log(`      ✓ Data key decrypted (${dataKey.length} bytes)\n`);

  // ── Step 3: Connect Socket.IO ──────────────────────────────────────────────
  console.log(`[3/5] Connecting to relay Socket.IO /user namespace...`);
  const socket = io(`${RELAY_URL}/user`, {
    path: '/v1/updates',
    auth: { sessionId, token: USER_TOKEN },
    transports: ['websocket'],
  });

  await new Promise<void>((resolve, reject) => {
    socket.on('connect', () => {
      console.log(`      ✓ Connected (socket id: ${socket.id})\n`);
      resolve();
    });
    socket.on('connect_error', (err: Error) => reject(new Error(`Socket connect failed: ${err.message}`)));
    setTimeout(() => reject(new Error('Socket connect timeout after 5s')), 5000);
  });

  // Join the session room so we get events for this session
  socket.emit('join-session', { sessionId });

  // ── Step 4: Listen for responses ──────────────────────────────────────────
  console.log(`[4/5] Setting up response listeners...`);

  let responseText = '';
  let lastSeq = -1;
  let lastEventAt = Date.now();

  function handleEvent(event: Record<string, unknown>) {
    lastEventAt = Date.now();
    switch (event.type) {
      case 'text':
        process.stdout.write(event.content as string);
        responseText += event.content as string;
        break;
      case 'tool-call-start':
        console.log(`\n  ⚙  TOOL CALL: ${event.tool}(${JSON.stringify(event.input)?.slice(0, 100)})`);
        break;
      case 'tool-call-end':
        console.log(`  ✓  TOOL DONE: ${JSON.stringify(event.output)?.slice(0, 120)}`);
        break;
      case 'permission-request':
        console.log(`\n  🔐 PERMISSION: ${event.tool} — auto-approving`);
        socket.emit('permission-response', { requestId: event.requestId, approved: true });
        break;
    }
  }

  socket.on('agent-message', async (data: { seq: number; content: { c: string } }) => {
    if (data.seq <= lastSeq) return;
    lastSeq = data.seq;
    try {
      const plaintext = await decryptMessage(dataKey, data.content.c);
      const event = JSON.parse(plaintext) as Record<string, unknown>;
      handleEvent(event);
    } catch (err) {
      console.error('\n  [decrypt error]', (err as Error).message);
    }
  });

  socket.on('permission-request', (data: { requestId: string; tool: string; input: unknown }) => {
    console.log(`\n  🔐 PERMISSION REQUEST (socket): ${data.tool}`);
    console.log(`     Input: ${JSON.stringify(data.input)?.slice(0, 100)}`);
    console.log(`     → Auto-approving\n`);
    socket.emit('permission-response', { requestId: data.requestId, approved: true });
    lastEventAt = Date.now();
  });

  // Also poll REST for any messages we might have missed
  async function pollMessages() {
    try {
      const r = await fetch(
        `${RELAY_URL}/v1/sessions/${SESSION_ID}/messages?after=${lastSeq}`,
        { headers: { Authorization: `Bearer ${USER_TOKEN}` } }
      );
      if (!r.ok) return;
      const { messages } = await r.json() as { messages: Array<{ seq: number; role: string; content: { c: string } }> };
      for (const msg of messages) {
        if (msg.seq <= lastSeq || msg.role !== 'agent') continue;
        lastSeq = msg.seq;
        try {
          const plaintext = await decryptMessage(dataKey, msg.content.c);
          const event = JSON.parse(plaintext) as Record<string, unknown>;
          handleEvent(event);
        } catch {}
      }
    } catch {}
  }

  const pollInterval = setInterval(pollMessages, 1500);

  // ── Step 5: Send the message ───────────────────────────────────────────────
  console.log(`[5/5] Sending message to vibe-acp...\n`);
  console.log(`${'─'.repeat(56)}`);
  console.log(`PROMPT: ${PROMPT}`);
  console.log(`${'─'.repeat(56)}\n`);
  console.log('RESPONSE:\n');

  const encrypted = await encryptMessage(dataKey, JSON.stringify({ text: PROMPT }));
  socket.emit('user-message', { sessionId, content: { c: encrypted } });
  lastEventAt = Date.now();

  // ── Wait for response to settle (3s silence or 90s total) ─────────────────
  await new Promise<void>((resolve) => {
    const check = setInterval(() => {
      if (Date.now() - lastEventAt > 3000 && responseText.length > 0) {
        clearInterval(check);
        resolve();
      }
    }, 500);
    setTimeout(() => { clearInterval(check); resolve(); }, 90_000);
  });

  clearInterval(pollInterval);
  socket.disconnect();

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log(`\n\n${'─'.repeat(56)}`);
  if (responseText.length > 0) {
    console.log(`\n✅ TEST PASSED`);
    console.log(`   Response length : ${responseText.length} chars`);
    console.log(`   Full round-trip : mobile → relay → vibe-acp → relay → mobile ✓`);
  } else {
    console.log(`\n❌ TEST FAILED — no response received from agent`);
    process.exit(1);
  }
  console.log();
}

run().catch((err: Error) => {
  console.error('\n❌ TEST ERROR:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
});
