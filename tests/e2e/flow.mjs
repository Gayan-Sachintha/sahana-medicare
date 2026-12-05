const B='http://localhost:4000/api';
let fails=0;
async function call(m,p,body,tok,extra={}){const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{}),...extra},body:body?JSON.stringify(body):undefined});const t=await r.text();let j;try{j=JSON.parse(t)}catch{j=t}return {s:r.status,j}}
function ok(name,cond,info){console.log((cond?'PASS ':'FAIL ')+name+(cond?'':' -> '+String(JSON.stringify(info)).slice(0,300)));if(!cond)fails++}
const login=async(e,p)=>(await call('POST','/auth/staff/login',{email:e,password:p})).j;
const phone='07'+String(Math.floor(70000000+Math.random()*9999999));
// patient OTP
let r=await call('POST','/auth/patient/request-code',{phone});ok('otp request',r.s===200&&r.j.devCode,r);
r=await call('POST','/auth/patient/verify',{phone,code:r.j.devCode,fullName:'E2E Tester'});ok('otp verify',r.s===200&&r.j.token,r);
const pt=r.j.token;
// find doctor with available session
r=await call('GET','/doctors');const docs=r.j.doctors??r.j;ok('list doctors',Array.isArray(docs)&&docs.length>0,r);
let booked;
for(const d of docs){const a=await call('GET',`/doctors/${d.id}/availability`);const ss=(a.j??[]).filter(x=>x.freeSlots>0&&x.label!=="past");
 for(const s of ss){const b=await call('POST','/patient/appointments',{sessionId:s.sessionId},pt);if(b.s===201){booked=b.j;break}}
 if(booked)break}
ok('book channeling',!!booked,booked);
r=await call('GET','/patient/appointments',null,pt);ok('my bookings list',r.s===200,r);
// chat
r=await call('POST','/chat/sessions',{language:'en'});ok('chat start',r.s<300,r);
const cs=r.j;const key=cs.key;
r=await call('POST',`/chat/sessions/${cs.id??cs.session?.id}/messages`,{text:'I have skin rash for a week'},null,{'x-chat-key':key});ok('chat message',r.s<300,r);
console.log('   chat reply:',JSON.stringify(r.j).slice(0,400));
// cashier pay
const cash=await login('cashier@sahanahospital.lk','Cashier@123');ok('cashier login',!!cash.token,cash);
if(booked){r=await call('POST','/cashier/payments',{appointmentId:booked.id,method:'CASH'},cash.token);ok('cashier payment',r.s<300&&(r.j.receiptNo||r.j.payment),r)}
// reception OPD token
const rec=await login('reception@sahanahospital.lk','Reception@123');ok('reception login',!!rec.token,rec);
r=await call('GET','/staff/opd/sessions',null,rec.token);const os=(r.j.sessions??r.j);ok('opd sessions',Array.isArray(os),r);
const open=os.find?.(x=>x.status==='OPEN');
if(open){r=await call('POST',`/staff/opd/sessions/${open.id}/entries`,{patient:{fullName:'Walk In',phone:'07'+String(Math.floor(10000000+Math.random()*9999999))}},rec.token);ok('issue OPD token',r.s===201,r);
 r=await call('POST',`/staff/opd/sessions/${open.id}/call-next`,null,rec.token);ok('call next',r.s<300,r)} else console.log('   (no open OPD session now)');
// doctor
const doc=await login('doctor@sahanahospital.lk','Doctor@123');ok('doctor login',!!doc.token,doc);
r=await call('GET','/doctor/today',null,doc.token);ok('doctor today',r.s===200,r);
// admin
const adm=await login('admin@sahanahospital.lk','Admin@123');ok('admin login',!!adm.token,adm);
for(const p of ['/admin/overview','/admin/reports/revenue','/admin/ml/dashboard','/admin/payouts','/admin/closures','/admin/leaves','/admin/chatbot/stats','/admin/audit'])
 {r=await call('GET',p,null,adm.token);ok('GET '+p,r.s===200,r)}
r=await call('POST','/admin/closures/preview',{closureDate:'2026-12-24',scope:'FULL',reason:'Poya'},adm.token);ok('closure preview',r.s<300,r);
r=await call('GET','/opd/forecast');ok('opd forecast',r.s===200&&r.j.hours,r);
// cancel booking (patient)
if(booked){r=await call('POST',`/patient/appointments/${booked.id}/cancel`,{},pt);console.log('   cancel after paid ->',r.s,JSON.stringify(r.j).slice(0,150))}
console.log(fails?`\n${fails} FAILED`:'\nALL PASSED');
