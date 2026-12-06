import type { Language, Notification, NotificationType } from '@prisma/client';
import { prisma } from '../../db.js';
import { getSettings } from '../../lib/settings.js';
import { sms } from './sms.js';
import { sendEmail } from './email.js';
import { render } from './templates.js';
import { dateStr } from '../../lib/dates.js';
import { estimatedTime } from '../sessions.js';

async function deliver(n: Notification) {
  try {
    if (n.channel === 'SMS') await sms.send(n.recipient, n.message);
    else await sendEmail(n.recipient, n.subject ?? 'Sahana Medicare', n.message);
    return prisma.notification.update({ where: { id: n.id }, data: { status: 'SENT', sentAt: new Date(), attempts: { increment: 1 }, error: null } });
  } catch (e) {
    return prisma.notification.update({
      where: { id: n.id },
      data: { status: 'FAILED', attempts: { increment: 1 }, error: e instanceof Error ? e.message : String(e) },
    });
  }
}

type NotifyInput = {
  type: NotificationType;
  patientId?: number | null;
  phone?: string | null;
  email?: string | null;
  language: Language;
  vars: Record<string, string | number | undefined>;
  appointmentId?: number;
  queueEntryId?: number;
  smsOnly?: boolean;
};

/** Create SMS (and email, when the patient has one) notifications and send them. Never throws. */
export async function notify(input: NotifyInput) {
  try {
    const s = await getSettings();
    const { subject, body } = render(input.type, input.language, { phone: s.hospitalPhone, ...input.vars });
    const jobs: Promise<unknown>[] = [];
    const base = {
      patientId: input.patientId ?? null, appointmentId: input.appointmentId, queueEntryId: input.queueEntryId,
      type: input.type, language: input.language, subject, message: body,
    };
    if (input.phone && (s.smsEnabled || input.type === 'OTP')) {
      const n = await prisma.notification.create({ data: { ...base, channel: 'SMS', recipient: input.phone } });
      jobs.push(deliver(n));
    }
    if (input.email && s.emailEnabled && !input.smsOnly) {
      const n = await prisma.notification.create({ data: { ...base, channel: 'EMAIL', recipient: input.email } });
      jobs.push(deliver(n));
    }
    await Promise.all(jobs);
  } catch (e) {
    console.error('notify failed', e);
  }
}

export async function retryNotification(id: number) {
  const n = await prisma.notification.findUniqueOrThrow({ where: { id } });
  return deliver(n);
}

/** Describe an appointment for messages: "Dr. Nimal Perera (Cardiologist)" or a service name. */
export async function appointmentVars(appointmentId: number) {
  const a = await prisma.appointment.findUniqueOrThrow({
    where: { id: appointmentId },
    include: { patient: true, service: true, session: { include: { doctor: { include: { specialty: true } } } } },
  });
  const lang = a.patient.preferredLanguage;
  let what = '';
  let time = a.timeSlot ?? '';
  if (a.session) {
    const d = a.session.doctor;
    const spec = lang === 'si' ? d.specialty.nameSi : lang === 'ta' ? d.specialty.nameTa : d.specialty.nameEn;
    what = `${d.title} ${d.fullName} (${spec}), Room ${a.session.roomNo}`;
    time = estimatedTime(a.session.startTime, a.appointmentNo, d.avgConsultMins);
  }
  if (a.service) {
    const name = lang === 'si' ? a.service.nameSi : lang === 'ta' ? a.service.nameTa : a.service.name;
    what = a.session ? `${name} - ${what}` : name;
  }
  return {
    appointment: a,
    vars: { what, date: dateStr(a.bookingDate), time, no: a.appointmentNo, ref: a.referenceNo },
  };
}

export async function notifyAppointment(appointmentId: number, type: 'CONFIRM' | 'REMINDER' | 'CANCEL' | 'CLOSURE', extra: Record<string, string> = {}) {
  const { appointment: a, vars } = await appointmentVars(appointmentId);
  await notify({
    type, patientId: a.patientId, phone: a.patient.phone, email: a.patient.email, language: a.patient.preferredLanguage,
    vars: { ...vars, ...extra }, appointmentId,
  });
}
