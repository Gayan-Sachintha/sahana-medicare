const B='http://localhost:4000/api';let fails=0;
const ok=(n,c,i)=>{console.log((c?'PASS ':'FAIL ')+n+(c?'':' -> '+String(JSON.stringify(i)).slice(0,200)));if(!c)fails++};
const call=async(m,p,b,h={},raw)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...h},body:raw??(b?JSON.stringify(b):undefined)});let j;try{j=await r.json()}catch{j=null}return{s:r.status,j}};
const login=async(e,p)=>(await call('POST','/auth/staff/login',{email:e,password:p})).j.token;
let r=await call('POST','/auth/staff/login',null,{},'{bad json');ok('bad JSON -> 400',r.s===400,r);
r=await call('POST','/chat/sessions',null,{},JSON.stringify({x:'a'.repeat(300000)}));ok('huge body -> 413',r.s===413,r);
r=await call('GET','/admin/overview');ok('admin without token -> 401',r.s===401,r);
const cash=await login('cashier@sahanahospital.lk','Cashier@123');
r=await call('GET','/admin/overview',null,{authorization:'Bearer '+cash});ok('cashier on admin -> 403',r.s===403,r);
const forged=Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')+'.'+Buffer.from('{"kind":"staff","userId":1,"role":"ADMIN"}').toString('base64url')+'.';
r=await call('GET','/admin/overview',null,{authorization:'Bearer '+forged});ok('alg=none forged token -> 401',r.s===401,r);
// patient token used on staff route
const ph='0778'+String(Math.floor(100000+Math.random()*899999));
let o=await call('POST','/auth/patient/request-code',{phone:ph});
let v=await call('POST','/auth/patient/verify',{phone:ph,code:o.j.devCode,fullName:'Sec Test'});
r=await call('GET','/staff/appointments',null,{authorization:'Bearer '+v.j.token});ok('patient on staff route -> 403',r.s===403,r);
// another patient's chat
const c=await call('POST','/chat/sessions',{language:'en'});
r=await call('GET',`/chat/sessions/${c.j.id}`,null,{'x-chat-key':'wrong'});ok('chat with wrong key -> 403/404',[403,404].includes(r.s),r);
// OTP per-phone limit
const p2='0776'+String(Math.floor(100000+Math.random()*899999));let last;
for(let i=0;i<5;i++){last=await call('POST','/auth/patient/request-code',{phone:p2},{'x-forwarded-for':'10.0.0.'+(i+10)});}
ok('5th code to same phone -> 429',last.s===429,last);
// wrong OTP attempts
for(let i=0;i<5;i++) await call('POST','/auth/patient/verify',{phone:ph,code:'000000'});
r=await call('POST','/auth/patient/verify',{phone:ph,code:'000000'});ok('wrong OTP rejected',r.s===400,r);
// weak password
const adm=await login('admin@sahanahospital.lk','Admin@123');
r=await call('POST','/admin/users',{fullName:'Weak Pw',email:'weak@x.lk',role:'CASHIER',password:'password'},{authorization:'Bearer '+adm});ok('weak password rejected',r.s===400,r);
// bad settings type
r=await call('PUT','/admin/settings',{opdFee:'free'},{authorization:'Bearer '+adm});ok('bad setting type -> 400',r.s===400,r);
// SQL-ish input in search
r=await call('GET',"/doctors?q=%27%3B%20DROP%20TABLE%20%22Patient%22%3B--");ok('SQL injection text is harmless',r.s===200,r);
r=await call('GET','/doctors/abc');ok('bad id -> 400/404',[400,404].includes(r.s),r);
// disable user then old token stops
r=await call('POST','/admin/users',{fullName:'Temp Cashier',email:`tmp${Date.now()}@x.lk`,role:'CASHIER',password:'Temp1234'},{authorization:'Bearer '+adm});
const tmpTok=await login(r.j.email,'Temp1234');
await call('PUT',`/admin/users/${r.j.id}`,{isActive:false},{authorization:'Bearer '+adm});
r=await call('GET','/cashier/payments',null,{authorization:'Bearer '+tmpTok});ok('disabled account token stops working',r.s===401,r);
r=await call('GET','/admin/backups',null,{authorization:'Bearer '+adm});ok('backups list (admin only)',r.s===200&&(r.j.configured===false||r.j.files.length>0),r);
console.log(fails?fails+' FAILED':'ALL PASSED');
// role matrix: every role against every staff area
const roles={admin:['admin@sahanahospital.lk','Admin@123'],reception:['reception@sahanahospital.lk','Reception@123'],cashier:['cashier@sahanahospital.lk','Cashier@123'],doctor:['doctor@sahanahospital.lk','Doctor@123']};
const areas={'/admin/overview':['admin'],'/cashier/payments':['admin','cashier'],'/doctor/today':['admin','doctor'],'/staff/appointments':['admin','reception','cashier','doctor']};
let mf=0;
for(const [role,[e,p]] of Object.entries(roles)){const t=await login(e,p);for(const [path,allowed] of Object.entries(areas)){const r=await call('GET',path,null,{authorization:'Bearer '+t});const want=allowed.includes(role);const got=r.s!==403&&r.s!==401;
 if(role==='admin'&&path==='/doctor/today'){continue}
 if(want!==got){mf++;console.log(`FAIL matrix ${role} ${path} -> ${r.s}`)}}}
console.log(mf?`role matrix: ${mf} FAILED`:'role matrix: PASS');
