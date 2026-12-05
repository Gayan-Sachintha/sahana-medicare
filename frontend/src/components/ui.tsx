import clsx from 'clsx';
import { Loader2, X } from 'lucide-react';
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { initials } from '../lib/format';

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark';
export function Button({ variant = 'primary', size = 'md', loading, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' && 'h-9 px-3 text-sm',
        size === 'md' && 'h-11 px-4 text-sm',
        size === 'lg' && 'h-12 px-6 text-base',
        variant === 'primary' && 'bg-brand-600 text-white shadow-sm hover:bg-brand-700',
        variant === 'dark' && 'bg-brand-950 text-white hover:bg-brand-900',
        variant === 'secondary' && 'border border-line bg-white text-ink hover:bg-gray-50',
        variant === 'ghost' && 'text-brand-700 hover:bg-brand-50',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...p} className={clsx('rounded-2xl border border-line', !/(^|\s)bg-/.test(className ?? '') && 'bg-white', className)}>
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      {label && <span className="mb-1.5 block text-sm font-medium text-muted">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-subtle">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm outline-none transition placeholder:text-gray-400 focus:border-brand-500 focus:ring-4 focus:ring-brand-100 disabled:bg-gray-50';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={clsx(inputCls, className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={clsx(inputCls, 'min-h-24', className)} />;
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={clsx(inputCls, 'pr-8', className)}>
    {children}
  </select>
);

const tones = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/20',
  gray: 'bg-gray-100 text-gray-700 ring-gray-500/20',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
};
export type Tone = keyof typeof tones;
export function Badge({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset', tones[tone], className)}>{children}</span>;
}

export function Avatar({ name, src, size = 44, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  if (src) return <img src={src} alt="" className={clsx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />;
  return (
    <div className={clsx('grid shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700', className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials(name)}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-5 animate-spin text-brand-600', className)} />;
}

export function Loading({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={clsx('flex items-center justify-center gap-2 py-12 text-sm text-subtle', className)}>
      <Spinner /> {t('common.loading')}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const msg = error && typeof error === 'object' && 'message' in error ? String((error as { message: string }).message) : t('common.error');
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>{msg}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-semibold underline">
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

export function Empty({ children, icon }: { children?: ReactNode; icon?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-subtle">
      {icon}
      {children ?? t('common.nothingHere')}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className={clsx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-4">
          <h3 className="text-base font-bold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-subtle hover:bg-gray-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={clsx('inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1', className)}>
      {items.map((i) => (
        <button key={i.value} onClick={() => onChange(i.value)} className={clsx('rounded-lg px-3 py-1.5 text-sm font-semibold transition', value === i.value ? 'bg-white text-ink shadow-sm' : 'text-subtle hover:text-ink')}>
          {i.label}
        </button>
      ))}
    </div>
  );
}

export function Stat({ label, value, sub, icon, tone = 'brand' }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'brand' | 'amber' | 'violet' | 'sky' | 'red' }) {
  const bg = { brand: 'bg-brand-50 text-brand-700', amber: 'bg-amber-50 text-amber-700', violet: 'bg-violet-50 text-violet-700', sky: 'bg-sky-50 text-sky-700', red: 'bg-red-50 text-red-700' }[tone];
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm text-subtle">{label}</div>
          <div className="mt-2 text-2xl font-bold tracking-tight">{value}</div>
          {sub && <div className="mt-1 text-xs text-subtle">{sub}</div>}
        </div>
        {icon && <div className={clsx('grid size-10 shrink-0 place-items-center rounded-xl', bg)}>{icon}</div>}
      </div>
    </Card>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-subtle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Toast({ msg, tone = 'green', onDone }: { msg: string | null; tone?: 'green' | 'red'; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  if (!msg) return null;
  return <div className={clsx('fixed right-4 bottom-4 z-[60] rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg', tone === 'green' ? 'bg-brand-800' : 'bg-red-600')}>{msg}</div>;
}

export function statusTone(s: string): Tone {
  return (
    ({ BOOKED: 'blue', CHECKED_IN: 'violet', IN_CONSULTATION: 'amber', COMPLETED: 'green', CANCELLED: 'red', NO_SHOW: 'gray', PAID: 'green', UNPAID: 'amber', REFUNDED: 'red', REFUND_REQUESTED: 'amber', SENT: 'green', FAILED: 'red', PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', WAITING: 'blue', OPEN: 'green', CLOSED: 'gray' } as Record<string, Tone>)[s] ?? 'gray'
  );
}
