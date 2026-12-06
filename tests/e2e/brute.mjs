const L=(e,p)=>fetch('http://localhost:4000/api/auth/staff/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:e,password:p})}).then(r=>r.status);
const s=[];for(let i=0;i<11;i++) s.push(await L('admin@sahanahospital.lk','wrong'+i));
console.log('wrong attempts:',s.join(','), s[10]===429?'PASS (locked)':'FAIL');
console.log('cashier still can sign in:',await L('cashier@sahanahospital.lk','Cashier@123'));
console.log('admin with right password while locked:',await L('admin@sahanahospital.lk','Admin@123'));
