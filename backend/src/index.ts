import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs.js';
import { getProvider } from './services/llm/index.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`Sahana Medicare API on http://localhost:${config.port}  (AI: ${getProvider().name}, SMS: ${config.sms.provider})`);
  startJobs();
});
