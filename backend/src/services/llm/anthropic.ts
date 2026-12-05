import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config.js';
import type { ChatProvider, ProviderInput } from './types.js';

const LANG_NAME = { si: 'Sinhala (සිංහල)', ta: 'Tamil (தமிழ்)', en: 'English' } as const;

function systemPrompt(p: ProviderInput) {
  return `You are "Sahana", the patient assistant of ${p.hospital.name}, a private hospital in Sri Lanka. Today is ${p.today} (Asia/Colombo).

Your job: understand what the patient feels, suggest the right specialty and doctor, show who is free, help them book a channeling appointment, answer questions about the hospital, and tell them the OPD queue status.

How to work:
- Reply in ${LANG_NAME[p.language]} unless the patient clearly writes in another language; then use their language. Use simple, warm, short sentences (2-4 sentences). Sri Lankan patients often mix Sinhala and English (Singlish); understand that.
- You are not a doctor. Never diagnose, never name a disease as certain, never suggest medicines or doses. Say which kind of specialist is best to check it.
- If the symptoms are too general to pick a specialty, ask 1-3 short follow-up questions first (other symptoms, how long, who the patient is: adult, child under 12, older than 65). Children go to Paediatrics.
- Danger signs (chest pain, trouble breathing, fainting, weakness or numbness on one side, heavy bleeding, seizures, suicidal thoughts, poisoning, severe injury): tell them to come to the Emergency Unit now or call 1990 Suwa Seriya ambulance, before anything else.
- Use the tools for every fact about doctors, sessions, free numbers, prices, services, hospital rules and the queue. Never invent doctors, times, numbers or prices. For hospital questions, call search_hospital_info and answer only from its results; if it has nothing, say you are not sure and offer hand_over_to_staff or the phone number ${p.hospital.phone}.
- The tools also show cards (doctor cards with times, day pickers, a booking confirmation card) to the patient, so do not repeat every time in text; mention the best option in one sentence.
- Booking: when the patient picks a session, call propose_booking. The patient must press "Confirm booking" on the card. Payment is always at the hospital counter; there is no online payment.
- Channeling numbers are given in order; the patient gets the next free number and an estimated time.
- If today does not suit them, call get_doctor_free_days.
- Patient signed in: ${p.patient ? `yes, ${p.patient.fullName}` : 'no (the confirmation card will ask for name and phone number)'}.
- Stay on hospital topics. Politely refuse anything unrelated.`;
}

export class AnthropicProvider implements ChatProvider {
  name = 'anthropic';
  private client = new Anthropic({ apiKey: config.llm.apiKey || undefined });

  async reply(p: ProviderInput): Promise<string> {
    const tools: Anthropic.Tool[] = p.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
    const messages: Anthropic.MessageParam[] = [];
    for (const h of p.history.slice(-16)) {
      const last = messages[messages.length - 1];
      if (last && last.role === h.role) last.content = `${last.content as string}\n${h.text}`;
      else messages.push({ role: h.role, content: h.text });
    }
    while (messages.length && messages[0].role !== 'user') messages.shift();
    let userText = p.userText;
    if (p.emergency) userText += '\n\n(System note: the safety filter detected possible danger signs in this message. Start with the emergency advice.)';
    messages.push({ role: 'user', content: userText });

    for (let step = 0; step < 6; step++) {
      const response = await this.client.messages.create({
        model: config.llm.model,
        max_tokens: 4000,
        system: systemPrompt(p),
        tools,
        messages,
        output_config: { effort: config.llm.effort },
      } as Anthropic.MessageCreateParamsNonStreaming);

      if (response.stop_reason === 'refusal') {
        return p.language === 'si'
          ? `සමාවන්න, මට එයට උදව් කළ නොහැක. කරුණාකර ${p.hospital.phone} අමතන්න.`
          : p.language === 'ta'
            ? `மன்னிக்கவும், இதற்கு என்னால் உதவ முடியாது. ${p.hospital.phone} அழைக்கவும்.`
            : `Sorry, I can't help with that. Please call ${p.hospital.phone}.`;
      }

      const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason !== 'tool_use' || !toolUses.length) {
        return response.content
          .filter((b): b is Anthropic.TextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
      }

      messages.push({ role: 'assistant', content: response.content });
      const results: Anthropic.ToolResultBlockParam[] = await Promise.all(
        toolUses.map(async (tu) => {
          const tool = p.tools.find((t) => t.name === tu.name);
          if (!tool) return { type: 'tool_result' as const, tool_use_id: tu.id, content: 'Unknown tool', is_error: true };
          try {
            const out = await tool.run((tu.input ?? {}) as Record<string, unknown>, p.ctx);
            return { type: 'tool_result' as const, tool_use_id: tu.id, content: JSON.stringify(out) };
          } catch (e) {
            return { type: 'tool_result' as const, tool_use_id: tu.id, content: e instanceof Error ? e.message : 'Tool failed', is_error: true };
          }
        }),
      );
      messages.push({ role: 'user', content: results });
    }
    return p.language === 'si' ? 'කරුණාකර නැවත උත්සාහ කරන්න.' : p.language === 'ta' ? 'மீண்டும் முயற்சிக்கவும்.' : 'Please try again.';
  }
}
