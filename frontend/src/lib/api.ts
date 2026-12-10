import i18n from '../i18n';

/** Small fetch wrapper. The token is kept in localStorage (staff and patient tokens are separate). */
export type ApiError = { status: number; message: string; details?: unknown };

const KEYS = { patient: 'sm_patient_token', staff: 'sm_staff_token' } as const;
export type TokenKind = keyof typeof KEYS;

export const tokens = {
  get: (k: TokenKind) => {
    try {
      return localStorage.getItem(KEYS[k]);
    } catch {
      return null;
    }
  },
  set: (k: TokenKind, v: string | null) => {
    try {
      if (v) localStorage.setItem(KEYS[k], v);
      else localStorage.removeItem(KEYS[k]);
    } catch {
      /* private mode */
    }
  },
};

/**
 * Where the API lives. Empty (default) = same site, /api (Docker + nginx, or the Vite dev proxy).
 * On Vercel set VITE_API_URL to the backend address, for example https://sahana-api.onrender.com
 */
export const API_BASE = `${String(import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')}/api`;

type Opts = { method?: string; body?: unknown; auth?: TokenKind | 'none'; headers?: Record<string, string>; timeoutMs?: number };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const kind = opts.auth ?? (path.startsWith('/staff') || path.startsWith('/admin') || path.startsWith('/doctor') || path.startsWith('/cashier') ? 'staff' : 'patient');
  if (kind !== 'none') {
    const t = tokens.get(kind);
    if (t) headers.authorization = `Bearer ${t}`;
  }
  // the AI chat can take longer than normal requests
  const timeoutMs = opts.timeoutMs ?? (path.startsWith('/chat') ? 70_000 : 20_000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timeout = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw { status: 0, message: i18n.t(timeout ? 'common.errTimeout' : 'common.errNetwork') } satisfies ApiError;
  }
  const text = await res.text();
  let data: { error?: string; details?: unknown } | null = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // not JSON: usually a proxy error page (502 / 504) while the API restarts
    data = null;
  }
  if (!res.ok) {
    const fallback = res.status >= 500 || res.status === 0 ? i18n.t('common.errServer') : res.statusText;
    const err: ApiError = { status: res.status, message: data?.error ?? fallback, details: data?.details };
    if (res.status === 401 && kind !== 'none') {
      tokens.set(kind, null);
      window.dispatchEvent(new CustomEvent('sm-logout', { detail: kind }));
    }
    throw err;
  }
  return data as T;
}

export const errMsg = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as ApiError).message) : 'Something went wrong');
