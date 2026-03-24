/**
 * End-to-end test: simulates the mobile app connecting to a live vibe-acp session.
 *
 * Flow:
 *   1. Fetch session from relay (like Connect screen)
 *   2. Decrypt the data key with the secret key (X25519)
 *   3. Connect to relay via Socket.IO (like chat screen)
 *   4. Send an encrypted message to vibe-acp
 *   5. Receive and decrypt agent responses, print them live
 *   6. Handle any permission requests (auto-approve)
 */

import { io } from 'socket.io-client';
import _sodium from 'libsodium-wrappers';

// ─── Config ──────────────────────────────────────────────────────────────────

const RELAY_URL   = process.env.RELAY_URL   ?? 'http://localhost:3001';
const USER_TOKEN  = process.env.USER_TOKEN  ?? 'dev-secret';
const SESSION_ID  = process.env.SESSION_ID  ?? '';
const SECRET_KEY  = process.env.SECRET_KEY  ?? '';
const PROMPT      = process.env.PROMPT      ?? 'Hello! What files are in the current working directory? Use ls to check.';

// ─── Crypto (mirrors mobile src/crypto/encryption.ts) ────────────────────────

async function getSodium() {
  await _sodium.ready;
  return _sodium;
}

async function decryptDataKey(encryptedKey, secretKeyHex) {
  const s = await getSodium();
  const secretKey = Buffer.from(secretKeyHex, 'hex');
  const sealed    = Buffer.from(encryptedKey, 'base64');
  const publicKey = s.crypto_scalarmult_base(secretKey);
  const dataKey   = s.crypto_box_seal_open(sealed, publicKey, secretKey);
  if (!dataKey) throw new Error('Failed to decrypt data key — wrong secret key?');
  return new Uint8Array(dataKey);
}

async function decryptMessage(dataKey, encrypted) {
  const bundle     = Buffer.from(encrypted, 'base64');
  const nonce      = bundle.subarray(1, 13);
  const ciphertext = bundle.subarray(13);
  const key        = await crypto.subtle.importKey('raw', dataKey.buffer, 'AES-GCM', false, ['decrypt']);
  const plaintext  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}

async function encryptMessage(dataKey, plaintext) {
  const key        = await crypto.subtle.importKey('raw', dataKey.buffer, 'AES-GCM', false, ['encrypt']);
  const nonce      = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, new TextEncoder().encode(plaintext));
  const bundle     = new Uint8Array(1 + 12 + ciphertext.byteLength);
  bundle[0] = 1;
  bundle.set(nonce, 1);
  bundle.set(new Uint8Array(ciphertext), 13);
  return Buffer.from(bundle).toString('base64');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   Vibe Mobile — End-to-End Test              ║');
  console.log('╚══════════════════════════════════════════════╝\n');

  // 1. Fetch session from relay
  console.log(`[1/5] Fetching session ${SESSION_ID} from relay...`);
  const res = await fetch(`${RELAY_URL}/v1/sessions/${SESSION_ID}`, {
    headers: { Authorization: `Bearer ${USER_TOKEN}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Relay returned ${res.status}: ${body}`);
  }
  const { sessionId, encryptedDataKey } = await res.json();
  console.log(`    ✓ Session found: ${sessionId}`);

  // 2. Decrypt the data key
  console.log(`[2/5] Decrypting data key with secret key...`);
  const dataKey = await decryptDataKey(encryptedDataKey, SECRET_KEY);
  console.log(`    ✓ Data key decrypted (${dataKey.length} bytes)`);

  // 3. Connect to relay Socket.IO /user namespace
  console.log(`[3/5] Connecting to relay Socket.IO...`);
  const socket = io(`${RELAY_URL}/user`, {
    auth: { token: USER_TOKEN },
    transports: ['websocket'],
  });

  await new Promise((resolve, reject) => {
    socket.on('connect', () => {
      console.log(`    ✓ Socket connected (id: ${socket.id})`);
      resolve();
    });
    socket.on('connect_error', (err) => reject(new Error(`Socket.IO connect error: ${err.message}`)));
    setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
  });

  // Join the session room
  socket.emit('join-session', { sessionId });

  // 4. Set up listeners for agent messages
  console.log(`[4/5] Listening for agent responses...`);
  console.log(`\n${'─'.repeat(50)}`);
  console.log(`PROMPT: ${PROMPT}`);
  console.log(`${'─'.repeat(50)}\n`);

  let responseText = '';
  let lastSeq = -1;

  // Poll for messages via REST (how mobile fetches history)
  async function pollMessages() {
    try {
      const r = await fetch(
        `${RELAY_URL}/v1/sessions/${SESSION_ID}/messages?after=${lastSeq}`,
        { headers: { Authorization: `Bearer ${USER_TOKEN}` } }
      );
      if (!r.ok) return;
      const { messages } = await r.json();
      for (const msg of messages) {
        if (msg.seq <= lastSeq) continue;
        lastSeq = msg.seq;
        if (msg.role !== 'agent') continue;
        try {
          const plaintext = await decryptMessage(dataKey, msg.content.c);
          const event = JSON.parse(plaintext);
          handleEvent(event);
        } catch {}
      }
    } catch {}
  }

  // Also listen for real-time socket events
  socket.on('agent-message', async (data) => {
    try {
      const plaintext = await decryptMessage(dataKey, data.content.c);
      const event = JSON.parse(plaintext);
      if (data.seq > lastSeq) {
        lastSeq = data.seq;
        handleEvent(event);
      }
    } catch (err) {
      console.error('[socket] Decrypt error:', err.message);
    }
  });

  // Handle permission requests from agent
  socket.on('permission-request', async (data) => {
    console.log(`\n[PERMISSION REQUEST] Tool: ${data.tool}`);
    console.log(`  Input: ${JSON.stringify(data.input, null, 2)}`);
    console.log(`  → Auto-approving...\n`);
    socket.emit('permission-response', { requestId: data.requestId, approved: true });
  });

  function handleEvent(event) {
    switch (event.type) {
      case 'text':
        process.stdout.write(event.content);
        responseText += event.content;
        break;
      case 'tool-call-start':
        console.log(`\n  [TOOL] ${event.tool}(${JSON.stringify(event.input)})`);
        break;
      case 'tool-call-end':
        console.log(`  [TOOL RESULT] ${JSON.stringify(event.output)?.slice(0, 120)}...`);
        break;
      case 'permission-request':
        console.log(`\n  [PERMISSION] ${event.tool} — auto-approving`);
        socket.emit('permission-response', { requestId: event.requestId, approved: true });
        break;
    }
  }

  // 5. Send the encrypted message
  console.log(`[5/5] Sending message to vibe-acp...\n`);
  const encrypted = await encryptMessage(dataKey, JSON.stringify({ text: PROMPT }));
  socket.emit('user-message', { sessionId, content: { c: encrypted } });

  // Wait for response to complete (poll + socket, timeout after 60s)
  const pollInterval = setInterval(pollMessages, 1000);

  await new Promise((resolve) => {
    // Resolve after 3 seconds of silence (no new output) or 90s total
    let silenceTimer;
    const resetSilence = () => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(resolve, 3000);
    };
    const origHandleEvent = handleEvent;
    // eslint-disable-next-line no-global-assign
    socket.on('agent-message', resetSilence);
    resetSilence();
    setTimeout(resolve, 90_000);
  });

  clearInterval(pollInterval);
  socket.disconnect();

  console.log(`\n${'─'.repeat(50)}`);
  if (responseText.length > 0) {
    console.log(`\n✓ TEST PASSED — received ${responseText.length} chars of response`);
    console.log(`  Full round-trip: mobile → relay → vibe-acp → relay → mobile ✓`);
  } else {
    console.log(`\n✗ TEST FAILED — no response text received`);
    process.exit(1);
  }
  console.log();
}

run().catch((err) => {
  console.error('\n✗ TEST ERROR:', err.message);
  process.exit(1);
});
