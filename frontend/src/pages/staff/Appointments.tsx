import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, LogIn, PhoneCall, Search, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { TimeGrid } from '../../components/DoctorBits';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Toast, statusTone } from '../../components/ui';
import { useToast } from '../../components/useToast';
import { api, errMsg } from '../../lib/api';
import { addDays, dateMed, dayNum, dayShort, lkr, time12, todayLocal } from '../../lib/format';
import type { Appointment, Service, SessionAvailability } from '../../lib/types';
import { PatientPicker, type PatientChoice } from './PatientPicker';

type StaffDoctor = { id: number; title: string; fullName: string; specialty: string };
export const useStaffDoctors = () => useQuery({ queryKey: ['staff-doctors'], queryFn: () => api<StaffDoctor[]>('/staff/doctors'), staleTime: 300_000 });
const CH: Record<string, string> = { WEB: 'Web', CHATBOT: 'Chatbot', VOICE: 'Voice', PHONE: 'Phone', WALK_IN: 'Walk-in' };

export default function Appointments() {
  const qc = useQueryClient();
  const { staff } = useAuth();
  const { toast, show, clear } = useToast();
  const [date, setDate] = useState(todayLocal());
  const [doctorId, setDoctorId] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [booking, setBooking] = useState(false);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [reason, setReason] = useState('');
  const docs = useStaffDoctors();
  const params = new URLSearchParams({ date, ...(doctorId ? { doctorId } : {}), ...(status ? { status } : {}), ...(query ? { q: query } : {}) });
  const list = useQuery({ queryKey: ['staff-appts', params.toString()], queryFn: () => api<{ total: number; items: Appointment[] }>(`/staff/appointments?${params}`), refetchInterval: 30_000 });
  const act = useMutation({
    mutationFn: (x: { path: string; body?: unknown; method?: string }) => api(x.path, { body: x.body ?? {}, method: x.method }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['staff-appts'] });
      show('Saved');
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  const canBook = staff?.role !== 'DOCTOR';
  const canCancel = staff?.role === 'ADMIN' || staff?.role === 'RECEPTIONIST';
  const items = list.data?.items ?? [];
  const counts = { all: items.length, booked: items.filter((a) => a.status === 'BOOKED').length, in: items.filter((a) => a.status === 'CHECKED_IN').length, done: items.filter((a) => a.status === 'COMPLETED').length };

  return (
    <div>
      <PageHeader
        title="Appointments"
        subtitle={`${list.data?.total ?? 0} on ${dateMed(date)} · ${counts.booked} booked · ${counts.in} checked in · ${counts.done} completed`}
        actions={
          canBook && (
            <Button onClick={() => setBooking(true)}>
              <PhoneCall className="size-4" /> Phone / walk-in booking
            </Button>
          )
        }
      />
      <Card className="mb-4 grid gap-3 p-4 md:grid-cols-[160px_1fr_160px_1fr]">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          <option value="">All doctors</option>
          {docs.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} {d.fullName} · {d.specialty}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ').toLowerCase()}
            </option>
          ))}
        </Select>
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <Input className="pl-9" placeholder="Ref no, patient name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
      </Card>
      <Card className="overflow-x-auto">
        {list.isLoading ? (
          <Loading />
        ) : items.length === 0 ? (
          <Empty>No appointments for these filters.</Empty>
        ) : (
          <table className="table-base">
            <thead>
              <tr>
                <th>Ref</th>
                <th>No / time</th>
                <th>Patient</th>
                <th>Doctor / service</th>
                <th>Channel</th>
                <th>Fee</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-xs">{a.referenceNo}</td>
                  <td>
                    <div className="font-bold">{a.appointmentNo != null ? `#${a.appointmentNo}` : '-'}</div>
                    <div className="text-xs text-subtle">{time12(a.time)}</div>
                  </td>
                  <td>
                    <div className="font-medium">{a.patient.fullName}</div>
                    <div className="text-xs text-subtle">{a.patient.phone}</div>
                  </td>
                  <td>
                    <div>{a.doctor ? `${a.doctor.title} ${a.doctor.fullName}` : a.service?.name}</div>
                    <div className="text-xs text-subtle">{a.doctor ? `${a.doctor.specialty.nameEn}${a.roomNo ? ` · Room ${a.roomNo}` : ''}` : a.service?.category}</div>
                  </td>
                  <td>
                    <Badge tone="gray">{CH[a.bookingChannel] ?? a.bookingChannel}</Badge>
                  </td>
                  <td>
                    <div>{lkr(a.price)}</div>
                    <Badge tone={statusTone(a.paymentStatus)}>{a.paymentStatus.toLowerCase()}</Badge>
                  </td>
                  <td>
                    <Badge tone={statusTone(a.status)}>{a.status.replace('_', ' ').toLowerCase()}</Badge>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {a.status === 'BOOKED' && a.date === todayLocal() && staff?.role !== 'DOCTOR' && (
                      <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: `/staff/appointments/${a.id}/check-in` })}>
                        <LogIn className="size-4" /> Check in
                      </Button>
                    )}
                    {a.status === 'BOOKED' && a.date < todayLocal() && canCancel && (
                      <Button size="sm" variant="ghost" onClick={() => act.mutate({ path: `/staff/appointments/${a.id}/status`, method: 'PATCH', body: { status: 'NO_SHOW' } })}>
                        No-show
                      </Button>
                    )}
                    {(a.status === 'BOOKED' || a.status === 'CHECKED_IN') && canCancel && (
                      <button title="Cancel booking" className="ml-1 rounded-lg p-1.5 text-red-600 hover:bg-red-50" onClick={() => setCancelling(a)}>
                        <XCircle className="size-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <PhoneBooking open={booking} onClose={() => setBooking(false)} onDone={(a) => { setBooking(false); show(`Booked ${a.referenceNo} · #${a.appointmentNo ?? ''} · SMS sent`); void qc.invalidateQueries({ queryKey: ['staff-appts'] }); }} />
      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title={`Cancel ${cancelling?.referenceNo ?? ''}`}>
        <p className="text-sm text-muted">The patient gets an SMS. If they already paid, ask the cashier to request a refund.</p>
        <Field label="Reason" className="mt-4">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Patient called to cancel" />
        </Field>
        <Button
          variant="danger"
          className="mt-5 w-full"
          disabled={reason.trim().length < 2}
          loading={act.isPending}
          onClick={() => {
            if (cancelling) act.mutate({ path: `/staff/appointments/${cancelling.id}/cancel`, body: { reason } });
            setCancelling(null);
            setReason('');
          }}
        >
          Cancel booking
        </Button>
      </Modal>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

/** Admin 04b: staff enter a booking from a phone call or at the desk. */
export function PhoneBooking({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (a: Appointment) => void }) {
  const [kind, setKind] = useState<'doctor' | 'service'>('doctor');
  const [doctorId, setDoctorId] = useState('');
  const [sid, setSid] = useState<number | null>(null);
  const [no, setNo] = useState<number | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [sdate, setSdate] = useState(todayLocal());
  const [slot, setSlot] = useState<string | null>(null);
  const [channel, setChannel] = useState<'PHONE' | 'WALK_IN'>('PHONE');
  const [p, setP] = useState<PatientChoice>(null);
  const docs = useStaffDoctors();
  const avail = useQuery({ queryKey: ['avail', doctorId], queryFn: () => api<SessionAvailability[]>(`/doctors/${doctorId}/availability?days=21`, { auth: 'none' }), enabled: !!doctorId });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api<Service[]>('/services', { auth: 'none' }) });
  const slots = useQuery({ queryKey: ['service-slots', serviceId, sdate], queryFn: () => api<{ closed: boolean; slots: { time: string; free: number; past: boolean }[] }>(`/services/${serviceId}/slots?date=${sdate}`, { auth: 'none' }), enabled: !!serviceId });
  const sessions = (avail.data ?? []).filter((s) => s.label !== 'past' && s.status !== 'CANCELLED');
  const s = sessions.find((x) => x.sessionId === sid);
  const m = useMutation({
    mutationFn: () =>
      api<Appointment>('/staff/appointments', {
        body: {
          channel,
          ...(p && 'patientId' in p ? { patientId: p.patientId } : p ? { patient: p.patient } : {}),
          ...(kind === 'doctor' ? { sessionId: sid, appointmentNo: no ?? undefined } : { serviceId: Number(serviceId), date: sdate, timeSlot: slot }),
        },
      }),
    onSuccess: (a) => {
      setP(null);
      setSid(null);
      setNo(null);
      setSlot(null);
      onDone(a);
    },
  });
  const ready = !!p && (kind === 'doctor' ? !!sid : !!serviceId && !!slot);

  return (
    <Modal open={open} onClose={onClose} title="Phone / walk-in booking" wide>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Tabs value={kind} onChange={setKind} items={[{ value: 'doctor', label: 'Doctor channeling' }, { value: 'service', label: 'Lab / scan' }]} />
            <Select className="w-auto" value={channel} onChange={(e) => setChannel(e.target.value as 'PHONE')}>
              <option value="PHONE">Phone call</option>
              <option value="WALK_IN">Walk-in</option>
            </Select>
          </div>
          {kind === 'doctor' ? (
            <>
              <Field label="Doctor">
                <Select
                  value={doctorId}
                  onChange={(e) => {
                    setDoctorId(e.target.value);
                    setSid(null);
                    setNo(null);
                  }}
                >
                  <option value="">Choose a doctor</option>
                  {docs.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} {d.fullName} · {d.specialty}
                    </option>
                  ))}
                </Select>
              </Field>
              {doctorId && (avail.isLoading ? <Loading className="py-4" /> : sessions.length === 0 ? <p className="text-sm text-subtle">No sessions in the next 3 weeks.</p> : null)}
              {sessions.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {sessions.map((x) => (
                    <button
                      key={x.sessionId}
                      disabled={x.freeSlots === 0}
                      onClick={() => {
                        setSid(x.sessionId);
                        setNo(x.freeNumbers[0]?.no ?? null);
                      }}
                      className={`flex w-16 shrink-0 flex-col items-center rounded-xl border py-1.5 text-xs ${sid === x.sessionId ? 'border-brand-600 bg-brand-600 text-white' : x.freeSlots === 0 ? 'border-line text-gray-300' : 'border-line'}`}
                    >
                      <span>{dayShort(x.date)}</span>
                      <span className="text-base font-bold">{dayNum(x.date)}</span>
                      <span>{x.freeSlots} free</span>
                    </button>
                  ))}
                </div>
              )}
              {s && <TimeGrid s={s} value={no} onPick={(n) => setNo(n)} />}
            </>
          ) : (
            <>
              <Field label="Service">
                <Select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setSlot(null); }}>
                  <option value="">Choose a service</option>
                  {services.data?.filter((x) => !x.needsDoctor).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} · {lkr(x.price)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date">
                <Input type="date" min={todayLocal()} max={addDays(todayLocal(), 60)} value={sdate} onChange={(e) => { setSdate(e.target.value); setSlot(null); }} />
              </Field>
              {slots.data?.closed ? (
                <p className="text-sm text-subtle">Closed on this day.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {slots.data?.slots.filter((x) => !x.past).map((x) => (
                    <button key={x.time} disabled={!x.free} onClick={() => setSlot(x.time)} className={`rounded-lg border py-1.5 text-sm ${slot === x.time ? 'border-brand-600 bg-brand-600 text-white' : !x.free ? 'text-gray-300 line-through' : 'border-line'}`}>
                      {time12(x.time)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        <div className="space-y-4">
          <h4 className="text-sm font-bold">Patient</h4>
          <PatientPicker value={p} onChange={setP} />
          <div className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-800">No online payment. The patient pays at the counter on arrival. A confirmation SMS goes out automatically.</div>
          {m.error && <p className="text-sm text-red-600">{errMsg(m.error)}</p>}
          <Button className="w-full" size="lg" disabled={!ready} loading={m.isPending} onClick={() => m.mutate()}>
            <CheckCircle2 className="size-5" /> Confirm booking
          </Button>
        </div>
      </div>
    </Modal>
  );
}
