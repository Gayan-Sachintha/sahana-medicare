import { createApp } from './app.js';
import { checkConfig, config } from './config.js';
import { prisma } from './db.js';
import { startJobs, stopJobs } from './jobs.js';
import { getProvider } from './services/llm/index.js';

checkConfig();

process.on('unhandledRejection', (reason) => console.error('[process] unhandled promise rejection', reason));
process.on('uncaughtException', (err) => {
  // the process state is unknown after this, so log and exit; Docker / PM2 restarts it
  console.error('[process] uncaught exception', err);
  process.exit(1);
});

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Sahana Medicare API on http://localhost:${config.port}  (AI: ${getProvider().name}, SMS: ${config.sms.provider})`);
  startJobs();
});
server.requestTimeout = 60_000; // chatbot calls can take a while, anything longer is cut
server.headersTimeout = 65_000;

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`[process] ${signal} received, finishing open requests...`);
  stopJobs();
  const force = setTimeout(() => process.exit(1), 15_000);
  force.unref();
  server.close(async () => {
    await prisma.$disconnect().catch(() => undefined);
    console.log('[process] stopped cleanly');
    process.exit(0);
  });
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
