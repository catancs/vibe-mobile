import { defineConfig } from 'vitest/config';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export default defineConfig({
  resolve: {
    alias: {
      // Point at the CommonJS build wherever pnpm placed the package
      // (package-local or hoisted to the workspace root).
      'libsodium-wrappers': require.resolve('libsodium-wrappers'),
    },
  },
});
