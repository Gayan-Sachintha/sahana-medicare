import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock, FileText, MapPin } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Card, Empty, ErrorBox, Loading, Modal, Tabs, statusTone } from '../../components/ui';
import { api, errMsg } from '../../lib/api';
import { dateLong, dateMed, lkr, localName, time12 } from '../../lib/format';
import type { Appointment } from '../../lib/types';
import { serviceName } from './Services';

type History = { id: number; createdAt: string; diagnosis: string | null; symptoms: string | null; followUpDate: string | null; doctor: { title: string; fullName: string; specialty: { nameEn: string; nameSi: string; nameTa: string } }; items: { id: number; medicineName: string; dosage: string; frequency: string; durationDays: number }[] };

export default function MyBookings() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'upcoming' | 'past' | 'history'>('upcoming');
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const q = useQuery({ queryKey: ['my-appointments'], queryFn: () => api<{ upcoming: Appointment[]; past: Appointment[] }>('/patient/appointments') });
  const hist = useQuery({ queryKey: ['my-history'], queryFn: () => api<History[]>('/patient/history'), enabled: tab === 'history' });
  const cancel = useMutation({
    mutationFn: (id: number) => api(`/patient/appointments/${id}/cancel`, { body: {} }),
    onSuccess: () => {
      setCancelling(null);
      void qc.invalidateQueries({ queryKey: ['my-appointments'] });
    },
  });

  const list = tab === 'upcoming' ? q.data?.upcoming : q.data?.past;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight">{t('bookings.title')}</h1>
      <Tabs
        className="mt-6"
        value={tab}
        onChange={setTab}
        items={[
          { value: 'upcoming', label: `${t('bookings.upcoming')}${q.data ? ` (${q.data.upcoming.length})` : ''}` },
          { value: 'past', label: t('bookings.past') },
          { value: 'history', label: t('bookings.history') },
        ]}
      />
      <div className="mt-6 space-y-3">
        {tab === 'history' ? (
          hist.isLoading ? (
            <Loading />
          ) : !hist.data?.length ? (
            <Card>
              <Empty />
            </Card>
          ) : (
            hist.data.map((c) => (
              <Card key={c.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold">
                    {c.doctor.title} {c.doctor.fullName} <span className="font-normal text-subtle">· {localName(c.doctor.specialty)}</span>
                  </div>
                  <span className="text-sm text-subtle">{dateMed(c.createdAt.slice(0, 10))}</span>
                </div>
                {c.diagnosis && (
                  <p className="mt-2 text-sm">
                    <b>{t('bookings.diagnosis')}:</b> {c.diagnosis}
                  </p>
                )}
                {c.items.length > 0 && (
                  <div className="mt-3 rounded-xl bg-gray-50 p-3">
                    <div className="mb-1 text-xs font-bold tracking-wide text-subtle uppercase">{t('bookings.medicines')}</div>
                    {c.items.map((m) => (
                      <div key={m.id} className="text-sm">
                        • <b>{m.medicineName}</b> {m.dosage} · {m.frequency} · {m.durationDays}d
                      </div>
                    ))}
                  </div>
                )}
                {c.followUpDate && (
                  <p className="mt-2 text-sm text-brand-700">
                    {t('bookings.followUp')}: {dateLong(c.followUpDate)}
                  </p>
                )}
              </Card>
            ))
          )
        ) : q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorBox error={q.error} onRetry={() => void q.refetch()} />
        ) : !list?.length ? (
          <Card>
            <Empty icon={<CalendarDays className="size-8 text-gray-300" />}>{t('bookings.none')}</Empty>
          </Card>
        ) : (
          list.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-bold">{a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : a.service ? serviceName(a.service, i18n.language) : ''}</div>
                  <div className="text-sm text-subtle">{a.doctor ? localName(a.doctor.specialty) : a.service?.category}</div>
                </div>
                <div className="flex gap-2">
                  <Badge tone={statusTone(a.status)}>{t(`bookings.${a.status}`)}</Badge>
                  <Badge tone={statusTone(a.paymentStatus)}>{a.paymentStatus === 'PAID' ? t('bookings.paid') : a.paymentStatus === 'REFUNDED' ? t('bookings.refunded') : t('bookings.unpaid')}</Badge>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4" /> {dateLong(a.date)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4" /> {time12(a.time)}
                  {a.appointmentNo != null && ` · #${a.appointmentNo}`}
                </span>
                {a.roomNo && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-4" /> {t('common.room')} {a.roomNo}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="size-4" /> {t('bookings.ref')} {a.referenceNo}
                </span>
              </div>
              {tab === 'upcoming' && a.currentNo != null && a.currentNo > 0 && <p className="mt-2 text-sm font-semibold text-brand-700">{t('bookings.nowServing', { no: a.currentNo })}</p>}
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <span className="text-sm">
                  {t('common.fee')}: <b>{lkr(a.price)}</b>
                </span>
                {tab === 'upcoming' && a.status === 'BOOKED' && (
                  <Button size="sm" variant="secondary" onClick={() => setCancelling(a)}>
                    {t('bookings.cancel')}
                  </Button>
                )}
              </div>
            </Card>
          ))
        )}
      </div>
      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title={t('bookings.cancel')}>
        <p className="text-sm text-muted">{t('bookings.cancelConfirm')}</p>
        {cancel.error && <p className="mt-3 text-sm text-red-600">{errMsg(cancel.error)}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setCancelling(null)}>
            {t('common.back')}
          </Button>
          <Button variant="danger" loading={cancel.isPending} onClick={() => cancelling && cancel.mutate(cancelling.id)}>
            {t('bookings.cancel')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
