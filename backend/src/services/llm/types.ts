import type { Language, Patient } from '@prisma/client';
import type { Tool, ToolContext } from '../chatbot/tools.js';

export type HistoryMessage = { role: 'user' | 'assistant'; text: string };

export type ProviderInput = {
  userText: string;
  history: HistoryMessage[];
  language: Language;
  patient: Patient | null;
  tools: Tool[];
  ctx: ToolContext;
  hospital: { name: string; phone: string; address: string };
  today: string;
  emergency: boolean;
  /** true when the reply will be read aloud by the voice assistant */
  voice?: boolean;
};

/** A chatbot "brain". Swap providers with LLM_PROVIDER in .env. */
export interface ChatProvider {
  name: string;
  reply(input: ProviderInput): Promise<string>;
}
