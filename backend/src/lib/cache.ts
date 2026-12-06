/**
 * Tiny in-memory cache for busy public pages (doctor list, home page).
 * - Values live for a few seconds, so availability is never far behind.
 * - Many requests at the same moment share one database query.
 * - Bookings and cancellations clear it, so free numbers update at once.
 */
type Entry = { at: number; ttl: number; value: Promise<unknown> };
const store = new Map<string, Entry>();

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = load();
  store.set(key, { at: Date.now(), ttl: ttlMs, value });
  value.catch(() => store.delete(key)); // never keep a failure
  if (store.size > 500) store.delete(store.keys().next().value!);
  return value;
}

export function clearCache(prefix = '') {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
