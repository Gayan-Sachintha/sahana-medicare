import { useQuery } from '@tanstack/react-query';
import { Award, ChevronLeft, Globe, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { BookingPanel } from '../../components/BookingPanel';
import { StatusDot } from '../../components/DoctorBits';
import { dayName } from '../../components/schedule';
import { Avatar, Card, ErrorBox, Loading } from '../../components/ui';
import { api } from '../../lib/api';
import { LANG_LABEL, localName, time12 } from '../../lib/format';
import type { PublicDoctor } from '../../lib/types';

export default function DoctorProfile() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ['doctor', id], queryFn: () => api<PublicDoctor>(`/doctors/${id}`, { auth: 'none' }) });
  if (q.isLoading) return <Loading className="py-24" />;
  if (q.error || !q.data)
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorBox error={q.error} />
      </div>
    );
  const d = q.data;
  const bio = (i18n.language === 'si' ? d.bioSi : i18n.language === 'ta' ? d.bioTa : d.bioEn) || d.bioEn;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link to="/doctors" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
        <ChevronLeft className="size-4" /> {t('nav.doctors')}
      </Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar name={d.fullName} src={d.photoUrl} size={96} />
              <div>
                <h1 className="text-2xl font-extrabold">
                  {d.title} {d.fullName}
                </h1>
                <p className="mt-1 text-brand-700">{localName(d.specialty)}</p>
                <p className="mt-1 text-sm text-subtle">{d.qualifications}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
                  <StatusDot label={d.todayLabel} />
                  {d.experienceYears != null && (
                    <span className="inline-flex items-center gap-1">
                      <Award className="size-4" /> {t('doctors.experience', { years: d.experienceYears })}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Globe className="size-4" /> {d.languagesSpoken.map((x) => LANG_LABEL[x] ?? x).join(', ')}
                  </span>
                </div>
              </div>
            </div>
          </Card>
          {bio && (
            <Card className="p-6">
              <h2 className="font-bold">{t('doctors.about')}</h2>
              <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted">{bio}</p>
            </Card>
          )}
          <Card className="p-6">
            <h2 className="font-bold">{t('doctors.schedule')}</h2>
            <div className="mt-3 divide-y divide-line">
              {(d.schedule ?? []).map((s, i) => (
                <div key={i} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-semibold">{dayName(s.dayOfWeek)}</span>
                  <span className="text-muted">
                    {time12(s.startTime)} - {time12(s.endTime)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-subtle">
                    <MapPin className="size-3.5" /> {t('common.room')} {s.roomNo ?? '-'}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <Card className="self-start p-6 lg:sticky lg:top-24">
          <h2 className="mb-4 text-xl font-bold">{t('doctors.bookTitle')}</h2>
          <BookingPanel doctor={d} sessions={d.sessions ?? []} />
        </Card>
      </div>
    </div>
  );
}
