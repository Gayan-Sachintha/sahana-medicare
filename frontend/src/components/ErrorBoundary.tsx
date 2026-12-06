import { Component, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, WifiOff } from 'lucide-react';

type State = { error: Error | null };

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

/** Catches a crash in one page so the rest of the app keeps working, and shows a friendly message. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[page error]', error);
    // after a new version is deployed, old page files are gone: reload once to get the new ones
    if (CHUNK_ERROR.test(error.message)) {
      try {
        if (!sessionStorage.getItem('sm_chunk_reload')) {
          sessionStorage.setItem('sm_chunk_reload', '1');
          window.location.reload();
        }
      } catch {
        /* storage blocked */
      }
    }
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // moving to another page clears the error
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) return <PageError />;
    return this.props.children;
  }
}

function PageError() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="text-lg font-bold">{t('common.errPage')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
      >
        <RefreshCw className="size-4" /> {t('common.reload')}
      </button>
    </div>
  );
}

/** A small bar at the top of the screen while the device has no internet. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-sm font-medium text-white">
      <WifiOff className="size-4" /> {t('common.offline')}
    </div>
  );
}
