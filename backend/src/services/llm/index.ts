import { config } from '../../config.js';
import { AnthropicProvider } from './anthropic.js';
import { OfflineProvider } from './offline.js';
import type { ChatProvider } from './types.js';

const offline = new OfflineProvider();
let primary: ChatProvider = offline;
if (config.llm.provider === 'anthropic') primary = new AnthropicProvider();

export function getProvider(): ChatProvider {
  return primary;
}

/** Used when the AI API fails (no internet, quota, bad key): the patient still gets an answer. */
export function getFallbackProvider(): ChatProvider {
  return offline;
}
