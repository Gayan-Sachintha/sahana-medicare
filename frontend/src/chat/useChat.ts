import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api, errMsg } from '../lib/api';
import type { Appointment, ChatMessage, Patient } from '../lib/types';

export type ChatAction = { type: 'free_days'; doctorId: number } | { type: 'propose'; sessionId: number; appointmentNo?: number } | { type: 'opd' };
type Stored = { id: number; key: string };

const storeKey = (mode: string) => `sm_chat_${mode}`;
const load = (mode: string): Stored | null => {
  try {
    const v = sessionStorage.getItem(storeKey(mode));
    return v ? (JSON.parse(v) as Stored) : null;
  } catch {
    return null;
  }
};
const save = (mode: string, v: Stored | null) => {
  try {
    if (v) sessionStorage.setItem(storeKey(mode), JSON.stringify(v));
    else sessionStorage.removeItem(storeKey(mode));
  } catch {
    /* ignore */
  }
};

let localId = -1;

export function useChat(mode: 'TEXT' | 'VOICE' = 'TEXT') {
  const { i18n } = useTranslation();
  const { setPatientSession, patient } = useAuth();
  const [session, setSession] = useState<Stored | null>(() => load(mode));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const starting = useRef<Promise<Stored> | null>(null);

  const headers = (s: Stored) => ({ 'x-chat-key': s.key });

  // resume an earlier chat in this tab
  useEffect(() => {
    const s = load(mode);
    if (!s) return;
    api<{ messages: ChatMessage[] }>(`/chat/sessions/${s.id}`, { headers: headers(s) })
      .then((r) => setMessages(r.messages))
      .catch(() => {
        save(mode, null);
        setSession(null);
      });
  }, [mode]);

  const ensure = useCallback(async () => {
    if (session) return session;
    if (!starting.current) {
      starting.current = api<{ id: number; key: string }>('/chat/sessions', { body: { language: i18n.language, inputMode: mode } }).then((r) => {
        const s = { id: r.id, key: r.key };
        save(mode, s);
        setSession(s);
        return s;
      });
    }
    try {
      return await starting.current;
    } finally {
      starting.current = null;
    }
  }, [session, i18n.language, mode]);

  const send = useCallback(
    async (input: { text?: string; action?: ChatAction; label?: string }) => {
      const shown = input.text ?? input.label;
      if (shown) setMessages((m) => [...m, { id: localId--, sender: 'PATIENT', messageText: shown, createdAt: new Date().toISOString() }]);
      setSending(true);
      setError(null);
      try {
        const s = await ensure();
        const r = await api<{ message: ChatMessage; language: string; provider: string }>(`/chat/sessions/${s.id}/messages`, {
          body: { text: input.text, action: input.action, inputMode: mode },
          headers: headers(s),
        });
        setProvider(r.provider);
        if (r.language && r.language !== i18n.language && input.text) void i18n.changeLanguage(r.language);
        setMessages((m) => [...m, r.message]);
        return r.message;
      } catch (e) {
        setError(errMsg(e));
        return null;
      } finally {
        setSending(false);
      }
    },
    [ensure, mode, i18n],
  );

  const confirm = useCallback(
    async (body: { sessionId: number; appointmentNo?: number; fullName?: string; phone?: string; code?: string }) => {
      const s = await ensure();
      const r = await api<{ appointment: Appointment; message: ChatMessage; token?: string; patient?: Patient }>(`/chat/sessions/${s.id}/confirm`, { body, headers: headers(s) });
      if (r.token && r.patient) setPatientSession(r.token, r.patient);
      setMessages((m) => [...m, r.message]);
      return r;
    },
    [ensure, setPatientSession],
  );

  const reset = useCallback(() => {
    save(mode, null);
    setSession(null);
    setMessages([]);
    setError(null);
  }, [mode]);

  return { messages, send, confirm, sending, error, reset, provider, signedIn: !!patient };
}
