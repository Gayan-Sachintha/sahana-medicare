import { HeartPulse } from 'lucide-react';
import clsx from 'clsx';

export function Logo({ dark, small }: { dark?: boolean; small?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={clsx('grid place-items-center rounded-xl bg-brand-600 text-white', small ? 'size-8' : 'size-10')}>
        <HeartPulse className={small ? 'size-4' : 'size-5'} />
      </div>
      <div className="leading-tight">
        <div className={clsx('font-bold', small ? 'text-sm' : 'text-base', dark ? 'text-white' : 'text-ink')}>Sahana Medicare</div>
        {!small && <div className={clsx('text-xs', dark ? 'text-brand-200' : 'text-subtle')}>Sahana Hospital</div>}
      </div>
    </div>
  );
}
