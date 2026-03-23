# Vibe Mobile

> Control your [Mistral Vibe CLI](https://github.com/mistralai/mistral-vibe) sessions from your iPhone.

Mobile companion for `vibe-acp` — monitor running agents, send messages, approve tool permissions, and get push notifications when your agent needs you. All communication is end-to-end encrypted.

## How It Works

```
iPhone  ←  Socket.IO  →  Relay Server  ←  Socket.IO  →  Desktop Agent  →  vibe-acp
```

The desktop agent spawns `vibe-acp`, bridges its session over the relay, and your phone controls it. The relay is a blind relay — it never sees plaintext.

## Packages

| Package | Description |
|---|---|
| `packages/wire` | Shared TypeScript types (ACP messages, session events, encryption) |
| `packages/relay-server` | Fastify + Socket.IO + PostgreSQL relay server |
| `packages/desktop-agent` | Node CLI that bridges `vibe-acp` ↔ relay |
| `packages/mobile` | Expo iOS app |

## Setup

### Prerequisites

- Node 22+, pnpm 9+
- PostgreSQL (local or hosted)
- [Mistral Vibe CLI](https://docs.mistral.ai/mistral-vibe/introduction) installed (`pip install mistral-vibe`)

### 1. Clone and install

```bash
git clone https://github.com/YOUR_HANDLE/vibe-mobile
cd vibe-mobile
pnpm install
```

### 2. Start the relay server

```bash
cp .env.example .env
# Edit .env: set DATABASE_URL and AUTH_SECRET

cd packages/relay-server
pnpm db:push          # create tables
pnpm dev              # starts on port 3001
```

### 3. Start the desktop agent

```bash
cd packages/desktop-agent
RELAY_URL=http://localhost:3001 USER_TOKEN=your-token pnpm dev /path/to/project
# Prints:
#   ✓ vibe-bridge started
#   Relay session ID: <session-id>
```

### 4. Connect from iPhone

Open the Vibe Mobile app, enter:
- Relay URL (e.g. `http://your-server:3001`)
- Session ID (printed by the desktop agent)
- Auth Token
- Secret Key (hex — from your local key pair)

Tap **Connect** and you're live.

## Self-Hosting

Deploy the relay server to any platform with PostgreSQL support:

```bash
# Railway / Fly.io / Render
# Set DATABASE_URL, PORT, AUTH_SECRET environment variables
# Run: pnpm db:push && pnpm start
```

The relay stores only encrypted blobs — it has no access to your code or conversations.

## Contributing

PRs welcome. Please open an issue first for significant changes.

## Support

This project is free and open source (MIT). If it saves you time, consider [sponsoring](https://github.com/sponsors/YOUR_HANDLE) ☕

## License

MIT
