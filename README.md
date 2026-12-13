<div align="center">

# Vibe Mobile

**Follow and steer a Mistral Vibe coding session from your phone, end-to-end encrypted.**

[How it works](#how-it-works) · [Quickstart](#quickstart) · [Architecture](docs/ARCHITECTURE.md) · [Privacy policy](docs/privacy-policy.md)

<img src="docs/media/demo.webp" alt="Vibe Mobile demo: sending a prompt, watching tool calls stream in, approving a file edit" width="820">

</div>

Coding agents are good at running on their own for a while, and then they stop and ask "can I edit this file?", and if you are not sitting at the laptop the whole run just waits for you (which kind of defeats the point of letting it run on its own). So I built a small bridge for Mistral's Vibe CLI: the agent keeps working on my machine, and my phone gets the conversation, the tool calls and the permission prompts -> I can answer from wherever I am and the run carries on.

The part I cared about most was that the server in the middle should not be able to read any of it, so the messages are encrypted on the laptop and decrypted on the phone, and the relay mostly just moves blobs around. It works, but I am still not sure how much of my coding I actually want to steer from a five-inch screen.

## What it does

- Pairs a phone with a running `vibe-acp` session by scanning a QR code printed in the terminal (or by typing the values in).
- Streams the agent's replies, tool calls and tool results to the phone; replies render as markdown, tool calls as collapsible cards.
- Lets you send prompts from the phone and approve or deny permission requests.
- Encrypts message content with AES-256-GCM using a per-session key that only the desktop and the phone hold.
- Saves paired sessions on the phone for one-tap reconnect, and includes an offline demo session.

## Screenshots

<p align="center">
  <img src="docs/media/home.webp" alt="Home screen with Scan QR Code, Try Demo and manual connection fields" width="260">
  <img src="docs/media/session.webp" alt="Session with agent text, Bash tool call cards, a file badge and a markdown summary" width="260">
  <img src="docs/media/permission.webp" alt="Permission Required sheet asking to approve an Edit to src/index.ts" width="260">
</p>

The screenshots come from the app's built-in demo session; no real agent, project or credentials are shown.

## How it works

```mermaid
flowchart LR
  vibe["vibe-acp"] <-- "JSON-RPC (stdio)" --> agent["desktop-agent"]
  agent -- "ciphertext" --> relay["relay-server<br/>+ PostgreSQL"]
  relay -- "ciphertext" --> phone["mobile app"]
  phone -- "ciphertext" --> relay
  relay -- "ciphertext" --> agent
```

The **desktop agent** (`vibe-bridge`) spawns `vibe-acp` and talks to it over the Agent Client Protocol on stdio. It creates a session on the **relay**, encrypts every update before posting it, and prints a QR code with the pairing details. The **mobile app** scans it, unseals the session key, and from then on exchanges encrypted messages with the agent through the relay's REST API and Socket.IO. The relay stores ciphertext and some metadata in PostgreSQL.

The pairing QR contains the relay token and the decryption key, so treat it like a password. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) covers the protocol, the crypto and the current limits of the security model.

## Quickstart

Requirements: Node 22+, pnpm (the version is pinned in `package.json`), PostgreSQL, and the [Mistral Vibe CLI](https://github.com/mistralai/mistral-vibe), which provides `vibe-acp`.

```bash
git clone https://github.com/catancs/vibe-mobile
cd vibe-mobile
pnpm install
pnpm build
```

**1. Relay server**

```bash
cp .env.example packages/relay-server/.env   # set DATABASE_URL and AUTH_SECRET
cd packages/relay-server
pnpm db:push        # create the tables
pnpm dev            # http://localhost:3001
```

**2. Desktop agent**, pointed at the project you want the agent to work on:

```bash
cd packages/desktop-agent
RELAY_URL=http://localhost:3001 USER_TOKEN=<same value as AUTH_SECRET> pnpm dev /path/to/your/project
```

It prints a QR code plus the relay URL, session id, token and secret key. When `RELAY_URL` points at `localhost`, the QR uses your machine's LAN address instead so the phone can reach it.

**3. Phone**

```bash
pnpm --filter @vibe-mobile/mobile start
```

Open the app on an iPhone (Expo Go or a development build), tap **Scan QR Code** and point it at the terminal. **Try Demo** works without any of the above.

## Configuration

| Variable | Used by | Default | Meaning |
|---|---|---|---|
| `DATABASE_URL` | relay-server | none | PostgreSQL connection string |
| `AUTH_SECRET` | relay-server | `dev-secret` | Shared bearer token for REST and sockets; set your own |
| `PORT` | relay-server | `3001` | HTTP port |
| `RELAY_URL` | desktop-agent | the author's hosted relay | Relay base URL; set it to your own relay |
| `USER_TOKEN` | desktop-agent | none (required) | Must equal the relay's `AUTH_SECRET` |
| `VIBE_ACP_BIN` | desktop-agent | `vibe-acp` | Path to the `vibe-acp` binary |

Both services read a `.env` from the directory they run in; see [.env.example](.env.example). The agent's identity key pair is stored in `~/.vibe-bridge/identity.json`; delete it to rotate the key.

To deploy the relay, `packages/relay-server` includes a `Dockerfile` and a `fly.toml`. Set `DATABASE_URL` and `AUTH_SECRET` as secrets on the host.

## Development

```bash
pnpm build
pnpm test    # Vitest; the relay tests need DATABASE_URL pointing at a database with the schema pushed
```

CI runs the same steps against a PostgreSQL service on pushes to `master` and on pull requests.

## Project layout

```
packages/
  wire/            shared Zod schemas and types
  relay-server/    Fastify + Socket.IO + Prisma relay
  desktop-agent/   vibe-bridge CLI: ACP client, encryption, relay clients
  mobile/          Expo (React Native) iOS app
docs/              architecture, privacy policy, media
test-e2e.mjs       manual script that plays the phone's role from a terminal
```

## Licence

[MIT](LICENSE). Vibe Mobile is an independent project and is not affiliated with Mistral AI.
