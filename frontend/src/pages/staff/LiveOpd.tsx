import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { BellRing, Check, Plus, SkipForward, Sparkles, UserX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Stat, Toast } from '../../components/ui';
import { useToast } from '../../components/useToast';
import { api, errMsg } from '../../lib/api';
import { clock } from '../../lib/format';
import type { OpdSessionInfo, QueueStats } from '../../lib/types';
import { PatientPicker, type PatientChoice } from './PatientPicker';

type P = { id: number; fullName: string; phone: string };
type State = {
  session: OpdSessionInfo;
  nowServing: { id: number; token: string; patient: P; since: string | null; priority: string }[];
  waiting: { id: number; token: string; position: number; priority: string; arrivalTime: string; patient: P; predictedWaitMins: number; source: string }[];
  stats: QueueStats;
  updatedAt: string;
};
type Sess = OpdSessionInfo & { _count: { entries: number } };
const PRI: Record<string, 'red' | 'violet' | 'amber' | 'gray'> = { EMERGENCY: 'red', PREGNANT: 'violet', ELDERLY: 'amber', NORMAL: 'gray' };

export default function LiveOpd() {
  const qc = useQueryClient();
  const { staff } = useAuth();
  const { toast, show, clear } = useToast();
  const sessions = useQuery({ queryKey: ['opd-sessions'], queryFn: () => api<Sess[]>('/staff/opd/sessions'), refetchInterval: 30_000 });
  const [sid, setSid] = useState<number | null>(null);
  useEffect(() => {
    if (!sid && sessions.data?.length) setSid((sessions.data.find((s) => s.status === 'OPEN') ?? sessions.data[sessions.data.length - 1]).id);
  }, [sessions.data, sid]);
  const st = useQuery({ queryKey: ['opd-state', sid], queryFn: () => api<State>(`/staff/opd/sessions/${sid}/state`), enabled: !!sid, refetchInterval: 10_000 });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['opd-state'] });
    void qc.invalidateQueries({ queryKey: ['opd-sessions'] });
  };
  const act = useMutation({
    mutationFn: (x: { path: string; method?: string; body?: unknown }) => api(x.path, { method: x.method, body: x.body ?? {} }),
    onSuccess: refresh,
    onError: (e) => show(errMsg(e), 'red'),
  });
  const [adding, setAdding] = useState(false);
  const [opening, setOpening] = useState(false);
  const canEdit = staff?.role === 'ADMIN' || staff?.role === 'RECEPTIONIST';

  const d = st.data;
  return (
    <div>
      <PageHeader
        title="Live OPD queue"
        subtitle={d ? `${d.session.department} · ${d.session.shift.toLowerCase()} shift · updated ${clock(d.updatedAt)}` : 'Walk-in tokens, priorities and ML wait times'}
        actions={
          <>
            <Select value={sid ?? ''} onChange={(e) => setSid(Number(e.target.value))} className="w-auto">
              {sessions.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.department} · {s.shift} · {s.status}
                </option>
              ))}
            </Select>
            {canEdit && (
              <Button variant="secondary" onClick={() => setOpening(true)}>
                Open session
              </Button>
            )}
            {canEdit && d?.session.status === 'OPEN' && (
              <Button onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Issue token
              </Button>
            )}
          </>
        }
      />
      {sessions.data?.length === 0 && (
        <Card>
          <Empty>No OPD session today yet. Open one to start issuing tokens.</Empty>
        </Card>
      )}
      {st.isLoading && <Loading />}
      {d && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Waiting" value={d.stats.waitingCount} sub={`${d.stats.total} tokens today · last ${d.stats.lastToken ?? '-'}`} />
            <Stat label="Wait for a new walk-in" value={`~${d.stats.newArrivalWaitMins} min`} sub={d.stats.predictionSource === 'ml' ? `ML model ${d.stats.modelVersion ?? ''}` : 'Formula fallback (ML offline)'} tone="violet" icon={<Sparkles className="size-5" />} />
            <Stat label="Avg consult time" value={`${d.stats.avgConsultMins} min`} sub={`${d.session.doctorsOnDuty} doctor(s) on duty`} tone="sky" />
            <Stat label="Avg actual wait today" value={d.stats.avgActualWaitMins != null ? `${d.stats.avgActualWaitMins} min` : '-'} sub={`${d.stats.completedCount} completed`} tone="amber" />
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-[360px_1fr]">
            <Card className="bg-brand-950 p-6 text-white">
              <div className="text-xs font-bold tracking-wide text-brand-300 uppercase">Now serving</div>
              {d.nowServing.length === 0 && <p className="mt-3 text-brand-200">Nobody is with a doctor right now.</p>}
              {d.nowServing.map((n) => (
                <div key={n.id} className="mt-3 flex items-center justify-between rounded-xl bg-white/5 p-3">
                  <div>
                    <div className="text-3xl font-extrabold">{n.token}</div>
                    <div className="text-sm text-brand-200">
                      {n.patient.fullName} {n.since && `· since ${clock(n.since)}`}
                    </div>
                  </div>
                  {canEdit || staff?.role === 'DOCTOR' ? (
                    <Button size="sm" variant="secondary" onClick={() => act.mutate({ path: `/staff/opd/entries/${n.id}`, method: 'PATCH', body: { status: 'COMPLETED' } })}>
                      <Check className="size-4" /> Done
                    </Button>
                  ) : null}
                </div>
              ))}
              {d.session.status === 'OPEN' && (canEdit || staff?.role === 'DOCTOR') && (
                <Button className="mt-5 w-full" size="lg" loading={act.isPending} disabled={!d.waiting.length} onClick={() => act.mutate({ path: `/staff/opd/sessions/${d.session.id}/call-next` })}>
                  <BellRing className="size-5" /> Call next patient
                </Button>
              )}
              {canEdit && (
                <button
                  className="mt-4 w-full text-center text-xs text-brand-300 underline"
                  onClick={() => act.mutate({ path: `/staff/opd/sessions/${d.session.id}`, method: 'PATCH', body: { status: d.session.status === 'OPEN' ? 'CLOSED' : 'OPEN' } })}
                >
                  {d.session.status === 'OPEN' ? 'Close this session' : 'Re-open this session'}
                </button>
              )}
              {canEdit && (
                <div className="mt-4 flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-sm">
                  <span>Doctors on duty</span>
                  <div className="flex items-center gap-2">
                    <button className="size-7 rounded-lg bg-white/10" onClick={() => d.session.doctorsOnDuty > 1 && act.mutate({ path: `/staff/opd/sessions/${d.session.id}`, method: 'PATCH', body: { doctorsOnDuty: d.session.doctorsOnDuty - 1 } })}>
                      −
                    </button>
                    <b>{d.session.doctorsOnDuty}</b>
                    <button className="size-7 rounded-lg bg-white/10" onClick={() => act.mutate({ path: `/staff/opd/sessions/${d.session.id}`, method: 'PATCH', body: { doctorsOnDuty: d.session.doctorsOnDuty + 1 } })}>
                      +
                    </button>
                  </div>
                </div>
              )}
            </Card>

            <Card className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Token</th>
                    <th>Patient</th>
                    <th>Priority</th>
                    <th>Arrived</th>
                    <th>Predicted wait</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.waiting.map((w) => (
                    <tr key={w.id}>
                      <td className="text-subtle">{w.position}</td>
                      <td className="font-bold">{w.token}</td>
                      <td>
                        <div className="font-medium">{w.patient.fullName}</div>
                        <div className="text-xs text-subtle">{w.patient.phone}</div>
                      </td>
                      <td>
                        <Badge tone={PRI[w.priority]}>{w.priority.toLowerCase()}</Badge>
                      </td>
                      <td className="text-subtle">{clock(w.arrivalTime)}</td>
                      <td>
                        <span className={clsx('font-semibold', w.source === 'ml' ? 'text-violet-700' : '')}>~{w.predictedWaitMins} min</span>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {canEdit && (
                          <>
                            <button title="Skip (move later)" className="rounded-lg p-1.5 text-subtle hover:bg-gray-100" onClick={() => act.mutate({ path: `/staff/opd/entries/${w.id}`, method: 'PATCH', body: { status: 'SKIPPED' } })}>
                              <SkipForward className="size-4" />
                            </button>
                            <button title="Left without being seen" className="rounded-lg p-1.5 text-subtle hover:bg-gray-100" onClick={() => act.mutate({ path: `/staff/opd/entries/${w.id}`, method: 'PATCH', body: { status: 'LEFT' } })}>
                              <UserX className="size-4" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.waiting.length === 0 && <Empty>Nobody is waiting.</Empty>}
            </Card>
          </div>
        </>
      )}
      {sid && <AddToken open={adding} onClose={() => setAdding(false)} sessionId={sid} onDone={(m) => { setAdding(false); show(m); refresh(); }} />}
      <OpenSession open={opening} onClose={() => setOpening(false)} onDone={(id) => { setOpening(false); setSid(id); refresh(); }} />
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </div>
  );
}

function AddToken({ open, onClose, sessionId, onDone }: { open: boolean; onClose: () => void; sessionId: number; onDone: (msg: string) => void }) {
  const [p, setP] = useState<PatientChoice>(null);
  const [priority, setPriority] = useState('NORMAL');
  const m = useMutation({
    mutationFn: () => api<{ token: string; position: number; predictedWaitMins: number }>(`/staff/opd/sessions/${sessionId}/entries`, { body: { ...(p && 'patientId' in p ? { patientId: p.patientId } : p ? { patient: p.patient } : {}), priority } }),
    onSuccess: (r) => {
      setP(null);
      onDone(`Token ${r.token} issued · position ${r.position} · ~${r.predictedWaitMins} min`);
    },
  });
  return (
    <Modal open={open} onClose={onClose} title="Issue OPD token">
      <PatientPicker value={p} onChange={setP} />
      <Field label="Priority" className="mt-4">
        <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="NORMAL">Normal</option>
          <option value="ELDERLY">Elderly (60+)</option>
          <option value="PREGNANT">Pregnant mother</option>
          <option value="EMERGENCY">Emergency</option>
        </Select>
      </Field>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" disabled={!p} loading={m.isPending} onClick={() => m.mutate()}>
        Issue token & send SMS
      </Button>
    </Modal>
  );
}

function OpenSession({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: number) => void }) {
  const [f, setF] = useState({ department: 'General OPD', shift: '', roomNo: '', doctorsOnDuty: 2 });
  const m = useMutation({
    mutationFn: () => api<{ id: number }>('/staff/opd/sessions', { body: { department: f.department, ...(f.shift ? { shift: f.shift } : {}), ...(f.roomNo ? { roomNo: f.roomNo } : {}), doctorsOnDuty: f.doctorsOnDuty } }),
    onSuccess: (s) => onDone(s.id),
  });
  return (
    <Modal open={open} onClose={onClose} title="Open an OPD session">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Department">
          <Input value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} list="depts" />
          <datalist id="depts">
            <option value="General OPD" />
            <option value="Paediatric OPD" />
            <option value="Dental" />
          </datalist>
        </Field>
        <Field label="Shift">
          <Select value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })}>
            <option value="">Current shift</option>
            <option value="MORNING">Morning</option>
            <option value="EVENING">Evening</option>
            <option value="NIGHT">Night</option>
          </Select>
        </Field>
        <Field label="Room">
          <Input value={f.roomNo} onChange={(e) => setF({ ...f, roomNo: e.target.value })} />
        </Field>
        <Field label="Doctors on duty">
          <Input type="number" min={1} value={f.doctorsOnDuty} onChange={(e) => setF({ ...f, doctorsOnDuty: Number(e.target.value) })} />
        </Field>
      </div>
      {m.error && <p className="mt-3 text-sm text-red-600">{errMsg(m.error)}</p>}
      <Button className="mt-5 w-full" loading={m.isPending} onClick={() => m.mutate()}>
        Open session
      </Button>
    </Modal>
  );
}
