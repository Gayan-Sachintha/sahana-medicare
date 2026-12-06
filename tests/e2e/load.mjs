import autocannon from 'autocannon';
const paths=['/api/home','/api/doctors','/api/doctors/5/availability','/api/opd/live','/api/specialties'];
for (const p of paths){
  const r=await autocannon({url:'http://localhost:4000'+p,connections:20,duration:8,headers:{'x-forwarded-for':'1.2.3.4'}});
  console.log(p.padEnd(32),'req/s',Math.round(r.requests.average),'p50',r.latency.p50+'ms','p99',r.latency.p99+'ms','non2xx',r.non2xx,'errors',r.errors);
}
