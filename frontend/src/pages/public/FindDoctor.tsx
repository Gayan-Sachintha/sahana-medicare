import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { CalendarDays, Globe, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { BookingPanel } from '../../components/BookingPanel';
import { StatusDot } from '../../components/DoctorBits';
import { scheduleSummary } from '../../components/schedule';
import { Avatar, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, Select } from '../../components/ui';
import { api } from '../../lib/api';
import { LANG_LABEL, lkr, localName } from '../../lib/format';
import type { PublicDoctor, Specialty } from '../../lib/types';

export default function FindDoctor() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [lang, setLang] = useState('');
  const [spec, setSpec] = useState<number | 'today' | null>(params.get('specialty') ? Number(params.get('specialty')) : null);
  const selected = params.get('doctor') ? Number(params.get('doctor')) : null;
  const [mobileOpen, setMobileOpen] = useState(false);

  const specs = useQuery({ queryKey: ['specialties'], queryFn: () => api<Specialty[]>('/specialties', { auth: 'none' }) });
  const docs = useQuery({ queryKey: ['doctors', query], queryFn: () => api<PublicDoctor[]>(`/doctors${query ? `?q=${encodeURIComponent(query)}` : ''}`, { auth: 'none' }) });
  const detail = useQuery({ queryKey: ['doctor', selected], queryFn: () => api<PublicDoctor>(`/doctors/${selected}`, { auth: 'none' }), enabled: !!selected });

  const list = useMemo(() => {
    let l = docs.data ?? [];
    if (typeof spec === 'number') l = l.filter((d) => d.specialty.id === spec);
    if (spec === 'today') l = l.filter((d) => d.todayLabel === 'available' || d.todayLabel === 'few_left');
    if (lang) l = l.filter((d) => d.languagesSpoken.includes(lang));
    return l;
  }, [docs.data, spec, lang]);
  const todayCount = list.filter((d) => d.todayLabel === 'available' || d.todayLabel === 'few_left').length;

  const pick = (id: number) => {
    const p = new URLSearchParams(params);
    p.set('doctor', String(id));
    setParams(p, { replace: true });
    if (window.innerWidth < 1024) setMobileOpen(true);
  };

  const chips: { v: number | 'today' | null; l: string }[] = [
    { v: null, l: t('doctors.all') },
    ...(specs.data ?? []).filter((s) => (s._count?.doctors ?? 1) > 0).map((s) => ({ v: s.id, l: localName(s) })),
    { v: 'today', l: t('common.availableToday') },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight">{t('doctors.title')}</h1>
      <form
        className="mt-6 grid gap-3 md:grid-cols-[1fr_200px_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q.trim());
        }}
      >
        <Field label={t('doctors.searchLabel')}>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
            <Input className="pl-9" placeholder={t('doctors.searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Field>
        <Field label={t('doctors.langSpoken')}>
          <Select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="">{t('doctors.anyLanguage')}</option>
            <option value="si">සිංහල</option>
            <option value="ta">தமிழ்</option>
            <option value="en">English</option>
          </Select>
        </Field>
        <div className="flex items-end">
          <Button type="submit" className="w-full md:w-auto">
            {t('common.search')}
          </Button>
        </div>
      </form>
      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {chips.map((c) => (
          <button
            key={String(c.v)}
            onClick={() => setSpec(c.v)}
            className={clsx('shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition', spec === c.v ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-white text-muted hover:border-brand-300')}
          >
            {c.l}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_400px]">
        <div>
          <p className="mb-3 text-sm text-subtle">{t('doctors.count', { count: list.length, today: todayCount })}</p>
          {docs.isLoading ? (
            <Loading />
          ) : docs.error ? (
            <ErrorBox error={docs.error} onRetry={() => void docs.refetch()} />
          ) : list.length === 0 ? (
            <Card>
              <Empty>{t('doctors.noDoctors')}</Empty>
            </Card>
          ) : (
            <div className="space-y-3">
              {list.map((d) => (
                <button
                  key={d.id}
                  onClick={() => pick(d.id)}
                  className={clsx('flex w-full items-center gap-4 rounded-2xl border-2 bg-white p-4 text-left transition sm:p-5', selected === d.id ? 'border-brand-600' : 'border-transparent ring-1 ring-line hover:ring-brand-300')}
                >
                  <Avatar name={d.fullName} src={d.photoUrl} size={56} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">
                        {d.title} {d.fullName}
                      </span>
                      <StatusDot label={d.todayLabel} />
                    </div>
                    <div className="mt-0.5 text-sm text-subtle">
                      {localName(d.specialty)} · {d.qualifications}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="size-3.5" /> {scheduleSummary(d.schedule)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Globe className="size-3.5" /> {d.languagesSpoken.map((x) => LANG_LABEL[x] ?? x).join(', ')}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-bold">{lkr(d.price)}</div>
                    <div className="text-xs text-subtle">{t('common.payAtHospital')}</div>
                    <span className={clsx('mt-2 inline-block rounded-lg px-3 py-1 text-xs font-semibold', selected === d.id ? 'bg-brand-600 text-white' : 'border border-brand-600 text-brand-700')}>
                      {selected === d.id ? t('doctors.selected') : t('doctors.select')}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
        <Card className="hidden self-start p-6 shadow-sm lg:sticky lg:top-24 lg:block">
          <h2 className="mb-4 text-xl font-bold">{t('doctors.bookTitle')}</h2>
          {!selected ? <p className="text-sm text-subtle">{t('doctors.pickSession')}</p> : detail.data ? <BookingPanel doctor={detail.data} sessions={detail.data.sessions ?? []} /> : <Loading />}
        </Card>
      </div>
      <Modal open={mobileOpen && !!selected} onClose={() => setMobileOpen(false)} title={t('doctors.bookTitle')}>
        {detail.data ? <BookingPanel doctor={detail.data} sessions={detail.data.sessions ?? []} /> : <Loading />}
      </Modal>
    </div>
  );
}
