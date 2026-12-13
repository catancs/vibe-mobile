# Architecture

Vibe Mobile lets a phone follow and steer a [Mistral Vibe](https://github.com/mistralai/mistral-vibe) session that runs on a desktop. Three processes cooperate: the **desktop agent** drives `vibe-acp` locally, the **relay server** passes encrypted messages between the two sides, and the **mobile app** decrypts and renders them. A fourth package, **wire**, holds the shared TypeScript types.

```mermaid
flowchart LR
  subgraph laptop["Your machine"]
    vibe["vibe-acp<br/>(Mistral Vibe)"]
    agent["desktop-agent<br/>vibe-bridge"]
    vibe <-- "JSON-RPC over stdio" --> agent
  end
  subgraph server["Relay (self-hosted)"]
    relay["relay-server<br/>Fastify + Socket.IO"]
    db[("PostgreSQL<br/>encrypted blobs")]
    relay --- db
  end
  phone["mobile<br/>Expo app"]
  agent -- "REST: create session, post messages<br/>Socket.IO /session" --> relay
  phone -- "REST: fetch session + messages<br/>Socket.IO /user" --> relay
```

Neither the desktop nor the phone needs to be reachable from the other: both open outbound connections to the relay.

## Components

### `packages/desktop-agent` (CLI: `vibe-bridge`)

Node CLI started next to your project (`src/index.ts`). On start, `Bridge.start()` in `src/bridge.ts`:

1. Loads or creates a persistent X25519 identity key pair in `~/.vibe-bridge/identity.json` (mode `0600`, `src/crypto/identity.ts`).
2. Generates a fresh random 32-byte **data key** for the session and seals it to its own public key (`crypto_box_seal`, libsodium).
3. Creates a session on the relay (`POST /v1/sessions`) with the sealed key and the working directory.
4. Spawns `vibe-acp` (or `VIBE_ACP_BIN`) and speaks newline-delimited JSON-RPC 2.0 over its stdio (`src/acp/client.ts`): `initialize`, `session/new`, `session/prompt`.
5. Connects to the relay's `/session` Socket.IO namespace.
6. Prints a QR code (and the same values in plain text) so the phone can pair.

From then on it translates in both directions:

- `session/update` notifications from `vibe-acp` are normalised (`agent_message_chunk` -> `text`, `tool_call` -> `tool-call-start`, `tool_call_update` -> `tool-call-end`; other update kinds are dropped), encrypted, and posted to the relay with an increasing `seq`.
- `user-message` events from the phone are decrypted and sent to `vibe-acp` as `session/prompt`.
- `session/request_permission` requests from `vibe-acp` are forwarded to the phone; the answer goes back as the JSON-RPC result `{ approved }`. If no listener is attached the client auto-approves.

When run against `localhost`, the agent swaps in the machine's first non-internal IPv4 address in the QR payload so a phone on the same network can reach a local relay.

### `packages/relay-server`

Fastify 5 + Socket.IO 4 + Prisma (PostgreSQL). It stores sessions and messages but only ever receives message content as ciphertext.

| Route | Purpose |
|---|---|
| `POST /v1/sessions` | Create a session (`encryptedDataKey`, optional `workdir`) |
| `GET /v1/sessions/:id` | Return the sealed data key (used by the phone when pairing) |
| `POST /v1/sessions/:id/messages` | Store an encrypted message and emit `update {seq}` to listeners |
| `GET /v1/sessions/:id/messages?after_seq=n` | List stored messages in `seq` order |
| `POST /v1/push-tokens` | Register an Expo push token for a session |

Socket.IO is served on path `/v1/updates` with two namespaces:

- `/session` (desktop agent): joins room `session:<id>`; relays `permission-request` to the phone and receives `user-message` / `permission-response`.
- `/user` (phone): joins room `user:<id>`; receives `update` and `permission-request`, sends `user-message` and `permission-response`.

Data model (`prisma/schema.prisma`): `Session` (id, userId, workdir, encryptedDataKey), `Message` (sessionId, seq, role, JSON content, unique on `(sessionId, seq)`), `PushToken`.

`src/push/client.ts` contains an Expo push sender, but nothing calls it yet, and the app does not register a push token yet, so push notifications are scaffolding rather than a working feature.

Deployment files: `Dockerfile` (two-stage Node 20 image, runs `prisma db push` then `node dist/index.js`) and `fly.toml` for Fly.io.

### `packages/mobile`

Expo SDK 54 / React Native 0.81 app using `expo-router`, configured for iOS.

- `app/index.tsx`: pair by scanning the QR (`expo-camera`) or entering the four values by hand; saved sessions allow one-tap reconnect.
- `app/session/[id].tsx`: the live session. Listens for `update` on the `/user` socket, also polls `GET /messages` every 3 s while in the foreground, decrypts, de-duplicates by message id and merges consecutive agent text chunks into one bubble.
- `src/components/MessageBubble.tsx`: markdown text, collapsible tool call / result cards, file badges.
- `src/components/PermissionPrompt.tsx`: approve / deny sheet.
- `app/session/demo.tsx` + `src/demo/mockSession.ts`: a scripted, offline demo session (used for App Store review and for the screenshots in the README).
- `src/crypto/encryption.ts`: pure-JS crypto with `@noble/*` (no native modules), including a re-implementation of libsodium's `crypto_box_seal_open`.
- `src/store/sessions.ts`: Zustand store; saved sessions persist in AsyncStorage.

### `packages/wire`

Shared Zod schemas and types: `SessionEvent` (the decrypted event the phone renders), the encrypted envelope `{ t: 'encrypted', c }`, and ACP message shapes.

## Encryption

| Layer | Algorithm | Where |
|---|---|---|
| Per-session data key | 32 random bytes, sealed with libsodium `crypto_box_seal` (X25519 + XSalsa20-Poly1305) to the agent's identity public key | `desktop-agent/src/crypto/encryption.ts` |
| Message content | AES-256-GCM, 12-byte nonce; bundle = `version(1) ‖ nonce(12) ‖ ciphertext+tag`, base64 | both sides |
| Phone-side unseal | X25519 + BLAKE2b nonce + HSalsa20 + XSalsa20-Poly1305 via `@noble/*` | `mobile/src/crypto/encryption.ts` |

The desktop agent uses random nonces (Web Crypto). The phone builds nonces from the current timestamp plus a counter, because it avoids depending on a native random source.

## Message flow

```mermaid
sequenceDiagram
  autonumber
  participant V as vibe-acp
  participant A as desktop-agent
  participant R as relay-server
  participant M as mobile app
  A->>A: load or create X25519 identity (~/.vibe-bridge)
  A->>A: random 32-byte data key, sealed to own public key
  A->>R: POST /v1/sessions {encryptedDataKey, workdir}
  R-->>A: sessionId
  A->>V: initialize, session/new
  A->>A: print QR {relay URL, sessionId, token, secret key}
  M->>R: GET /v1/sessions/:id (scanned from QR)
  R-->>M: encryptedDataKey
  M->>M: crypto_box_seal_open with secret key -> data key
  M->>R: user-message {AES-GCM ciphertext} on /user
  R->>A: user-message on /session
  A->>V: session/prompt
  V-->>A: session/update notifications
  A->>R: POST /v1/sessions/:id/messages (ciphertext, seq)
  R-->>M: update {seq}
  M->>R: GET /v1/sessions/:id/messages
  M->>M: decrypt and render
```

### Permission round trip

```mermaid
sequenceDiagram
  participant V as vibe-acp
  participant A as desktop-agent
  participant R as relay-server
  participant M as mobile app
  V->>A: session/request_permission (JSON-RPC request, id n)
  A->>R: socket permission-request {requestId, tool, input}
  A->>R: POST message (encrypted permission-request event)
  M->>R: poll / update -> decrypt -> show prompt
  M->>R: permission-response {requestId, approved}
  R->>A: permission-response on /session
  A->>V: JSON-RPC result {approved} for id n
```

## Security model

What the design gives you:

- Message content (agent text, tool calls and results, your prompts) reaches the relay and the database only as AES-256-GCM ciphertext.
- The data key is sealed to a key pair that lives on your machine; the relay stores only the sealed form.
- The relay is self-hostable, so you choose who operates it.

What it does not give you (current limitations, worth knowing before you expose a relay to the internet):

- **One shared bearer token.** REST and both socket namespaces accept a single `AUTH_SECRET`. Anyone with it can create sessions and read any session's (encrypted) messages. There are no per-user accounts.
- **The QR code carries everything.** It contains the relay URL, session id, the bearer token and the identity **secret key** in plain JSON. Treat it like a password; anyone who photographs it can decrypt your sessions. The same values are printed to the terminal.
- **One identity for all sessions.** The secret key persists in `~/.vibe-bridge/identity.json` and is reused across sessions, so a leaked key opens past sessions stored on the relay too. Delete the file to rotate it.
- **Some metadata is plaintext.** The working directory path, message roles, sequence numbers and timestamps are stored in clear. The `permission-request` socket event also carries the tool name and input unencrypted (the persisted copy is encrypted).
- **No expiry.** Sessions and messages stay in the database until you delete them.
- If `AUTH_SECRET` is unset the relay falls back to `dev-secret`; always set it in production.

## Repository map

```
.
├── packages/
│   ├── wire/            shared Zod schemas and types
│   ├── relay-server/    Fastify + Socket.IO + Prisma relay, Dockerfile, fly.toml
│   ├── desktop-agent/   vibe-bridge CLI: ACP client, crypto, relay clients
│   └── mobile/          Expo app (expo-router screens, components, crypto, demo)
├── docs/
│   ├── ARCHITECTURE.md
│   ├── privacy-policy.md   App Store privacy policy
│   └── media/              README visuals
├── test-e2e.mjs         manual end-to-end script that plays the phone's role
└── .github/workflows/ci.yml
```

## Testing

- `pnpm test` runs Vitest in `desktop-agent` (ACP client framing, encryption round trips) and `relay-server` (session routes via `fastify.inject`).
- The relay tests need a reachable PostgreSQL in `DATABASE_URL` with the schema applied (`prisma db push`); CI starts a `postgres:16` service for this.
- `test-e2e.mjs` (root) and `packages/desktop-agent/test-e2e.ts` are manual scripts: run a bridge, then pass `SESSION_ID`, `SECRET_KEY` and `USER_TOKEN` from its output to act as the phone from a terminal.
- The mobile app has no automated tests; its demo session is the quickest way to exercise the UI.
