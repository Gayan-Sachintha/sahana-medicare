import clsx from 'clsx';
import { Sparkles } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatMessage } from '../lib/types';
import { ChatCardView } from './ChatCards';
import type { useChat } from './useChat';

/** Very small markdown: **bold** and line breaks. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : (
          <span key={i} className="whitespace-pre-line">
            {p}
          </span>
        ),
      )}
    </>
  );
}

export function Messages({ chat, greeting }: { chat: ReturnType<typeof useChat>; greeting: string }) {
  const { t } = useTranslation();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // scrollIntoView returns a Promise in newer browsers, so do not return it from the effect
    void end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chat.messages.length, chat.sending]);
  const lastBot = [...chat.messages].reverse().find((m) => m.sender === 'BOT')?.id;
  const all: ChatMessage[] = [{ id: 0, sender: 'BOT', messageText: greeting, createdAt: '' }, ...chat.messages];

  return (
    <div className="space-y-4">
      {all.map((m) => (
        <div key={m.id} className={clsx('flex gap-2.5', m.sender === 'PATIENT' && 'justify-end')}>
          {m.sender !== 'PATIENT' && (
            <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Sparkles className="size-4" />
            </div>
          )}
          <div className={clsx('min-w-0', m.sender === 'PATIENT' ? 'max-w-[80%]' : 'max-w-[92%] flex-1 sm:max-w-[85%]')}>
            <div className={clsx('inline-block rounded-2xl px-4 py-2.5 text-sm leading-relaxed', m.sender === 'PATIENT' ? 'rounded-tr-sm bg-brand-600 text-white' : 'rounded-tl-sm border border-line bg-white')}>
              <Rich text={m.messageText} />
            </div>
            {m.cards?.length ? (
              <div className="mt-2.5 space-y-2.5">
                {m.cards.map((c, i) => (
                  <ChatCardView key={i} card={c} h={{ send: (x) => void chat.send(x), confirm: chat.confirm, active: m.id === lastBot && !chat.sending }} />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ))}
      {chat.sending && (
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Sparkles className="size-4" />
          </div>
          <div className="flex items-center gap-1 rounded-2xl border border-line bg-white px-4 py-3" aria-label={t('chat.thinking')}>
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 animate-bounce rounded-full bg-brand-400" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
      )}
      {chat.error && <div className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{chat.error}</div>}
      <div ref={end} />
    </div>
  );
}
