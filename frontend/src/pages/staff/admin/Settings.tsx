import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../auth/AuthContext';
import { Badge, Button, Card, Field, Input, Loading, Modal, PageHeader, Select, Tabs, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg, tokens } from '../../../lib/api';
import { dateTime } from '../../../lib/format';

type S = Record<string, string | number | boolean>;
type User = { id: number; fullName: string; email: string; phone: string | null; role: string; isActive: boolean; lastLoginAt: string | null };
type Audit = { id: number; action: string; tableName: string; recordId: string; oldValue: unknown; newValue: unknown; changedAt: string; user: { fullName: string; role: string } | null };

const LABELS: Record<string, [string, string?]> = {
  hospitalName: ['Hospital name'], hospitalPhone: ['Phone'], hospitalEmail: ['Email'], hospitalAddress: ['Address'],
  serviceOpenFrom: ['Lab/scan open from'], serviceOpenTo: ['Lab/scan open to'], bookingDaysAhead: ['Booking days ahead', 'How far ahead patients can book'],
  cancelCutoffHours: ['Cancel cut-off (hours)', 'Patients cannot cancel online closer than this'], reminderHoursBefore: ['Reminder SMS (hours before)'],
  opdAvgConsultMins: ['OPD minutes per patient', 'Used until real data is available'], queueAlertAhead: ['Queue SMS when this many ahead'],
  opdFee: ['OPD fee (LKR)'], opdDoctorSharePercent: ['OPD doctor share %'], smsEnabled: ['Send SMS'], emailEnabled: ['Send email'],
  chatbotCanBook: ['Chatbot can book'], voiceBookingEnabled: ['Voice booking on'], emergencyReply: ['Emergency warning in chat'], chatHandover: ['Chat can hand over to staff'],
};

export default function Settings() {
  const [tab, setTab] = useState<'settings' | 'users' | 'audit' | 'backups' | 'password'>('settings');
  return (
    <div>
      <PageHeader title="Settings & audit log" subtitle="Hospital settings, staff accounts and a record of every change." />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: 'settings', label: 'Settings' }, { value: 'users', label: 'Staff accounts' }, { value: 'audit', label: 'Audit log' }, { value: 'backups', label: 'Backups' }, { value: 'password', label: 'My password' }]} />
      {tab === 'settings' && <SettingsForm />}
      {tab === 'users' && <Users />}
      {tab === 'audit' && <AuditLog />}
      {tab === 'backups' && <Backups />}
      {tab === 'password' && <ChangePassword />}
    </div>
  );
}

function SettingsForm() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<{ settings: S; system: Record<string, string | boolean> }>('/admin/settings') });
  const [f, setF] = useState<S>({});
  useEffect(() => {
    if (q.data) setF(q.data.settings);
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api('/admin/settings', { method: 'PUT', body: f }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['info'] });
      show('Settings saved');
    },
    onError: (e) => show(errMsg(e), 'red'),
  });
  if (!q.data) return <Loading />;
  const sys = q.data.system;
  return (
    <>
      <Card className="mb-4 flex flex-wrap gap-2 p-4 text-sm">
        <Badge tone="brand">AI: {String(sys.aiProvider)}{sys.aiProvider === 'anthropic' ? ` (${sys.aiModel})` : ''}</Badge>
        <Badge tone="brand">SMS: {String(sys.smsProvider)}</Badge>
        <Badge tone={sys.emailConfigured ? 'brand' : 'gray'}>Email: {sys.emailConfigured ? 'configured' : 'not configured (logged only)'}</Badge>
        <Badge tone="brand">ML: {String(sys.mlServiceUrl)}</Badge>
        <span className="text-xs text-subtle">These come from the server .env file.</span>
      </Card>
      <Card className="p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Object.keys(LABELS).map((k) => {
            const [label, hint] = LABELS[k];
            const v = f[k];
            if (typeof v === 'boolean')
              return (
                <label key={k} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm">
                  <input type="checkbox" checked={v} onChange={(e) => setF({ ...f, [k]: e.target.checked })} className="size-4 accent-brand-600" /> {label}
                </label>
              );
            return (
              <Field key={k} label={label} hint={hint}>
                <Input type={typeof v === 'number' ? 'number' : k.includes('From') || k.includes('To') ? 'time' : 'text'} value={String(v ?? '')} onChange={(e) => setF({ ...f, [k]: typeof v === 'number' ? Number(e.target.value) : e.target.value })} />
              </Field>
            );
          })}
        </div>
        <Button className="mt-6" loading={save.isPending} onClick={() => save.mutate()}>
          Save settings
        </Button>
      </Card>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </>
  );
}

function Users() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const q = useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/admin/users') });
  const [edit, setEdit] = useState<(Partial<User> & { password?: string }) | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const { id, fullName, phone, role, isActive, password, email } = edit!;
      return id ? api(`/admin/users/${id}`, { method: 'PUT', body: { fullName, phone: phone ?? undefined, ...(role !== 'DOCTOR' ? { role } : {}), isActive, ...(password ? { password } : {}) } }) : api('/admin/users', { body: { fullName, email, phone: phone ?? undefined, role, password } });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      setEdit(null);
      show('Saved');
    },
  });
  return (
    <>
      <Button className="mb-3" onClick={() => setEdit({ role: 'RECEPTIONIST', isActive: true })}>
        <Plus className="size-4" /> Add staff account
      </Button>
      <Card className="overflow-x-auto">
        {q.isLoading ? (
          <Loading />
        ) : (
          <table className="table-base">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Last sign in</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {q.data?.map((u) => (
                <tr key={u.id}>
                  <td className="font-medium">{u.fullName}</td>
                  <td>{u.email}</td>
                  <td>
                    <Badge tone="brand">{u.role.toLowerCase()}</Badge>
                  </td>
                  <td className="text-subtle">{u.lastLoginAt ? dateTime(u.lastLoginAt) : 'never'}</td>
                  <td>
                    <Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'active' : 'disabled'}</Badge>
                  </td>
                  <td>
                    <Button size="sm" variant="ghost" onClick={() => setEdit(u)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.fullName}` : 'Add staff account'}>
        {edit && (
          <div className="grid gap-3">
            <Field label="Full name">
              <Input value={edit.fullName ?? ''} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input value={edit.email ?? ''} disabled={!!edit.id} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
            </Field>
            {edit.role !== 'DOCTOR' && (
              <Field label="Role">
                <Select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                  <option value="ADMIN">Admin</option>
                  <option value="RECEPTIONIST">Reception</option>
                  <option value="CASHIER">Cashier</option>
                </Select>
              </Field>
            )}
            <Field label={edit.id ? 'New password (leave empty to keep)' : 'Password (min 8)'}>
              <Input type="password" value={edit.password ?? ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
            </Field>
            {edit.id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> Account active
              </label>
            )}
            {save.error && <p className="text-sm text-red-600">{errMsg(save.error)}</p>}
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              Save
            </Button>
          </div>
        )}
      </Modal>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </>
  );
}

type BackupList = { configured: boolean; lastSuccess: string | null; files: { kind: string; name: string; sizeBytes: number; createdAt: string }[] };

function Backups() {
  const q = useQuery({ queryKey: ['backups'], queryFn: () => api<BackupList>('/admin/backups') });
  if (q.isLoading) return <Loading />;
  const d = q.data;
  const last = d?.files[0];
  const ageHours = last ? (Date.now() - new Date(last.createdAt).getTime()) / 3600_000 : Infinity;
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-bold">Database backups</h2>
          {!d?.configured ? <Badge tone="amber">Not set up</Badge> : ageHours <= 26 ? <Badge tone="green">Up to date</Badge> : <Badge tone="red">Last backup is old</Badge>}
        </div>
        <p className="mt-2 text-sm text-subtle">
          {d?.configured
            ? `A copy of the whole database is made every night at 2:00 AM and checked. 14 daily, 8 weekly and 12 monthly copies are kept. Last good backup: ${d.lastSuccess ?? 'none yet'}.`
            : 'Backups run with the "backup" service in docker-compose (see README, section Backups).'}
        </p>
      </Card>
      {!!d?.files.length && (
        <Card className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Made</th>
                <th>Type</th>
                <th>File</th>
                <th className="text-right">Size</th>
              </tr>
            </thead>
            <tbody>
              {d.files.map((f) => (
                <tr key={f.kind + f.name}>
                  <td className="whitespace-nowrap">{dateTime(f.createdAt)}</td>
                  <td>
                    <Badge tone={f.kind === 'daily' ? 'gray' : 'blue'}>{f.kind}</Badge>
                  </td>
                  <td className="font-mono text-xs">{f.name}</td>
                  <td className="text-right">{(f.sizeBytes / 1024 / 1024).toFixed(1)} MB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function AuditLog() {
  const [table, setTable] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Audit | null>(null);
  const q = useQuery({ queryKey: ['audit', table, page], queryFn: () => api<{ total: number; items: Audit[] }>(`/admin/audit?page=${page}${table ? `&table=${table}` : ''}`) });
  const pages = Math.ceil((q.data?.total ?? 0) / 50);
  return (
    <>
      <Select className="mb-3 w-auto" value={table} onChange={(e) => { setPage(1); setTable(e.target.value); }}>
        <option value="">All records</option>
        {['Payment', 'Appointment', 'Doctor', 'DoctorSchedule', 'DoctorLeave', 'DoctorSettlement', 'HospitalClosure', 'Service', 'Setting', 'User', 'Patient', 'OpdQueueEntry', 'KnowledgeDocument', 'MlModel'].map((t) => (
          <option key={t}>{t}</option>
        ))}
      </Select>
      <Card className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>Record</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {q.data?.items.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-subtle">{dateTime(a.changedAt)}</td>
                <td>
                  {a.user?.fullName ?? 'System'} <span className="text-xs text-subtle">{a.user?.role.toLowerCase()}</span>
                </td>
                <td>
                  <Badge tone={a.action.includes('refund') || a.action.includes('delete') || a.action.includes('cancel') ? 'red' : 'gray'}>{a.action}</Badge>
                </td>
                <td>
                  {a.tableName} #{a.recordId}
                </td>
                <td>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(a)}>
                    Details
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {pages}
          </span>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`${open?.action} · ${open?.tableName} #${open?.recordId}`} wide>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-bold text-subtle">Before</div>
            <pre className="max-h-96 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">{JSON.stringify(open?.oldValue, null, 2) ?? '-'}</pre>
          </div>
          <div>
            <div className="mb-1 text-xs font-bold text-subtle">After</div>
            <pre className="max-h-96 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">{JSON.stringify(open?.newValue, null, 2) ?? '-'}</pre>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function ChangePassword() {
  const { staff } = useAuth();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const m = useMutation({ mutationFn: () => api<{ ok: boolean; token?: string }>('/auth/staff/change-password', { body: { currentPassword: f.currentPassword, newPassword: f.newPassword }, auth: 'staff' }),
    onSuccess: (r) => {
      // the old token stops working after a password change; keep this browser signed in with the new one
      if (r.token) tokens.set('staff', r.token);
      setF({ currentPassword: '', newPassword: '', confirm: '' });
    },
  });
  return (
    <Card className="max-w-md p-6">
      <p className="mb-4 text-sm text-subtle">Signed in as {staff?.email}</p>
      <div className="space-y-3">
        <Field label="Current password">
          <Input type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
        </Field>
        <Field label="New password (min 8)">
          <Input type="password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
        </Field>
        <Field label="Repeat new password" error={f.confirm && f.confirm !== f.newPassword ? 'Does not match' : null}>
          <Input type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
        </Field>
        {m.error && <p className="text-sm text-red-600">{errMsg(m.error)}</p>}
        {m.isSuccess && <p className="text-sm text-brand-700">Password changed.</p>}
        <Button loading={m.isPending} disabled={f.newPassword.length < 8 || f.newPassword !== f.confirm} onClick={() => m.mutate()}>
          Change password
        </Button>
      </div>
    </Card>
  );
}
