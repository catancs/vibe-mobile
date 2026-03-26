import 'dotenv/config';
import { Bridge } from './bridge.js';

const config = {
  relayUrl: process.env.RELAY_URL ?? 'https://vibe-mobile-relay.fly.dev',
  userToken: process.env.USER_TOKEN ?? '',
  vibeAcpBin: process.env.VIBE_ACP_BIN ?? 'vibe-acp',
  workdir: process.argv[2] ?? process.cwd(),
};

if (!config.userToken) {
  console.error('Error: USER_TOKEN environment variable is required');
  console.error('  Set it in .env or export USER_TOKEN=<your-token>');
  process.exit(1);
}

const bridge = new Bridge(config);

process.on('SIGINT', () => {
  console.log('\nShutting down bridge...');
  bridge.stop();
  process.exit(0);
});

bridge.start().catch((err) => {
  console.error('Failed to start bridge:', err);
  process.exit(1);
});
