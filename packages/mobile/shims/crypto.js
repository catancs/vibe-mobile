// Shim for Node.js 'crypto' module used by libsodium's PRNG fallback in React Native.
// libsodium tries: (1) window/self.crypto.getRandomValues, (2) require('crypto').randomBytes
// React Native's Hermes exposes crypto on globalThis but libsodium may not find it via window/self.
// This shim provides randomBytes() using globalThis.crypto.getRandomValues.
exports.randomBytes = function randomBytes(size) {
  const buf = new Uint8Array(size);
  globalThis.crypto.getRandomValues(buf);
  return buf;
};
