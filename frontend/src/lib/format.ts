import i18n from '../i18n';

const locale = () => (i18n.language === 'si' ? 'si-LK' : i18n.language === 'ta' ? 'ta-LK' : 'en-GB');

export const money = (n: number | string | null | undefined) =>
  `Rs ${Number(n ?? 0).toLocaleString('en-LK', { maximumFractionDigits: 0 })}`;

export const lkr = (n: number | string | null | undefined) => `LKR ${Number(n ?? 0).toLocaleString('en-LK', { maximumFractionDigits: 0 })}`;

/** "16:30" -> "4:30 PM" */
export function time12(t?: string | null) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
}

const d = (s: string) => new Date(`${s}T12:00:00`);

export const dayShort = (s: string) => d(s).toLocaleDateString(locale(), { weekday: 'short' });
export const dayNum = (s: string) => d(s).getDate();
export const monShort = (s: string) => d(s).toLocaleDateString(locale(), { month: 'short' });
export const dateLong = (s: string) => d(s).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dateMed = (s: string) => d(s).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
export const dateTime = (iso: string | Date) => new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const clock = (iso: string | Date) => new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

export function todayLocal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}
export function addDays(s: string, n: number) {
  const x = new Date(`${s}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

export const initials = (name: string) =>
  name
    .replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

export const maskPhone = (p?: string | null) => (p ? `${p.slice(0, 3)} *** ${p.slice(-4)}` : '');

type Named = { nameEn?: string; nameSi?: string; nameTa?: string; name?: string };
export function localName(x: Named | null | undefined) {
  if (!x) return '';
  const l = i18n.language;
  if (l === 'si') return x.nameSi || x.nameEn || x.name || '';
  if (l === 'ta') return x.nameTa || x.nameEn || x.name || '';
  return x.nameEn || x.name || '';
}

export const LANG_LABEL: Record<string, string> = { si: 'සිංහල', en: 'English', ta: 'தமிழ்' };
