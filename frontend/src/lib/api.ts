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

type Opts = { method?: string; body?: unknown; auth?: TokenKind | 'none'; headers?: Record<string, string> };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const kind = opts.auth ?? (path.startsWith('/staff') || path.startsWith('/admin') || path.startsWith('/doctor') || path.startsWith('/cashier') ? 'staff' : 'patient');
  if (kind !== 'none') {
    const t = tokens.get(kind);
    if (t) headers.authorization = `Bearer ${t}`;
  }
  const res = await fetch(`/api${path}`, { method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'), headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err: ApiError = { status: res.status, message: data?.error ?? res.statusText, details: data?.details };
    if (res.status === 401 && kind !== 'none') {
      tokens.set(kind, null);
      window.dispatchEvent(new CustomEvent('sm-logout', { detail: kind }));
    }
    throw err;
  }
  return data as T;
}

export const errMsg = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as ApiError).message) : 'Something went wrong');
