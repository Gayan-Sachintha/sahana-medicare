import clsx from 'clsx';
import { ArrowUp, Mic, RotateCcw, ShieldAlert, Sparkles, Square } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LangSwitch } from '../../components/LangSwitch';
import { Messages } from '../../chat/Messages';
import { useChat } from '../../chat/useChat';
import { useSpeechInput } from '../../chat/useSpeech';
import { api } from '../../lib/api';
import type { PublicQueue } from '../../lib/types';

export default function Assistant() {
  const { t, i18n } = useTranslation();
  const chat = useChat('TEXT');
  const [text, setText] = useState('');
  const speech = useSpeechInput(i18n.language, (s) => void chat.send({ text: s }));
  const opd = useQuery({ queryKey: ['opd-live'], queryFn: () => api<PublicQueue & { open: boolean }>('/opd/live', { auth: 'none' }), refetchInterval: 60_000 });

  const submit = () => {
    const v = text.trim();
    if (!v || chat.sending) return;
    setText('');
    void chat.send({ text: v });
  };
  const starters = [t('home.previewUser'), t('voice.q4'), t('voice.q2'), t('nav.services')];

  return (
    <div className="mx-auto grid h-[calc(100dvh-4rem)] max-w-7xl gap-6 px-0 sm:px-6 lg:grid-cols-[1fr_340px] lg:py-6">
      <section className="flex min-h-0 flex-col overflow-hidden border-line bg-white sm:rounded-2xl sm:border">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <div className="grid size-10 place-items-center rounded-xl bg-brand-600 text-white">
            <Sparkles className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold">{t('chat.title')}</div>
            <div className="truncate text-xs text-subtle">
              {t('chat.subtitle')}
              {chat.provider === 'offline' || chat.provider === 'offline-fallback' ? ` · ${t('chat.offline')}` : ''}
            </div>
          </div>
          <LangSwitch className="hidden sm:inline-flex" />
          <button onClick={chat.reset} className="rounded-lg p-2 text-subtle hover:bg-gray-100" title={t('chat.newChat')} aria-label={t('chat.newChat')}>
            <RotateCcw className="size-4" />
          </button>
        </header>

        {opd.data?.open && (
          <div className="flex items-center justify-between gap-3 border-b border-line bg-brand-50 px-4 py-2 text-xs text-brand-900">
            <span>{t('chat.opdStrip', { min: opd.data.stats.newArrivalWaitMins })}</span>
            <Link to="/queue" className="shrink-0 font-semibold underline">
              {t('nav.queue')}
            </Link>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto bg-page/60 px-3 py-5 sm:px-5">
          <Messages chat={chat} greeting={t('chat.hello')} />
          {chat.messages.length === 0 && (
            <div className="mt-5 flex flex-wrap gap-2 pl-10">
              {starters.map((s) => (
                <button key={s} onClick={() => void chat.send({ text: s })} className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-sm text-brand-800 hover:bg-brand-50">
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-line bg-white p-3">
          {speech.listening && <div className="mb-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">{speech.interim || t('chat.listening')}</div>}
          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={t('chat.placeholder')}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100"
            />
            {speech.supported && (
              <button
                onClick={speech.listening ? speech.stop : speech.start}
                className={clsx('grid size-11 shrink-0 place-items-center rounded-xl border transition', speech.listening ? 'border-red-200 bg-red-50 text-red-600' : 'border-line text-muted hover:bg-gray-50')}
                aria-label={speech.listening ? t('chat.stop') : t('chat.voice')}
              >
                {speech.listening ? <Square className="size-4" /> : <Mic className="size-5" />}
              </button>
            )}
            <button onClick={submit} disabled={!text.trim() || chat.sending} className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white disabled:opacity-40" aria-label={t('chat.send')}>
              <ArrowUp className="size-5" />
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-subtle">{t('common.notADiagnosis')} · {t('common.noOnlinePayment')}</p>
        </div>
      </section>

      <aside className="hidden space-y-4 overflow-y-auto lg:block">
        <div className="rounded-2xl border border-line bg-white p-5">
          <h2 className="font-bold">{t('chat.howTitle')}</h2>
          <ol className="mt-4 space-y-4">
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{n}</span>
                <div>
                  <div className="text-sm font-semibold">{t(`chat.s${n}t`)}</div>
                  <div className="mt-0.5 text-xs text-subtle">{t(`chat.s${n}d`)}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <div className="flex items-center gap-2 font-bold text-red-800">
            <ShieldAlert className="size-5" /> {t('chat.safetyTitle')}
          </div>
          <p className="mt-2 text-sm text-red-800/90">{t('chat.safetyText')}</p>
        </div>
      </aside>
    </div>
  );
}
