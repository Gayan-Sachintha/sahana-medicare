import 'dotenv/config';

function bool(v: string | undefined, def = false) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

function llmProvider(): 'anthropic' | 'offline' {
  const v = (process.env.LLM_PROVIDER ?? 'auto').toLowerCase();
  if (v === 'anthropic' || v === 'offline') return v;
  return process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'offline';
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-please-change',
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  // Sites allowed to call the API from a browser (CORS). APP_URL may list several, comma-separated,
  // e.g. https://sahana-medicare.vercel.app,https://www.sahanahospital.lk
  corsOrigins: corsOrigins(process.env.APP_URL ?? 'http://localhost:5173'),
  tz: process.env.TZ_NAME ?? 'Asia/Colombo',
  isProd: process.env.NODE_ENV === 'production',
  llm: {
    // auto = Claude API when ANTHROPIC_API_KEY is set, otherwise the offline assistant
    provider: llmProvider(),
    apiKey: process.env.ANTHROPIC_API_KEY ?? '',
    model: process.env.LLM_MODEL ?? 'claude-opus-5-5',
    effort: (process.env.LLM_EFFORT ?? 'low') as 'low' | 'medium' | 'high',
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS ?? 30_000),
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
  mlToken: process.env.ML_API_TOKEN ?? '',
  // Which proxies may set X-Forwarded-For (the client address used by rate limits).
  // Default: only proxies on a private network (the nginx web container, a hospital reverse proxy).
  // A client on the internet can then not fake its address to get around the sign-in limits.
  trustProxy: trustProxySetting(process.env.TRUST_PROXY),
  // Most upcoming online bookings (web, chat, voice) one patient may hold at once (stops number hoarding)
  maxActiveOnlineBookings: Number(process.env.MAX_ACTIVE_ONLINE_BOOKINGS ?? 6),
};

function corsOrigins(v: string): string[] {
  return v
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function trustProxySetting(v: string | undefined): boolean | number | string {
  if (v === undefined || v === '') return 'loopback, linklocal, uniquelocal';
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

/** Stop the server from starting with unsafe settings in production. */
export function checkConfig() {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (config.isProd) {
    if (config.jwtSecret.length < 32 || /change|dev-secret/i.test(config.jwtSecret)) problems.push('JWT_SECRET must be a random string of at least 32 characters');
    if (config.otpDevEcho) {
      warnings.push('OTP_DEV_ECHO is ignored in production (sign-in codes are only sent by SMS)');
      config.otpDevEcho = false;
    }
    if (!config.mlToken || /change-me/i.test(config.mlToken)) problems.push('ML_API_TOKEN must be set to a random secret (the same value in the ML service)');
    for (const o of config.corsOrigins) {
      let u: URL | null = null;
      try {
        u = new URL(o);
      } catch {
        problems.push(`APP_URL entry "${o}" is not a valid address`);
        continue;
      }
      if (u.origin !== o) problems.push(`APP_URL entry "${o}" must be only scheme + host, like https://sahana-medicare.vercel.app`);
      else if (u.protocol !== 'https:') warnings.push(`APP_URL entry "${o}" is not https`);
    }
    if (config.trustProxy === true) warnings.push('TRUST_PROXY=true trusts every X-Forwarded-For header: clients can fake their address and get around rate limits');
    if (/:\/\/postgres:postgres@/.test(process.env.DATABASE_URL ?? '')) warnings.push('DATABASE_URL uses the default postgres password: set POSTGRES_PASSWORD');
    if (config.sms.provider === 'console') warnings.push('SMS_PROVIDER=console: SMS messages are only printed to the log');
  }
  if (config.llm.provider === 'anthropic' && !config.llm.apiKey) warnings.push('LLM_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty: chat will use the offline assistant');
  for (const w of warnings) console.warn(`[config] ${w}`);
  if (problems.length) {
    for (const p of problems) console.error(`[config] ${p}`);
    throw new Error('Unsafe configuration, see messages above');
  }
}
