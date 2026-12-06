/** Normalise a Sri Lankan mobile number to 07XXXXXXXX. */
export function normalizePhone(p: string): string {
  const d = p.replace(/[^\d+]/g, '');
  if (d.startsWith('+94')) return '0' + d.slice(3);
  if (d.startsWith('94') && d.length === 11) return '0' + d.slice(2);
  if (d.length === 9 && d.startsWith('7')) return '0' + d;
  return d;
}

/** 94XXXXXXXXX format used by SMS gateways. */
export function toIntl(p: string): string {
  return '94' + normalizePhone(p).slice(1);
}

export function maskPhone(p: string): string {
  const n = normalizePhone(p);
  return `${n.slice(0, 3)} *** ${n.slice(-4)}`;
}
