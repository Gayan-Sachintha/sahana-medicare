// Security attack tests (added 2026-12-10) against a running API with demo data and OTP_DEV_ECHO=true.
// Each check tries an attack and expects it to be blocked.
//   node tests/e2e/attack.mjs
// Note: it locks one temporary staff account for an hour (that account is disabled at the end).
const B = process.env.API_URL ?? 'http://localhost:4000/api';
let fails = 0;
async function call(m, p, body, tok, extra = {}) {
  const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j };
}
function ok(name, cond, info) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + String(JSON.stringify(info)).slice(0, 300)));
  if (!cond) fails++;
}
const login = async (e, p) => (await call('POST', '/auth/staff/login', { email: e, password: p })).j.token;
const rndPhone = () => '07' + String(Math.floor(10000000 + Math.random() * 89999999)).slice(0, 8);
const adm = await login('admin@sahanahospital.lk', 'Admin@123');
const doc = await login('doctor@sahanahospital.lk', 'Doctor@123');

// 1. Password guessing from many (fake) addresses is still stopped by the per-account limit
{
  const email = `guess${Date.now()}@sahanahospital.lk`;
  const u = await call('POST', '/admin/users', { fullName: 'Guess Target', email, role: 'RECEPTIONIST', password: 'Target1234' }, adm);
  let blocked = false;
  for (let i = 0; i < 40 && !blocked; i++) {
    const r = await call('POST', '/auth/staff/login', { email, password: 'wrong' + i + 'abc' }, null, { 'x-forwarded-for': `198.51.100.${i}` });
    blocked = r.s === 429;
  }
  ok('password guessing from 40 different addresses gets blocked', blocked);
  await call('PUT', `/admin/users/${u.j.id}`, { isActive: false }, adm);
}

// 2. Old sign-in tokens stop working after a password change
{
  const email = `pw${Date.now()}@sahanahospital.lk`;
  const u = await call('POST', '/admin/users', { fullName: 'Pw Change', email, role: 'CASHIER', password: 'First1234' }, adm);
  const oldTok = await login(email, 'First1234');
  let r = await call('GET', '/cashier/my-day', null, oldTok);
  ok('token works before password change', r.s === 200, r);
  await new Promise((res) => setTimeout(res, 1100));
  r = await call('POST', '/auth/staff/change-password', { currentPassword: 'First1234', newPassword: 'Second1234' }, oldTok);
  ok('password change gives a new token', r.s === 200 && !!r.j.token, r);
  const newTok = r.j.token;
  r = await call('GET', '/cashier/my-day', null, oldTok);
  ok('old (maybe stolen) token is refused after password change', r.s === 401, r);
  r = await call('GET', '/cashier/my-day', null, newTok);
  ok('new token works', r.s === 200, r);
  // admin reset also logs the user out everywhere
  await new Promise((res) => setTimeout(res, 1100));
  await call('PUT', `/admin/users/${u.j.id}`, { password: 'Third1234' }, adm);
  r = await call('GET', '/cashier/my-day', null, newTok);
  ok('admin password reset signs the user out everywhere', r.s === 401, r);
  await call('PUT', `/admin/users/${u.j.id}`, { isActive: false }, adm);
}

// 3. A doctor cannot read the medical history of a patient they never saw (through any route)
{
  const phone = rndPhone();
  let r = await call('POST', '/auth/patient/request-code', { phone });
  r = await call('POST', '/auth/patient/verify', { phone, code: r.j.devCode, fullName: 'Private Patient' });
  const pid = r.j.patient.id;
  r = await call('GET', `/doctor/patients/${pid}/history`, null, doc);
  ok('doctor route: unrelated patient history blocked', r.s === 403, r);
  r = await call('GET', `/staff/patients/${pid}`, null, doc);
  ok('staff route: no medical history for unrelated patient', r.s === 200 && r.j.consultations.length === 0 && r.j.patient.allergies === undefined, r);
}

// 4. Unsafe picture links are refused (stored XSS)
{
  let r = await call('PUT', '/doctor/profile', { photoUrl: 'javascript:alert(document.cookie)' }, doc);
  ok('doctor photo "javascript:" link refused', r.s === 400, r);
  r = await call('PUT', '/doctor/profile', { photoUrl: 'data:text/html,<script>alert(1)</script>' }, doc);
  ok('doctor photo "data:" link refused', r.s === 400, r);
}

// 5. One patient cannot take all the numbers of a doctor online
{
  const phone = rndPhone();
  let r = await call('POST', '/auth/patient/request-code', { phone });
  r = await call('POST', '/auth/patient/verify', { phone, code: r.j.devCode, fullName: 'Hoarder' });
  const pt = r.j.token;
  const docs = (await call('GET', '/doctors')).j;
  let made = 0;
  let limited = false;
  for (const d of docs.doctors ?? docs) {
    const a = await call('GET', `/doctors/${d.id}/availability`);
    for (const s of (a.j ?? []).filter((x) => x.freeSlots > 0 && x.label !== 'past')) {
      const b = await call('POST', '/patient/appointments', { sessionId: s.sessionId }, pt);
      if (b.s === 201) made++;
      if (b.s === 429) { limited = true; break; }
    }
    if (limited) break;
  }
  ok(`online bookings capped per patient (made ${made})`, limited && made <= 6);
}

// 6. Guest chats need their secret key
{
  const s = await call('POST', '/chat/sessions', { language: 'en' });
  let r = await call('GET', `/chat/sessions/${s.j.id}`, null, null, { 'x-chat-key': 'a'.repeat(32) });
  ok('chat with wrong key refused', r.s === 403, r);
  r = await call('GET', `/chat/sessions/${s.j.id}`);
  ok('chat with no key refused', r.s === 403, r);
}

// 7. Tampered tokens and role changes
{
  const parts = doc.split('.');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  payload.role = 'ADMIN';
  const forged = [parts[0], Buffer.from(JSON.stringify(payload)).toString('base64url'), parts[2]].join('.');
  const r = await call('GET', '/admin/users', null, forged);
  ok('doctor token edited to ADMIN is refused', r.s === 401, r);
}

// 8. Patient cannot touch another patient's booking
{
  const mk = async (n) => {
    const phone = rndPhone();
    let r = await call('POST', '/auth/patient/request-code', { phone });
    r = await call('POST', '/auth/patient/verify', { phone, code: r.j.devCode, fullName: n });
    return r.j.token;
  };
  const a = await mk('Patient A');
  const b = await mk('Patient B');
  const docs = (await call('GET', '/doctors')).j;
  let booking;
  for (const d of docs.doctors ?? docs) {
    const av = await call('GET', `/doctors/${d.id}/availability`);
    const s = (av.j ?? []).find((x) => x.freeSlots > 0 && x.label !== 'past');
    if (s) { const r = await call('POST', '/patient/appointments', { sessionId: s.sessionId }, a); if (r.s === 201) { booking = r.j; break; } }
  }
  const r = await call('POST', `/patient/appointments/${booking.id}/cancel`, {}, b);
  ok("patient B cannot cancel patient A's booking", r.s === 404, r);
}

// 9. Security headers on the API
{
  const r = await fetch(B + '/health');
  const h = Object.fromEntries(r.headers);
  ok('API sends security headers', !!h['content-security-policy'] && h['x-content-type-options'] === 'nosniff' && !h['x-powered-by'], h);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
