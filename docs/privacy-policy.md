# Vibe Mobile Privacy Policy

**Last updated:** December 13, 2026

## Overview

Vibe Mobile is an open-source companion app that connects your phone to a desktop CLI agent session. This policy explains what data the app collects, how it's used, and how it's stored.

## Data Collection

### Data stored on your device
- **Session credentials** (session ID, relay URL, auth token, encryption keys) are stored locally using AsyncStorage for session reconnection. This data never leaves your device except when communicating with the relay server you connect to.

### Data transmitted to the relay server
- **Encrypted messages** between your phone and the desktop agent are transmitted through a relay server. All message content is end-to-end encrypted with AES-256-GCM before transmission (the per-session key itself is sealed with X25519 and XSalsa20-Poly1305). The relay server cannot read message contents.
- **Session metadata** (session ID, timestamps) is stored on the relay server to facilitate message delivery.

### Camera
- The camera is used solely for scanning QR codes to establish session connections. No images or video are stored or transmitted.

### Push Notifications
- If enabled, push notification tokens are sent to the relay server to deliver session notifications. No notification content is stored server-side.

## Data Sharing

Vibe Mobile does not sell, share, or transfer your data to third parties. Data is only transmitted between your device and the relay server you choose to connect to.

## Data Security

All message content is end-to-end encrypted. Encryption keys are generated locally and never sent to the relay server in plaintext. The relay server sees message content only in encrypted form; it does see session metadata such as the session ID, the working directory path, timestamps and, for permission requests, the name and input of the tool the agent wants to use.

## Data Retention

- Local session data can be deleted by removing saved sessions in the app or uninstalling the app.
- Server-side session data (encrypted messages and session metadata) is kept on the relay server until its operator deletes it; the relay does not expire sessions automatically.

## Open Source

Vibe Mobile is open source. You can review the full source code at https://github.com/catancs/vibe-mobile to verify these privacy practices.

## Contact

For privacy questions, open an issue at https://github.com/catancs/vibe-mobile/issues.

## Changes

We may update this policy. Changes will be posted to the GitHub repository.
