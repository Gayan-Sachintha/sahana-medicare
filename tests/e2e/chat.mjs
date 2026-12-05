const B='http://localhost:4000/api';
const call=async(m,p,b,h={})=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...h},body:b?JSON.stringify(b):undefined});return {s:r.status,j:await r.json()}};
let r=await call('POST','/chat/sessions',{language:'si'});const id=r.j.id,key=r.j.key;const H={'x-chat-key':key};
for(const t of ['මට දින 3ක් තිස්සේ උණ සහ කැස්ස','හෙට උදේ'] ){r=await call('POST',`/chat/sessions/${id}/messages`,{text:t},H);console.log(r.s,r.j.message?.messageText,JSON.stringify(r.j.message?.cards).slice(0,250))}
const doc=r.j.message.cards.flatMap(c=>c.doctors??[])[0]??null;
const prop=r.j.message.cards.find(c=>c.type==='proposal');
const sess=prop?.sessionId??doc?.sessions?.find(s=>s.label==='available')?.sessionId;
console.log('session',sess);
const phone='0779'+String(Math.floor(100000+Math.random()*899999));
const otp=await call('POST','/auth/patient/request-code',{phone});
r=await call('POST',`/chat/sessions/${id}/confirm`,{sessionId:sess,fullName:'Chat Guest',phone,code:otp.j.devCode},H);
console.log('confirm',r.s,JSON.stringify(r.j).slice(0,400));
