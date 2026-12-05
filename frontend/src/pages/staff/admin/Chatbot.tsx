import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Bot, FileText, Headphones, Mic, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Stat, Tabs, Textarea, Toast } from '../../../components/ui';
import { useToast } from '../../../components/useToast';
import { api, errMsg } from '../../../lib/api';
import { dateTime } from '../../../lib/format';

type Stats = { conversationsToday: number; conversationsYesterday: number; chatBookings: number; allBookings: number; voiceBookings: number; voiceByLang: Record<string, number>; handovers: number; provider: string; model: string | null };
type Conv = { id: number; startedAt: string; language: string; inputMode: string; provider: string | null; patient: { fullName: string; phone: string } | null; firstMessage: string; outcome: string; bookedWith: string | null; handoverReason: string | null; messages: { sender: string; messageText: string; detectedIntent: string | null; createdAt: string }[] };
type Doc = { id: number; title: string; language: string; size: number; preview: string; updatedAt: string; uploadedBy: { fullName: string } | null };
const OUT: Record<string, 'green' | 'blue' | 'red' | 'amber' | 'gray'> = { BOOKED: 'green', QUEUE: 'blue', EMERGENCY: 'red', HANDOVER: 'amber', CHAT: 'gray' };

export default function Chatbot() {
  const [tab, setTab] = useState<'conversations' | 'knowledge'>('conversations');
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState<Conv | null>(null);
  const stats = useQuery({ queryKey: ['bot-stats'], queryFn: () => api<Stats>('/admin/chatbot/stats') });
  const conv = useQuery({ queryKey: ['bot-conv', filter], queryFn: () => api<Conv[]>(`/admin/chatbot/conversations?filter=${filter}`), enabled: tab === 'conversations' });
  const s = stats.data;
  return (
    <div>
      <PageHeader
        title="AI chatbot"
        subtitle={s ? `Provider: ${s.provider === 'anthropic' ? `Claude API (${s.model})` : 'offline rule-based assistant'} · knowledge base answers come from the documents below` : ''}
      />
      {s && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Conversations today" value={s.conversationsToday} sub={`${s.conversationsYesterday} yesterday`} icon={<Bot className="size-5" />} />
          <Stat label="Booked in chat today" value={s.chatBookings} sub={`of ${s.allBookings} bookings today`} tone="sky" />
          <Stat label="Voice bookings today" value={s.voiceBookings} sub={Object.entries(s.voiceByLang).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(' · ') || 'none yet'} icon={<Mic className="size-5" />} tone="violet" />
          <Stat label="Handed to staff (7 days)" value={s.handovers} icon={<Headphones className="size-5" />} tone="amber" />
        </div>
      )}
      <Tabs className="mt-6 mb-4" value={tab} onChange={setTab} items={[{ value: 'conversations', label: 'Conversations' }, { value: 'knowledge', label: 'Knowledge base (RAG)' }]} />
      {tab === 'knowledge' ? (
        <Knowledge />
      ) : (
        <>
          <Select className="mb-3 w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All conversations</option>
            <option value="booked">Ended in a booking</option>
            <option value="handover">Handed to staff</option>
            <option value="emergency">Emergency signs</option>
          </Select>
          <Card className="overflow-x-auto">
            {conv.isLoading ? (
              <Loading />
            ) : (
              <table className="table-base">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Patient</th>
                    <th>Lang</th>
                    <th>First message</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {conv.data?.map((c) => (
                    <tr key={c.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setOpen(c)}>
                      <td className="whitespace-nowrap text-subtle">{dateTime(c.startedAt)}</td>
                      <td>{c.patient?.fullName ?? <span className="text-subtle">Guest</span>}</td>
                      <td className="uppercase">
                        {c.language} {c.inputMode === 'VOICE' && <Mic className="inline size-3" />}
                      </td>
                      <td className="max-w-md truncate">{c.firstMessage}</td>
                      <td>
                        <Badge tone={OUT[c.outcome]}>{c.outcome.toLowerCase()}</Badge> {c.bookedWith && <span className="text-xs text-subtle">Dr. {c.bookedWith}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {conv.data?.length === 0 && <Empty>No conversations.</Empty>}
          </Card>
        </>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title={`Conversation · ${open?.patient?.fullName ?? 'Guest'}`} wide>
        {open?.handoverReason && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Handed over: {open.handoverReason}</p>}
        <div className="space-y-2">
          {open?.messages.map((m, i) => (
            <div key={i} className={clsx('flex', m.sender === 'PATIENT' && 'justify-end')}>
              <div className={clsx('max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line', m.sender === 'PATIENT' ? 'bg-brand-600 text-white' : 'bg-gray-100')}>
                {m.messageText}
                {m.detectedIntent && <div className="mt-1 text-[10px] opacity-60">intent: {m.detectedIntent}</div>}
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function Knowledge() {
  const qc = useQueryClient();
  const { toast, show, clear } = useToast();
  const list = useQuery({ queryKey: ['knowledge'], queryFn: () => api<Doc[]>('/admin/knowledge') });
  const [edit, setEdit] = useState<{ id?: number; title: string; content: string; language: string } | null>(null);
  const load = async (id: number) => {
    const d = await api<{ id: number; title: string; content: string; language: string }>(`/admin/knowledge/${id}`);
    setEdit(d);
  };
  const save = useMutation({
    mutationFn: () => (edit?.id ? api(`/admin/knowledge/${edit.id}`, { method: 'PUT', body: { title: edit.title, content: edit.content, language: edit.language } }) : api('/admin/knowledge', { body: edit })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['knowledge'] });
      setEdit(null);
      show('Saved. The chatbot uses it from the next message.');
    },
  });
  const del = useMutation({
    mutationFn: (id: number) => api(`/admin/knowledge/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['knowledge'] }),
  });
  const onFile = (f: File | undefined) => {
    if (!f) return;
    void f.text().then((content) => setEdit({ title: f.name.replace(/\.[^.]+$/, ''), content, language: 'en' }));
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button onClick={() => setEdit({ title: '', content: '', language: 'en' })}>
          <Plus className="size-4" /> New document
        </Button>
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold hover:bg-gray-50">
          <FileText className="size-4" /> Upload .txt / .md
          <input type="file" accept=".txt,.md,text/plain,text/markdown" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <span className="text-xs text-subtle">Hospital info, visiting hours, preparation notes, FAQs. Doctor names and times come live from the database.</span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {list.data?.map((d) => (
          <Card key={d.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <button className="text-left" onClick={() => void load(d.id)}>
                <div className="font-semibold">{d.title}</div>
                <div className="text-xs text-subtle">
                  {d.language.toUpperCase()} · {(d.size / 1000).toFixed(1)}k chars · {dateTime(d.updatedAt)}
                </div>
              </button>
              <button title="Delete" className="text-subtle hover:text-red-600" onClick={() => window.confirm(`Delete "${d.title}"?`) && del.mutate(d.id)}>
                <Trash2 className="size-4" />
              </button>
            </div>
            <p className="mt-2 line-clamp-3 text-xs text-muted">{d.preview}</p>
          </Card>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit document' : 'New document'} wide>
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
              <Field label="Title">
                <Input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
              </Field>
              <Field label="Language">
                <Select value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })}>
                  <option value="en">English</option>
                  <option value="si">Sinhala</option>
                  <option value="ta">Tamil</option>
                </Select>
              </Field>
            </div>
            <Field label="Content">
              <Textarea value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} className="min-h-72 font-mono text-xs" />
            </Field>
            {save.error && <p className="text-sm text-red-600">{errMsg(save.error)}</p>}
            <Button className="w-full" loading={save.isPending} onClick={() => save.mutate()}>
              Save
            </Button>
          </div>
        )}
      </Modal>
      <Toast msg={toast?.msg ?? null} tone={toast?.tone} onDone={clear} />
    </>
  );
}
