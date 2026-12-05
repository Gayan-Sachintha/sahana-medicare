import clsx from 'clsx';
import { Accessibility, Keyboard, Mic, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LangSwitch } from '../../components/LangSwitch';
import { Messages } from '../../chat/Messages';
import { useChat } from '../../chat/useChat';
import { speak, stopSpeaking, useSpeechInput } from '../../chat/useSpeech';
import { LANG_LABEL } from '../../lib/format';

type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

export default function Voice() {
  const { t, i18n } = useTranslation();
  const chat = useChat('VOICE');
  const [phase, setPhase] = useState<Phase>('idle');
  const [muted, setMuted] = useState(false);
  const [typed, setTyped] = useState('');
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  async function ask(text: string) {
    setPhase('thinking');
    const m = await chat.send({ text });
    if (m && !mutedRef.current) {
      setPhase('speaking');
      speak(m.messageText, i18n.language, () => setPhase('idle'));
    } else setPhase('idle');
  }
  const speech = useSpeechInput(i18n.language, (s) => void ask(s));

  useEffect(() => {
    if (speech.listening) setPhase('listening');
    else if (phase === 'listening') setPhase('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech.listening]);
  useEffect(() => () => stopSpeaking(), []);

  const toggle = () => {
    if (phase === 'speaking') {
      stopSpeaking();
      setPhase('idle');
    }
    if (speech.listening) speech.stop();
    else speech.start();
  };

  const status = phase === 'listening' ? t('voice.sahanaListening') : phase === 'thinking' ? t('voice.sahanaThinking') : phase === 'speaking' ? t('voice.sahanaSpeaking') : t('voice.tapToStart');

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-3xl border border-line bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight">{t('voice.title')}</h1>
            <div className="flex items-center gap-2">
              <LangSwitch />
              <button onClick={() => setMuted((m) => !m)} className="rounded-lg p-2 text-subtle hover:bg-gray-100" aria-label="Sound">
                {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
              </button>
              <button
                onClick={() => {
                  stopSpeaking();
                  chat.reset();
                  setPhase('idle');
                }}
                className="rounded-lg p-2 text-subtle hover:bg-gray-100"
                aria-label={t('chat.newChat')}
              >
                <RotateCcw className="size-5" />
              </button>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center text-center">
            <SahanaOrb phase={phase} />
            <div className="mt-5 text-lg font-bold">{status}</div>
            <div className="mt-1 text-sm text-subtle">{t('voice.listening', { lang: LANG_LABEL[i18n.language] })}</div>
            {chat.messages.length === 0 && <p className="mt-4 max-w-md rounded-2xl bg-brand-50 px-4 py-3 text-sm text-brand-900">{t('voice.greeting')}</p>}
            {speech.supported ? (
              <button
                onClick={toggle}
                disabled={phase === 'thinking'}
                className={clsx('relative mt-6 grid size-20 place-items-center rounded-full text-white shadow-lg transition disabled:opacity-60', speech.listening ? 'bg-red-500' : 'bg-brand-600 hover:bg-brand-700')}
                aria-label={speech.listening ? t('chat.stop') : t('chat.voice')}
              >
                {speech.listening && <span className="pulse-ring absolute inset-0 rounded-full bg-red-400" />}
                {speech.listening ? <Square className="relative size-7" /> : <Mic className="relative size-8" />}
              </button>
            ) : (
              <p className="mt-6 max-w-md rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{t('voice.notSupported')}</p>
            )}
            {speech.listening && <p className="mt-3 text-xs text-subtle">{t('voice.tapToStop')}</p>}
            {speech.error === 'not-allowed' && <p className="mt-3 text-sm text-red-600">{t('voice.micBlocked')}</p>}
            {speech.interim && <p className="mt-4 max-w-lg text-base font-medium text-ink">“{speech.interim}”</p>}

            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <span className="self-center text-xs text-subtle">{t('voice.orTap')}</span>
              {[t('voice.q1'), t('voice.q2'), t('voice.q3'), t('voice.q4')].map((q) => (
                <button key={q} onClick={() => void ask(q)} disabled={phase === 'thinking'} className="rounded-full border border-brand-200 px-3 py-1.5 text-sm text-brand-800 hover:bg-brand-50">
                  {q}
                </button>
              ))}
            </div>
            <form
              className="mt-4 flex w-full max-w-md items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim()) void ask(typed.trim());
                setTyped('');
              }}
            >
              <Keyboard className="size-4 shrink-0 text-subtle" />
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('voice.typeInstead')} className="flex-1 border-b border-line bg-transparent py-1.5 text-sm outline-none focus:border-brand-500" />
            </form>
          </div>

          {chat.messages.length > 0 && (
            <div className="mt-8 border-t border-line pt-6">
              <h2 className="mb-4 text-xs font-bold tracking-wide text-subtle uppercase">{t('voice.transcript')}</h2>
              <Messages chat={chat} greeting={t('voice.greeting')} />
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-white p-5">
            <p className="text-sm text-muted">{t('voice.hint')}</p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center gap-2 font-bold">
              <Accessibility className="size-5 text-brand-700" /> {t('voice.accessTitle')}
            </div>
            <p className="mt-2 text-sm text-muted">{t('voice.accessText')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** The "Sahana" bot character: a friendly face that changes with the state. */
function SahanaOrb({ phase }: { phase: Phase }) {
  return (
    <div className="relative grid size-40 place-items-center">
      {(phase === 'listening' || phase === 'speaking') && <span className="pulse-ring absolute inset-0 rounded-full bg-brand-300" />}
      <div className={clsx('relative grid size-36 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 shadow-xl shadow-brand-900/20 transition', phase === 'thinking' && 'animate-pulse')}>
        <svg viewBox="0 0 100 100" className="size-24" aria-hidden>
          <circle cx="36" cy="44" r="6" fill="white" />
          <circle cx="64" cy="44" r="6" fill="white" />
          {phase === 'speaking' ? (
            <ellipse cx="50" cy="66" rx="10" ry="7" fill="white">
              <animate attributeName="ry" values="3;8;3" dur="0.5s" repeatCount="indefinite" />
            </ellipse>
          ) : phase === 'thinking' ? (
            <path d="M40 66 h20" stroke="white" strokeWidth="5" strokeLinecap="round" />
          ) : (
            <path d="M36 62 q14 12 28 0" stroke="white" strokeWidth="5" fill="none" strokeLinecap="round" />
          )}
        </svg>
        <span className="absolute -bottom-2 rounded-full bg-white px-3 py-0.5 text-xs font-bold text-brand-700 shadow">Sahana</span>
      </div>
    </div>
  );
}
