import clsx from 'clsx';
import { useTranslation } from 'react-i18next';

const LANGS = [
  { v: 'en', l: 'EN' },
  { v: 'si', l: 'සිං' },
  { v: 'ta', l: 'தமி' },
] as const;

export function LangSwitch({ className }: { className?: string }) {
  const { i18n } = useTranslation();
  return (
    <div className={clsx('inline-flex rounded-xl border border-line bg-white p-0.5', className)}>
      {LANGS.map((x) => (
        <button
          key={x.v}
          onClick={() => void i18n.changeLanguage(x.v)}
          className={clsx('rounded-lg px-2.5 py-1 text-xs font-bold transition', i18n.language === x.v ? 'bg-brand-600 text-white' : 'text-subtle hover:text-ink')}
        >
          {x.l}
        </button>
      ))}
    </div>
  );
}
