// Full feature tryout: every feature in the project plan, one after the other, against a running API with demo data.
// Covers what flow.mjs does not: voice mode, all 3 languages, RAG knowledge base, service booking, manual (phone) booking,
// closures, refunds with admin approval, doctor consultation and patient history, leave requests, payouts,
// notifications, ML retrain, settings and the audit log.
//   node tests/e2e/tryout.mjs        (API on :4000 with OTP_DEV_ECHO=true)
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
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

const adm = await login('admin@sahanahospital.lk', 'Admin@123');
const rec = await login('reception@sahanahospital.lk', 'Reception@123');
const cash = await login('cashier@sahanahospital.lk', 'Cashier@123');
const doc = await login('doctor@sahanahospital.lk', 'Doctor@123');
ok('all 4 staff roles sign in', adm && rec && cash && doc);

// ---------- 1. AI assistant: text and voice, 3 languages ----------
const msgs = {
  en: 'I have had a skin rash for a week',
  si: 'මට සතියක ඉඳන් හමේ කැසීමක් තියෙනවා',
  ta: 'எனக்கு ஒரு வாரமாக தோல் அரிப்பு உள்ளது',
};
for (const [lang, text] of Object.entries(msgs)) {
  for (const inputMode of ['TEXT', 'VOICE']) {
    const s = await call('POST', '/chat/sessions', { language: lang, inputMode });
    const r = await call('POST', `/chat/sessions/${s.j.id}/messages`, { text, inputMode }, null, { 'x-chat-key': s.j.key });
    const cards = JSON.stringify(r.j).includes('"doctors"') || JSON.stringify(r.j).includes('specialt');
    ok(`chat ${lang} ${inputMode.toLowerCase()} -> suggests doctors`, r.s === 200 && cards, r);
  }
}
// danger signs go to the emergency message before any AI
{
  const s = await call('POST', '/chat/sessions', { language: 'en' });
  const r = await call('POST', `/chat/sessions/${s.j.id}/messages`, { text: 'I have severe chest pain and cannot breathe' }, null, { 'x-chat-key': s.j.key });
  ok('chat emergency words -> emergency advice', r.s === 200 && /1990|emergency/i.test(JSON.stringify(r.j)), r);
}
// queue status by chat
{
  const s = await call('POST', '/chat/sessions', { language: 'en' });
  const r = await call('POST', `/chat/sessions/${s.j.id}/messages`, { action: { type: 'opd' } }, null, { 'x-chat-key': s.j.key });
  ok('chat OPD queue status', r.s === 200, r);
}

// ---------- 2. RAG knowledge base ----------
{
  const d = await call('POST', '/admin/knowledge', { title: 'Tryout parking rules', content: 'The hospital canteen serves fresh kottu roti every Friday evening from 6 PM. Tryout marker.', language: 'en' }, adm);
  ok('admin adds knowledge document', d.s === 201 || d.s === 200, d);
  const s = await call('POST', '/chat/sessions', { language: 'en' });
  const r = await call('POST', `/chat/sessions/${s.j.id}/messages`, { text: 'Does the canteen serve kottu?' }, null, { 'x-chat-key': s.j.key });
  ok('chat answers from knowledge base', r.s === 200 && /friday/i.test(JSON.stringify(r.j)), r);
  if (d.j?.id) await call('DELETE', `/admin/knowledge/${d.j.id}`, null, adm);
}

// ---------- 3. Bookings: web, phone (reception), service ----------
const pPhone = rndPhone();
let r = await call('POST', '/auth/patient/request-code', { phone: pPhone });
r = await call('POST', '/auth/patient/verify', { phone: pPhone, code: r.j.devCode, fullName: 'Tryout Patient' });
const pt = r.j.token;
const patientId = r.j.patient?.id;
ok('patient signs in with SMS code', !!pt, r);

// a doctor session with free numbers
const docs = (await call('GET', '/doctors')).j;
const list = docs.doctors ?? docs;
let freeSession;
for (const d of list) {
  const a = await call('GET', `/doctors/${d.id}/availability`);
  freeSession = (a.j ?? []).find((x) => x.freeSlots > 1 && x.label !== 'past' && x.date > today);
  if (freeSession) break;
}
ok('found a future session with free numbers', !!freeSession);
r = await call('POST', '/staff/appointments', { patient: { fullName: 'Phone Caller', phone: rndPhone() }, sessionId: freeSession.sessionId, channel: 'PHONE' }, rec);
ok('reception books by phone (manual booking)', r.s === 201, r);
r = await call('POST', '/patient/appointments', { sessionId: freeSession.sessionId }, pt);
ok('patient books on the web', r.s === 201, r);
const webBooking = r.j;

// service booking (lab test / scan)
const svcs = (await call('GET', '/services')).j;
const svc = (svcs.services ?? svcs).find((s) => !s.needsDoctor);
if (svc) {
  let booked = false;
  for (let i = 1; i <= 7 && !booked; i++) {
    const day = addDays(today, i);
    const sl = await call('GET', `/services/${svc.id}/slots?date=${day}`);
    const slot = (sl.j.slots ?? []).find((x) => x.free !== false && (x.free ?? 1) > 0);
    if (!sl.j.closed && slot) {
      const b = await call('POST', '/patient/service-bookings', { serviceId: svc.id, date: day, timeSlot: slot.time ?? slot.timeSlot ?? slot.start }, pt);
      booked = b.s === 201;
      if (!booked) console.log('   service booking ->', b.s, JSON.stringify(b.j).slice(0, 200));
    }
  }
  ok('patient books a service (lab/scan)', booked);
} else console.log('   (no service without doctor in demo data)');

// ---------- 4. Cashier, refund, admin approval ----------
r = await call('POST', '/cashier/payments', { appointmentId: webBooking.id, method: 'CASH' }, cash);
ok('cashier takes payment and gives receipt', r.s === 201 && !!r.j.receiptNo, r);
const payId = r.j.id;
r = await call('POST', `/cashier/payments/${payId}/refund-request`, { reason: 'Doctor not available' }, cash);
ok('cashier asks for a refund', r.s < 300, r);
r = await call('POST', `/admin/payments/${payId}/refund`, { approve: true }, adm);
ok('admin approves the refund', r.s < 300, r);
r = await call('POST', `/admin/payments/${payId}/refund`, { approve: true }, cash);
ok('cashier cannot approve refunds', r.s === 403, r);

// ---------- 5. Closures (Poya / holidays) ----------
const closeDay = freeSession.date;
r = await call('POST', '/admin/closures', { closureDate: addDays(today, 40), reason: 'Tryout Poya', isPoya: true }, adm);
ok('admin closes a date', r.s === 201 || r.s === 200, r);
if (r.j?.id) {
  const c40 = addDays(today, 40);
  const pub = await call('GET', `/closures?from=${c40}&to=${c40}`);
  ok('closed date is public', pub.s === 200 && JSON.stringify(pub.j).includes(c40), pub);
  await call('DELETE', `/admin/closures/${r.j.id}`, null, adm);
}
void closeDay;

// ---------- 6. Doctor portal ----------
r = await call('GET', '/doctor/today', null, doc);
ok('doctor today', r.s === 200, r);
r = await call('PUT', '/doctor/profile', { bioEn: 'Consultant with 15 years of experience. (tryout)' }, doc);
ok('doctor edits own profile', r.s === 200, r);
r = await call('POST', '/doctor/leaves', { fromDate: addDays(today, 60), toDate: addDays(today, 61), reason: 'Conference (tryout)' }, doc);
ok('doctor asks for leave', r.s === 201 || r.s === 200, r);
if (r.j?.id) {
  const d2 = await call('POST', `/admin/leaves/${r.j.id}/decide`, { approve: false }, adm);
  ok('admin decides the leave', d2.s < 300, d2);
}
r = await call('GET', '/doctor/payouts', null, doc);
ok('doctor sees own payouts', r.s === 200, r);
// doctor cannot open another doctor's patient history
r = await call('GET', `/doctor/patients/${patientId}/history`, null, doc);
ok('doctor blocked from unrelated patient history', r.s === 403 || r.s === 404, r);

// ---------- 7. OPD queue + ML ----------
r = await call('GET', '/opd/live');
ok('live OPD queue (public)', r.s === 200, r);
r = await call('GET', '/opd/forecast');
ok('best time to visit forecast', r.s === 200 && Array.isArray(r.j.hours), r);
r = await call('GET', '/admin/ml/dashboard', null, adm);
ok('ML dashboard', r.s === 200, r);
r = await call('POST', '/admin/ml/retrain', null, adm);
ok('ML retrain from system data (or clear message)', r.s < 500, r);

// ---------- 8. Revenue, payouts, notifications, settings, audit ----------
r = await call('GET', `/admin/reports/revenue?from=${addDays(today, -30)}&to=${today}`, null, adm);
ok('revenue report (doctor fee vs centre fee)', r.s === 200, r);
r = await call('GET', '/admin/payouts', null, adm);
ok('doctor payouts list', r.s === 200, r);
r = await call('GET', '/staff/notifications', null, rec);
ok('SMS / email notification log', r.s === 200 && JSON.stringify(r.j).length > 10, r);
r = await call('GET', '/admin/settings', null, adm);
ok('settings read', r.s === 200, r);
r = await call('GET', '/admin/audit', null, adm);
ok('audit log has entries', r.s === 200 && JSON.stringify(r.j).includes('Payment'), r);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
