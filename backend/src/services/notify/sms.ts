import { config } from '../../config.js';
import { toIntl } from '../../lib/phone.js';

export interface SmsProvider {
  name: string;
  send(to: string, message: string): Promise<void>;
}

/** Development provider: prints the SMS to the server log. */
class ConsoleSms implements SmsProvider {
  name = 'console';
  async send(to: string, message: string) {
    console.log(`\n[SMS -> ${to}]\n${message}\n`);
  }
}

/** Notify.lk gateway (Sri Lanka). Unicode is supported, so Sinhala and Tamil messages work. */
class NotifyLkSms implements SmsProvider {
  name = 'notifylk';
  async send(to: string, message: string) {
    const params = new URLSearchParams({
      user_id: config.sms.notifyUserId,
      api_key: config.sms.notifyApiKey,
      sender_id: config.sms.notifySenderId,
      to: toIntl(to),
      message,
    });
    if (/[^\x00-\x7F]/.test(message)) params.set('type', 'unicode');
    const res = await fetch(`https://app.notify.lk/api/v1/send?${params.toString()}`);
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string };
    if (!res.ok || body.status !== 'success') throw new Error(`Notify.lk: ${body.message ?? res.statusText}`);
  }
}

export const sms: SmsProvider = config.sms.provider === 'notifylk' ? new NotifyLkSms() : new ConsoleSms();
