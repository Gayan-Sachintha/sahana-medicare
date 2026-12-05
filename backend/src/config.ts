import 'dotenv/config';

function bool(v: string | undefined, def = false) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-please-change',
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  tz: process.env.TZ_NAME ?? 'Asia/Colombo',
  isProd: process.env.NODE_ENV === 'production',
  llm: {
    provider: (process.env.LLM_PROVIDER ?? 'offline') as 'anthropic' | 'offline',
    apiKey: process.env.ANTHROPIC_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'claude-opus-5-5',
    effort: (process.env.LLM_EFFORT ?? 'low') as 'low' | 'medium' | 'high',
  },
  sms: {
    provider: (process.env.SMS_PROVIDER ?? 'console') as 'console' | 'notifylk',
    notifyUserId: process.env.NOTIFYLK_USER_ID ?? '',
    notifyApiKey: process.env.NOTIFYLK_API_KEY ?? '',
    notifySenderId: process.env.NOTIFYLK_SENDER_ID ?? 'NotifyDEMO',
  },
  otpDevEcho: bool(process.env.OTP_DEV_ECHO, process.env.NODE_ENV !== 'production'),
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'Sahana Medicare <no-reply@sahanahospital.lk>',
  },
  mlServiceUrl: process.env.ML_SERVICE_URL ?? 'http://localhost:8000',
};
