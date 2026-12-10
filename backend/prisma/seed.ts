/* eslint-disable no-console */
/**
 * Sample data for Sahana Medicare.
 * Names, numbers and history are made up for testing and demos.
 * Run: npm run db:seed   (it wipes the database first)
 */
import { PrismaClient, type BookingChannel, type Prisma, type QueuePriority } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { addDays, dateOnly, dayOfWeek, fromMinutes, todayStr, toMinutes } from '../src/lib/dates.js';
import { ensureSessions } from '../src/services/sessions.js';
import { splitFee } from '../src/lib/money.js';

const prisma = new PrismaClient();
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const normal = (mean: number, sd: number) => {
  const u = 1 - rand();
  const v = rand();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
/** A local Sri Lanka time on a date as a UTC instant. */
const at = (date: string, minutes: number) => new Date(`${date}T${fromMinutes(Math.max(0, Math.min(1439, Math.round(minutes))))}:00+05:30`);

async function wipe() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

const SPECIALTIES = [
  { nameEn: 'General Medicine', nameSi: 'සාමාන්‍ය වෛද්‍ය', nameTa: 'பொது மருத்துவம்', description: 'Fever, cold, general check-ups, diabetes and pressure follow-up.',
    keywords: 'fever,cold,flu,tired,weakness,diabetes,sugar,pressure,blood pressure,check up,checkup,body pain,cough,sore throat,una,uṇa,hema,සෙම්ප්‍රතිශ්‍යාව,උණ,කැස්ස,දියවැඩියාව,පීඩනය,මහන්සි,காய்ச்சல்,இருமல்,சளி,சர்க்கரை,இரத்த அழுத்தம்,சோர்வு' },
  { nameEn: 'Cardiology', nameSi: 'හෘද රෝග', nameTa: 'இதயவியல்', description: 'Heart and blood vessel problems.',
    keywords: 'heart,chest pain,chest discomfort,chest tightness,palpitation,palpitations,heartbeat,breathless on walking,cholesterol,ecg,හෘද,හදවත,පපුවේ අපහසුව,පපුවේ වේදනාව,පපුවේ කැක්කුම,හෘද ස්පන්දනය,කොලෙස්ටරෝල්,இதயம்,நெஞ்சு வலி,மார்பு வலி,படபடப்பு,நெஞ்சு அசௌகரியம்,கொலஸ்ட்ரால்' },
  { nameEn: 'Neurology', nameSi: 'ස්නායු රෝග', nameTa: 'நரம்பியல்', description: 'Brain, nerves, headaches, fits and numbness.',
    keywords: 'headache,migraine,blurred vision,dizziness,dizzy,numbness,tingling,memory,nerve,fits,epilepsy,hisaradaya,oluwa ridenawa,ඔළුව රිදෙනවා,හිසරදය,ඉරුවාරදය,කරකැවිල්ල,හිරිවැටීම,තලවලි,தலைவலி,தலைசுற்றல்,மரத்துப்போதல்,ஒற்றைத் தலைவலி' },
  { nameEn: 'Paediatrics', nameSi: 'ළමා රෝග', nameTa: 'குழந்தை மருத்துவம்', description: 'Children under 12.',
    keywords: 'child,baby,kid,infant,vaccination,vaccine,ළමා,දරුවා,බබා,එන්නත්,குழந்தை,தடுப்பூசி' },
  { nameEn: 'Dermatology', nameSi: 'සමේ රෝග', nameTa: 'தோல் மருத்துவம்', description: 'Skin, hair and nails.',
    keywords: 'skin,rash,itch,itching,acne,pimples,eczema,hair fall,allergy rash,nail,සම,කැසීම,කුරුලෑ,ඉරිතැලීම,කොණ්ඩය යාම,දද,தோல்,அரிப்பு,பருக்கள்,முடி உதிர்தல்,தடிப்பு' },
  { nameEn: 'ENT', nameSi: 'කන් නාසය උගුර', nameTa: 'காது மூக்கு தொண்டை', description: 'Ear, nose and throat.',
    keywords: 'ear,ear pain,hearing,nose,sinus,throat,tonsil,snoring,voice,කන,කනේ කැක්කුම,නාසය,උගුර,සයිනස්,ඇසීම,காது,மூக்கு,தொண்டை,சைனஸ்,கேட்டல்' },
  { nameEn: 'Gynaecology & Obstetrics', nameSi: 'නාරිවේද හා ප්‍රසව', nameTa: 'மகளிர் மருத்துவம்', description: 'Women\'s health and pregnancy.',
    keywords: 'pregnancy,pregnant,period,periods,menstrual,womb,pcos,white discharge,ගැබිනි,ඔසප්,මාසික,ගර්භාෂ,கர்ப்பம்,மாதவிடாய்,கருப்பை' },
  { nameEn: 'Orthopaedics', nameSi: 'අස්ථි හා සන්ධි', nameTa: 'எலும்பியல்', description: 'Bones, joints, back and sports injuries.',
    keywords: 'joint pain,knee,back pain,neck pain,bone,fracture,sprain,shoulder,hip,arthritis,sandhi,danahisa,දණහිස,කොන්දේ කැක්කුම,සන්ධි වේදනාව,අස්ථි,කැඩීම,උරහිස,மூட்டு வலி,முதுகு வலி,முழங்கால்,எலும்பு,தோள்' },
  { nameEn: 'Eye (Ophthalmology)', nameSi: 'අක්ෂි රෝග', nameTa: 'கண் மருத்துவம்', description: 'Eyes and vision.',
    keywords: 'eye,eyes,vision,red eye,cataract,spectacles,glasses,ඇස,ඇස් රතු,පෙනීම,සුද,கண்,பார்வை,கண்புரை,கண் சிவப்பு' },
  { nameEn: 'Gastroenterology', nameSi: 'ආමාශ හා අන්ත්‍ර', nameTa: 'இரைப்பை குடலியல்', description: 'Stomach, liver and bowel.',
    keywords: 'stomach,stomach pain,gastritis,acidity,vomiting,diarrhoea,diarrhea,constipation,liver,jaundice,bloating,bade kakkuma,බඩේ කැක්කුම,ගැස්ට්‍රයිටිස්,වමනය,පාචනය,අක්මාව,කහ උණ,வயிற்று வலி,வாந்தி,வயிற்றுப்போக்கு,மலச்சிக்கல்,கல்லீரல்' },
  { nameEn: 'Psychiatry', nameSi: 'මනෝ වෛද්‍ය', nameTa: 'மனநல மருத்துவம்', description: 'Stress, sleep, anxiety and mood.',
    keywords: 'stress,anxiety,depression,sleep,insomnia,panic,mood,mental,ආතතිය,නින්ද නොයාම,කනස්සල්ල,මානසික,மன அழுத்தம்,தூக்கமின்மை,பதட்டம்,மனச்சோர்வு' },
];

const DOCTORS = [
  { title: 'Dr.', fullName: 'Nimal Perera', spec: 'Cardiology', gender: 'MALE', slmc: 'SLMC-10234', q: 'MBBS, MD (Medicine), MRCP (UK)', exp: 18, price: 3500, share: 75, langs: 'si,en',
    sched: [[1, '16:30', '20:00', '12', 25], [3, '16:30', '20:00', '12', 25], [5, '16:30', '20:00', '12', 25], [6, '09:00', '12:00', '12', 20]] },
  { title: 'Dr.', fullName: 'Asanka Fernando', spec: 'Cardiology', gender: 'MALE', slmc: 'SLMC-11876', q: 'MBBS, MD (Cardiology)', exp: 12, price: 3200, share: 70, langs: 'si,en',
    sched: [[2, '17:00', '20:00', '11', 22], [4, '17:00', '20:00', '11', 22], [0, '09:00', '12:00', '11', 20]] },
  { title: 'Dr.', fullName: 'Priyantha Wijesinghe', spec: 'Neurology', gender: 'MALE', slmc: 'SLMC-09871', q: 'MBBS, MD (Medicine), Consultant Neurologist', exp: 20, price: 3000, share: 75, langs: 'si,en',
    sched: [[1, '17:00', '20:00', '8', 18], [2, '17:00', '20:00', '8', 18], [4, '16:30', '19:30', '8', 18], [6, '14:00', '17:00', '8', 15]] },
  { title: 'Dr.', fullName: 'Shanthi Rajan', spec: 'Paediatrics', gender: 'FEMALE', slmc: 'SLMC-12655', q: 'MBBS, DCH, MD (Paediatrics)', exp: 14, price: 2800, share: 70, langs: 'ta,en,si',
    sched: [[1, '18:00', '20:30', '4', 20], [2, '18:00', '20:30', '4', 20], [3, '18:00', '20:30', '4', 20], [4, '18:00', '20:30', '4', 20], [5, '18:00', '20:30', '4', 20], [6, '10:00', '13:00', '4', 25]] },
  { title: 'Dr.', fullName: 'Kasun Silva', spec: 'Dermatology', gender: 'MALE', slmc: 'SLMC-13420', q: 'MBBS, MD (Dermatology)', exp: 9, price: 3000, share: 70, langs: 'si,en',
    sched: [[2, '09:00', '12:00', '7', 20], [4, '09:00', '12:00', '7', 20], [6, '16:00', '19:00', '7', 20]] },
  { title: 'Dr.', fullName: 'Ranjith Jayasuriya', spec: 'ENT', gender: 'MALE', slmc: 'SLMC-10988', q: 'MBBS, MS (ENT)', exp: 16, price: 3000, share: 72, langs: 'si,en',
    sched: [[1, '09:00', '12:00', '9', 20], [3, '09:00', '12:00', '9', 20], [5, '17:00', '20:00', '9', 20]] },
  { title: 'Dr.', fullName: 'Fathima Nazeer', spec: 'Gynaecology & Obstetrics', gender: 'FEMALE', slmc: 'SLMC-12011', q: 'MBBS, MS (Obs & Gyn), MRCOG', exp: 15, price: 3500, share: 75, langs: 'ta,en,si',
    sched: [[1, '17:00', '20:00', '5', 20], [3, '17:00', '20:00', '5', 20], [6, '09:00', '12:00', '5', 20]] },
  { title: 'Dr.', fullName: 'Ruwan Bandara', spec: 'Orthopaedics', gender: 'MALE', slmc: 'SLMC-11450', q: 'MBBS, MS (Orthopaedics)', exp: 13, price: 3200, share: 72, langs: 'si,en',
    sched: [[2, '16:30', '19:30', '10', 20], [5, '16:30', '19:30', '10', 20], [0, '14:00', '17:00', '10', 18]] },
  { title: 'Dr.', fullName: 'Malini Senanayake', spec: 'Eye (Ophthalmology)', gender: 'FEMALE', slmc: 'SLMC-10566', q: 'MBBS, MS (Ophthalmology)', exp: 17, price: 3000, share: 70, langs: 'si,en',
    sched: [[3, '16:00', '19:00', '6', 20], [6, '09:00', '12:00', '6', 20]] },
  { title: 'Dr.', fullName: 'Sunil Gunawardena', spec: 'General Medicine', gender: 'MALE', slmc: 'SLMC-08712', q: 'MBBS, MD (Medicine)', exp: 25, price: 2500, share: 70, langs: 'si,en',
    sched: [[1, '08:00', '12:00', '3', 30], [2, '08:00', '12:00', '3', 30], [3, '08:00', '12:00', '3', 30], [4, '08:00', '12:00', '3', 30], [5, '08:00', '12:00', '3', 30], [6, '08:00', '12:00', '3', 30], [0, '08:00', '11:00', '3', 25]] },
  { title: 'Dr.', fullName: 'Thilini Herath', spec: 'Psychiatry', gender: 'FEMALE', slmc: 'SLMC-13987', q: 'MBBS, MD (Psychiatry)', exp: 8, price: 3500, share: 75, langs: 'si,en',
    sched: [[2, '17:00', '20:00', '14', 12], [5, '17:00', '20:00', '14', 12]] },
  { title: 'Dr.', fullName: 'Arjun Kumar', spec: 'Gastroenterology', gender: 'MALE', slmc: 'SLMC-12890', q: 'MBBS, MD (Medicine), Consultant Gastroenterologist', exp: 11, price: 3200, share: 72, langs: 'ta,en',
    sched: [[1, '16:00', '19:00', '15', 18], [4, '16:00', '19:00', '15', 18]] },
] as const;

const SERVICES = [
  { name: 'Full Blood Count (FBC)', nameSi: 'සම්පූර්ණ රුධිර පරීක්ෂාව', nameTa: 'முழு இரத்த எண்ணிக்கை', category: 'LAB', price: 900, dur: 10, limit: 120, prep: 'No fasting needed.' },
  { name: 'Fasting Blood Sugar (FBS)', nameSi: 'නිරාහාර රුධිර සීනි', nameTa: 'உண்ணாநிலை இரத்த சர்க்கரை', category: 'LAB', price: 450, dur: 10, limit: 120, prep: 'Do not eat for 8-10 hours before the test. Water is fine.' },
  { name: 'Lipid Profile', nameSi: 'ලිපිඩ් පරීක්ෂාව', nameTa: 'கொழுப்பு பரிசோதனை', category: 'LAB', price: 2200, dur: 10, limit: 80, prep: 'Do not eat for 12 hours before the test.' },
  { name: 'HbA1c', nameSi: 'HbA1c', nameTa: 'HbA1c', category: 'LAB', price: 2600, dur: 10, limit: 60 },
  { name: 'ECG', nameSi: 'ECG', nameTa: 'ECG', category: 'PROCEDURE', price: 1200, dur: 15, limit: 40 },
  { name: 'Ultrasound Scan - Abdomen', nameSi: 'උදර අල්ට්‍රා සවුන්ඩ් ස්කෑන්', nameTa: 'வயிறு அல்ட்ராசவுண்ட் ஸ்கேன்', category: 'SCAN', price: 4500, share: 60, dur: 20, limit: 20, needsDoctor: false, prep: 'Come with a full bladder. Drink 4-5 glasses of water one hour before.' },
  { name: 'X-Ray - Chest', nameSi: 'පපුවේ X-කිරණ', nameTa: 'மார்பு எக்ஸ்ரே', category: 'SCAN', price: 1800, dur: 15, limit: 40 },
  { name: 'Wound Dressing', nameSi: 'තුවාල වෙළීම', nameTa: 'காயக் கட்டு', category: 'PROCEDURE', price: 600, dur: 15, limit: 40, online: false },
  { name: 'Nebulization', nameSi: 'නෙබියුලයිසර්', nameTa: 'நெபுலைசேஷன்', category: 'PROCEDURE', price: 500, dur: 15, limit: 40, online: false },
  { name: 'Echo Cardiogram', nameSi: 'හෘද ප්‍රතිරාවය (Echo)', nameTa: 'எக்கோ கார்டியோகிராம்', category: 'SCAN', price: 6500, share: 60, dur: 30, limit: 10, needsDoctor: true },
] as const;

const FIRST = ['Nimal', 'Kamal', 'Sunil', 'Saman', 'Kavindi', 'Sithara', 'Anura', 'Dilani', 'Tharindu', 'Ishara', 'Chamari', 'Ruwan', 'Nadeesha', 'Rajesh', 'Priya', 'Suresh', 'Lakshmi', 'Kumar', 'Fathima', 'Mohamed', 'Ayesha', 'Ravi', 'Gayan', 'Hiruni', 'Pasindu', 'Dinuka', 'Sanduni', 'Malith', 'Nuwan', 'Amal', 'Sithy', 'Rizwan', 'Thushara', 'Janaki', 'Arun', 'Meena'];
const LAST = ['Perera', 'Fernando', 'Silva', 'Wickrama', 'Mendis', 'Jayasinghe', 'Bandara', 'Rajapaksha', 'Kumar', 'Thevan', 'Nazeer', 'Herath', 'Dissanayake', 'Gunasekara', 'Wijesinghe', 'Rathnayake', 'Senanayake', 'Ratnam', 'Sivakumar', 'Faleel'];

async function main() {
  console.log('Wiping database...');
  await wipe();
  const today = todayStr();
  // On a public server the well-known demo passwords would let anyone in as admin.
  // So in production every demo staff account gets SEED_STAFF_PASSWORD instead (required there).
  const shared = process.env.SEED_STAFF_PASSWORD ?? '';
  if (process.env.NODE_ENV === 'production' && (shared.length < 12 || /@123$/.test(shared))) {
    throw new Error('Production seed: set SEED_STAFF_PASSWORD to a strong password (12+ characters) for the demo staff accounts');
  }
  const hash = (p: string) => bcrypt.hash(shared || p, 10);

  console.log('Staff and doctors...');
  const admin = await prisma.user.create({ data: { fullName: 'Kumari Silva', email: 'admin@sahanahospital.lk', phone: '0771000001', role: 'ADMIN', passwordHash: await hash('Admin@123') } });
  const reception = await prisma.user.create({ data: { fullName: 'Dilani Fernando', email: 'reception@sahanahospital.lk', phone: '0771000002', role: 'RECEPTIONIST', passwordHash: await hash('Reception@123') } });
  const cashier = await prisma.user.create({ data: { fullName: 'Sanduni Herath', email: 'cashier@sahanahospital.lk', phone: '0771000003', role: 'CASHIER', passwordHash: await hash('Cashier@123') } });
  const cashier2 = await prisma.user.create({ data: { fullName: 'Pradeep Kumara', email: 'cashier2@sahanahospital.lk', phone: '0771000004', role: 'CASHIER', passwordHash: await hash('Cashier@123') } });

  const specs = new Map<string, number>();
  for (const s of SPECIALTIES) specs.set(s.nameEn, (await prisma.specialty.create({ data: s })).id);

  const doctorIds: number[] = [];
  const doctorPw = await hash('Doctor@123');
  for (const [i, d] of DOCTORS.entries()) {
    const email = i === 0 ? 'doctor@sahanahospital.lk' : `${d.fullName.split(' ')[0].toLowerCase()}@sahanahospital.lk`;
    const user = await prisma.user.create({ data: { fullName: `${d.title} ${d.fullName}`, email, role: 'DOCTOR', passwordHash: doctorPw } });
    const spec = SPECIALTIES.find((s) => s.nameEn === d.spec)!;
    const doc = await prisma.doctor.create({
      data: {
        userId: user.id, specialtyId: specs.get(d.spec)!, title: d.title, fullName: d.fullName, gender: d.gender, slmcRegNo: d.slmc, qualifications: d.q,
        experienceYears: d.exp, languagesSpoken: d.langs, channelingPrice: d.price, doctorSharePercent: d.share, avgConsultMins: d.spec === 'General Medicine' ? 8 : 10,
        bioEn: `${d.title} ${d.fullName} is a ${spec.nameEn.toLowerCase()} consultant with ${d.exp} years of experience. ${spec.description}`,
        bioSi: `${d.title} ${d.fullName} වසර ${d.exp}ක පළපුරුද්දක් ඇති ${spec.nameSi} විශේෂඥ වෛද්‍යවරයෙකි.`,
        bioTa: `${d.title} ${d.fullName} ${d.exp} வருட அனுபவம் கொண்ட ${spec.nameTa} நிபுணர்.`,
        schedules: { create: d.sched.map(([dow, s, e, room, max]) => ({ dayOfWeek: dow, startTime: s, endTime: e, roomNo: room, maxPatients: max })) },
      },
    });
    doctorIds.push(doc.id);
  }

  console.log('Services...');
  const services = [];
  for (const s of SERVICES) {
    services.push(
      await prisma.service.create({
        data: {
          createdByUserId: admin.id, name: s.name, nameSi: s.nameSi, nameTa: s.nameTa, category: s.category, price: s.price,
          doctorSharePercent: 'share' in s ? s.share : 0, durationMin: s.dur, dailyLimit: s.limit, preparation: 'prep' in s ? s.prep : null,
          isOnlineBookable: 'online' in s ? s.online : true, needsDoctor: 'needsDoctor' in s ? s.needsDoctor : false,
        },
      }),
    );
  }

  console.log('Calendar closures (sample Poya days - check the official calendar)...');
  const poya = [
    ['2026-12-23', 'Unduvap Full Moon Poya Day'], ['2027-01-22', 'Duruthu Full Moon Poya Day'], ['2027-02-20', 'Navam Full Moon Poya Day'],
    ['2027-03-22', 'Medin Full Moon Poya Day'],
  ];
  for (const [d, reason] of poya) {
    await prisma.hospitalClosure.create({ data: { createdByUserId: admin.id, closureDate: dateOnly(d), reason, isPoya: true, closureType: 'SPECIAL_HOURS', openFrom: '08:00', openTo: '12:00', closesChanneling: true, closesOPD: false, closesOnlineBooking: true } });
  }
  await prisma.hospitalClosure.create({ data: { createdByUserId: admin.id, closureDate: dateOnly('2026-12-25'), reason: 'Christmas Day', closureType: 'FULL_DAY', closesChanneling: true, closesOPD: false, closesOnlineBooking: true } });

  console.log('Patients...');
  const patientRows = [];
  const used = new Set<string>();
  for (let i = 0; i < 320; i++) {
    const first = pick(FIRST);
    const last = pick(LAST);
    let phone = '';
    do phone = `07${pick(['0', '1', '2', '4', '5', '6', '7', '8'])}${String(between(1000000, 9999999))}`;
    while (used.has(phone));
    used.add(phone);
    const tamil = ['Rajesh', 'Priya', 'Suresh', 'Lakshmi', 'Kumar', 'Arun', 'Meena'].includes(first) || ['Kumar', 'Thevan', 'Ratnam', 'Sivakumar'].includes(last);
    patientRows.push({
      fullName: `${first} ${last}`, phone, email: rand() < 0.4 ? `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com` : null,
      preferredLanguage: (tamil ? 'ta' : rand() < 0.55 ? 'si' : 'en') as 'si' | 'en' | 'ta',
      gender: (rand() < 0.5 ? 'MALE' : 'FEMALE') as 'MALE' | 'FEMALE', dateOfBirth: dateOnly(`${between(1950, 2020)}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`),
      bloodGroup: pick(['A+', 'B+', 'O+', 'AB+', 'O-', null]), allergies: rand() < 0.1 ? pick(['Penicillin', 'Sulpha drugs', 'Seafood']) : null,
    });
  }
  // a known demo patient (sign in with this number; the code is printed in the API log)
  patientRows[0] = { ...patientRows[0], fullName: 'Nimal Perera', phone: '0771234567', email: 'nimal.demo@example.com', preferredLanguage: 'si' };
  await prisma.patient.createMany({ data: patientRows });
  const patients = await prisma.patient.findMany({ select: { id: true } });
  const pids = patients.map((p) => p.id);

  console.log('Channeling history (60 days) and upcoming sessions...');
  const histFrom = addDays(today, -60);
  await ensureSessions(histFrom, addDays(today, 30));
  const sessions = await prisma.channelSession.findMany({ where: { sessionDate: { gte: dateOnly(histFrom), lte: dateOnly(addDays(today, 14)) } }, include: { doctor: true } });
  const channelWeights: [BookingChannel, number][] = [['WEB', 38], ['PHONE', 27], ['CHATBOT', 22], ['VOICE', 13]];
  const pickChannel = () => {
    let r = rand() * 100;
    for (const [c, w] of channelWeights) if ((r -= w) < 0) return c;
    return 'WEB' as BookingChannel;
  };
  const appts: Prisma.AppointmentCreateManyInput[] = [];
  let tmp = 0;
  for (const s of sessions) {
    const date = s.sessionDate.toISOString().slice(0, 10);
    const isPast = date < today;
    const isToday = date === today;
    const daysAhead = (dateOnly(date).getTime() - dateOnly(today).getTime()) / 86400_000;
    const fill = isPast ? 0.5 + rand() * 0.45 : isToday ? 0.4 + rand() * 0.3 : Math.max(0.05, 0.6 - daysAhead * 0.05) * (0.5 + rand());
    const n = Math.min(s.maxPatients, Math.round(s.maxPatients * fill));
    const chosen = new Set<number>();
    for (let k = 1; k <= n; k++) {
      let pid = pick(pids);
      while (chosen.has(pid)) pid = pick(pids);
      chosen.add(pid);
      const channel = pickChannel();
      const r = rand();
      const status = isPast ? (r < 0.05 ? 'CANCELLED' : r < 0.1 ? 'NO_SHOW' : 'COMPLETED') : isToday ? (r < 0.04 ? 'CANCELLED' : 'BOOKED') : r < 0.04 ? 'CANCELLED' : 'BOOKED';
      const daysBefore = between(0, 6);
      const createdAt = at(addDays(date, -daysBefore), normal(13 * 60, 240));
      appts.push({
        referenceNo: `TMP${++tmp}`, patientId: pid, sessionId: s.id, appointmentNo: k, bookingDate: s.sessionDate, bookingChannel: channel,
        status: status as never, price: s.doctor.channelingPrice, doctorSharePercent: s.doctor.doctorSharePercent,
        bookedByUserId: channel === 'PHONE' ? reception.id : null, createdAt: createdAt > new Date() ? new Date() : createdAt,
        cancelledAt: status === 'CANCELLED' ? createdAt : null,
      });
    }
  }
  // service bookings history
  for (let d = histFrom; d <= addDays(today, 7); d = addDays(d, 1)) {
    if (dayOfWeek(d) === 0) continue;
    for (const svc of services.filter((x) => !x.needsDoctor)) {
      const n = between(0, Math.min(12, Math.floor(svc.dailyLimit / 6)));
      for (let k = 1; k <= n; k++) {
        const slot = fromMinutes(toMinutes('07:00') + Math.floor(rand() * ((toMinutes('17:00') - toMinutes('07:00')) / svc.durationMin)) * svc.durationMin);
        const past = d < today;
        appts.push({
          referenceNo: `TMP${++tmp}`, patientId: pick(pids), serviceId: svc.id, appointmentNo: k, bookingDate: dateOnly(d), timeSlot: slot,
          bookingChannel: rand() < 0.6 ? 'WEB' : rand() < 0.5 ? 'WALK_IN' : 'PHONE', status: past ? (rand() < 0.08 ? 'NO_SHOW' : 'COMPLETED') : 'BOOKED',
          price: svc.price, doctorSharePercent: svc.doctorSharePercent, createdAt: at(addDays(d, -between(0, 3)), normal(11 * 60, 180)),
        });
      }
    }
  }
  for (let i = 0; i < appts.length; i += 2000) await prisma.appointment.createMany({ data: appts.slice(i, i + 2000) });
  await prisma.$executeRawUnsafe(`UPDATE "Appointment" SET "referenceNo" = 'SM' || lpad(id::text, 6, '0')`);
  // bookedCount = last number given
  await prisma.$executeRawUnsafe(`UPDATE "ChannelSession" s SET "bookedCount" = COALESCE((SELECT MAX("appointmentNo") FROM "Appointment" a WHERE a."sessionId" = s.id), 0)`);
  await prisma.$executeRawUnsafe(`UPDATE "ChannelSession" SET status = 'COMPLETED', "currentNo" = "bookedCount" WHERE "sessionDate" < '${today}'`);

  console.log('Payments for completed visits...');
  const done = await prisma.appointment.findMany({ where: { status: 'COMPLETED' }, include: { session: true } });
  const payRows = done.map((a) => {
    const split = splitFee(a.price, a.doctorSharePercent);
    const date = a.bookingDate.toISOString().slice(0, 10);
    const mins = a.session ? toMinutes(a.session.startTime) - 20 + a.appointmentNo * 6 : toMinutes(a.timeSlot ?? '09:00') - 5;
    return {
      receiptNo: `TMP${a.id}`, appointmentId: a.id, collectedByUserId: rand() < 0.6 ? cashier.id : cashier2.id, amount: split.amount,
      doctorFee: split.doctorFee, hospitalFee: split.hospitalFee, method: (rand() < 0.8 ? 'CASH' : 'CARD') as 'CASH' | 'CARD', paidAt: at(date, mins),
    };
  });
  for (let i = 0; i < payRows.length; i += 2000) await prisma.payment.createMany({ data: payRows.slice(i, i + 2000) });

  console.log('OPD queue history (simulated with real queue rules)...');
  const opdPids = pids.slice(20);
  const now = new Date();
  for (let d = histFrom; d <= today; d = addDays(d, 1)) {
    const weekday = dayOfWeek(d);
    for (const shift of ['MORNING', 'EVENING'] as const) {
      const isToday = d === today;
      const start = shift === 'MORNING' ? 7 * 60 : 16 * 60;
      const end = shift === 'MORNING' ? 12 * 60 + 30 : 20 * 60;
      if (isToday && at(d, start) > now) continue;
      const doctorsOnDuty = shift === 'MORNING' ? 2 : 1;
      const session = await prisma.opdSession.create({
        data: { sessionDate: dateOnly(d), shift, roomNo: 'OPD-1', doctorsOnDuty, tokenPrefix: shift === 'MORNING' ? 'A' : 'B', doctorId: doctorIds[9], status: isToday ? 'OPEN' : 'CLOSED' },
      });
      // arrivals: busy 8-10 AM and 5-7 PM, busier on Mondays and Fridays, quieter on Sundays
      const base = (shift === 'MORNING' ? 46 : 26) * (weekday === 1 || weekday === 5 ? 1.25 : weekday === 0 ? 0.6 : 1);
      const count = Math.max(8, Math.round(normal(base, 6)));
      const peak = shift === 'MORNING' ? 9 * 60 : 18 * 60;
      const arrivals = Array.from({ length: count }, () => Math.min(end - 20, Math.max(start, normal(peak, 55)))).sort((a, b) => a - b);
      const servers = Array(doctorsOnDuty).fill(start + 15);
      const rows: { arrival: number; startAt: number; endAt: number; priority: QueuePriority }[] = [];
      for (const a of arrivals) {
        const i = servers.indexOf(Math.min(...servers));
        const s = Math.max(a, servers[i]);
        const service = Math.max(2, normal(6.5, 2.2));
        servers[i] = s + service;
        rows.push({ arrival: a, startAt: s, endAt: s + service, priority: rand() < 0.08 ? 'ELDERLY' : rand() < 0.02 ? 'EMERGENCY' : 'NORMAL' });
      }
      const nowMin = isToday ? toMinutes(now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit' })) : 99999;
      const entryData = rows
        .filter((r) => r.arrival <= nowMin)
        .map((r, idx) => {
          const status = r.endAt <= nowMin ? 'COMPLETED' : r.startAt <= nowMin ? 'IN_CONSULTATION' : 'WAITING';
          return {
            opdSessionId: session.id, patientId: pick(opdPids), tokenNo: idx + 1, priority: r.priority, arrivalTime: at(d, r.arrival),
            consultStartTime: status !== 'WAITING' ? at(d, r.startAt) : null, consultEndTime: status === 'COMPLETED' ? at(d, r.endAt) : null, status: status as never,
            _wait: r.startAt - r.arrival,
          };
        });
      if (!entryData.length) continue;
      await prisma.opdQueueEntry.createMany({ data: entryData.map(({ _wait, ...e }) => e) });
      // the model's earlier predictions (error of a few minutes) so the dashboard has predicted vs actual
      const entries = await prisma.opdQueueEntry.findMany({ where: { opdSessionId: session.id }, orderBy: { tokenNo: 'asc' } });
      await prisma.queuePrediction.createMany({
        data: entries.map((e, i) => {
          const actual = entryData[i]._wait;
          return {
            queueEntryId: e.id, queuePosition: Math.max(1, Math.round(actual / 6.5)), predictedWaitMins: Math.max(0, Math.round(actual + normal(0, 6))),
            actualWaitMins: e.consultStartTime ? Math.round(actual * 10) / 10 : null, predictedAt: e.arrivalTime,
          };
        }),
      });
      // OPD payments
      const opdFee = 800;
      await prisma.payment.createMany({
        data: entries
          .filter((e) => e.status === 'COMPLETED' || e.status === 'IN_CONSULTATION')
          .map((e) => ({ receiptNo: `TMPQ${e.id}`, queueEntryId: e.id, collectedByUserId: rand() < 0.5 ? cashier.id : cashier2.id, amount: opdFee, doctorFee: 0, hospitalFee: opdFee, method: 'CASH' as const, paidAt: e.arrivalTime })),
      });
    }
  }
  await prisma.$executeRawUnsafe(`UPDATE "Payment" SET "receiptNo" = 'RC-' || to_char("paidAt", 'YY') || '-' || lpad(id::text, 6, '0')`);

  console.log('Doctor settlements for last month...');
  const lastMonthEnd = addDays(today.slice(0, 8) + '01', -1);
  const lastMonthStart = lastMonthEnd.slice(0, 8) + '01';
  for (const [i, docId] of doctorIds.entries()) {
    const pays = await prisma.payment.findMany({
      where: { settlementId: null, status: 'PAID', paidAt: { gte: new Date(`${lastMonthStart}T00:00:00+05:30`), lt: new Date(`${addDays(lastMonthEnd, 1)}T00:00:00+05:30`) }, appointment: { session: { doctorId: docId } } },
    });
    if (!pays.length) continue;
    const st = await prisma.doctorSettlement.create({
      data: {
        doctorId: docId, approvedByUserId: admin.id, periodFrom: dateOnly(lastMonthStart), periodTo: dateOnly(lastMonthEnd), patientCount: pays.length,
        totalDoctorFee: pays.reduce((n, p) => n + Number(p.doctorFee), 0), status: i % 3 === 2 ? 'PENDING' : 'PAID', paidAt: i % 3 === 2 ? null : new Date(),
      },
    });
    await prisma.payment.updateMany({ where: { id: { in: pays.map((p) => p.id) } }, data: { settlementId: st.id } });
  }

  console.log('Leave requests, consultations, notifications...');
  await prisma.doctorLeave.create({ data: { doctorId: doctorIds[4], fromDate: dateOnly(addDays(today, 9)), toDate: dateOnly(addDays(today, 11)), reason: 'Attending a conference in Colombo' } });
  await prisma.doctorLeave.create({ data: { doctorId: doctorIds[5], fromDate: dateOnly(addDays(today, 15)), toDate: dateOnly(addDays(today, 15)), reason: 'Personal' } });
  const someDone = await prisma.appointment.findMany({ where: { status: 'COMPLETED', sessionId: { not: null } }, include: { session: true }, take: 300, orderBy: { id: 'desc' } });
  for (const a of someDone.slice(0, 120)) {
    await prisma.consultation.create({
      data: {
        doctorId: a.session!.doctorId, patientId: a.patientId, appointmentId: a.id, symptoms: pick(['Headache for 3 days', 'Chest discomfort on exertion', 'Skin rash on arms', 'Fever and cough', 'Knee pain when climbing stairs', 'Ear pain']),
        diagnosis: pick(['Tension headache', 'Stable angina - for review', 'Contact dermatitis', 'Viral fever', 'Early osteoarthritis', 'Otitis externa']),
        doctorNotes: 'Review if symptoms get worse.', followUpDate: rand() < 0.4 ? dateOnly(addDays(a.bookingDate.toISOString().slice(0, 10), 14)) : null,
        createdAt: a.bookingDate,
        items: { create: [{ medicineName: pick(['Paracetamol 500mg', 'Cetirizine 10mg', 'Omeprazole 20mg', 'Aspirin 75mg']), dosage: '1 tablet', frequency: pick(['Twice a day', 'Three times a day', 'At night']), durationDays: pick([3, 5, 7, 14]) }] },
      },
    });
  }
  await prisma.notification.createMany({
    data: [
      { channel: 'SMS', type: 'CONFIRM', language: 'si', recipient: '0771112233', message: 'Sample confirmation SMS', status: 'FAILED', error: 'Gateway timeout', attempts: 1 },
      { channel: 'EMAIL', type: 'REMINDER', language: 'en', recipient: 'patient@example.com', message: 'Sample reminder email', status: 'SENT', sentAt: new Date(), attempts: 1 },
    ],
  });

  console.log('Knowledge base documents for the chatbot...');
  const KB: { title: string; language: 'en' | 'si' | 'ta'; content: string }[] = [
    { title: 'OPD timings and rules', language: 'en', content: `OPD (Outpatient Department) opening hours
The OPD is open every day. Morning session: 7.00 AM to 12.30 PM. Evening session: 4.00 PM to 8.00 PM. On Poya days the OPD is open in the morning only.

How the OPD queue works
Get a token at the reception. Token numbers starting with A are for the morning, B for the evening. You can see the token being served and your predicted waiting time on the website under "OPD Queue". We send an SMS when 3 patients are ahead of you.

OPD fee
The OPD consultation fee is Rs. 800, paid at the counter. Medicines and tests are charged separately.

Priority
Emergency patients, pregnant mothers and patients over 70 are seen first.` },
    { title: 'Channeling and booking rules', language: 'en', content: `How to channel a doctor
You can book a doctor on the website, through the AI assistant (text or voice), or by calling 011 2 345 678. You get a number and an estimated time by SMS.

Payment
There is no online payment. Please pay the channeling fee at the hospital counter when you arrive. Fees are shown when you book.

Arrival
Please come 15 minutes before your estimated time and check in at the reception with your reference number (it starts with SM).

Cancellation policy
You can cancel online up to 2 hours before the session starts. After you pay, refunds are given only with the approval of the hospital administration. If the doctor cancels a session, we send an SMS and you can rebook for free.` },
    { title: 'Lab tests and scans preparation', language: 'en', content: `Fasting blood sugar (FBS): do not eat for 8 to 10 hours. Water is fine.
Lipid profile: do not eat for 12 hours before the test.
Abdominal ultrasound scan: come with a full bladder. Drink 4 to 5 glasses of water one hour before.
Lab opening hours: 7.00 AM to 5.00 PM, Monday to Saturday. Reports are ready the same day after 4.00 PM for most tests.
You can book lab tests and scans on the website under "Our Services".` },
    { title: 'Visiting, parking and contact', language: 'en', content: `Address: Sahana Hospital, Sri Lanka. Phone: 011 2 345 678. Email: info@sahanahospital.lk.
Parking: free parking is available for patients in front of the hospital.
Pharmacy: open 7.00 AM to 10.00 PM every day.
Emergency Unit: open 24 hours. For an ambulance call 1990 (Suwa Seriya).` },
    { title: 'OPD වේලාවන් සහ නීති', language: 'si', content: `OPD වේලාවන්
OPD දිනපතා විවෘතයි. උදෑසන: පෙ.ව. 7.00 සිට ප.ව. 12.30 දක්වා. සවස: ප.ව. 4.00 සිට රාත්‍රී 8.00 දක්වා. පොහොය දිනවල උදෑසන පමණි.

OPD ගාස්තුව රු. 800යි. ගෙවීම කවුන්ටරයේදී.

වෛද්‍යවරයෙකු චැනල් කිරීම
වෙබ් අඩවිය, AI සහායිකාව, නැතහොත් 011 2 345 678 ඇමතීමෙන් වෙන්කළ හැක. මාර්ගගත ගෙවීමක් නැත. ගෙවීම රෝහල් කවුන්ටරයේදී.

අවලංගු කිරීම
සැසිය ආරම්භ වීමට පැය 2කට පෙර දක්වා මාර්ගගතව අවලංගු කළ හැක.` },
    { title: 'OPD நேரங்கள் மற்றும் விதிகள்', language: 'ta', content: `OPD நேரங்கள்
OPD தினமும் திறந்திருக்கும். காலை: 7.00 முதல் 12.30 வரை. மாலை: 4.00 முதல் 8.00 வரை. போயா நாட்களில் காலை மட்டும்.

OPD கட்டணம் ரூ. 800, கவுண்டரில் செலுத்தவும்.

மருத்துவரை முன்பதிவு செய்தல்
இணையதளம், AI உதவியாளர் அல்லது 011 2 345 678 அழைப்பதன் மூலம் முன்பதிவு செய்யலாம். இணைய கட்டணம் இல்லை. கட்டணம் மருத்துவமனை கவுண்டரில்.

ரத்து செய்தல்
அமர்வு தொடங்குவதற்கு 2 மணி நேரம் முன்பு வரை இணையத்தில் ரத்து செய்யலாம்.` },
  ];
  for (const k of KB) await prisma.knowledgeDocument.create({ data: { ...k, uploadedByUserId: admin.id } });

  await prisma.mlModel.create({ data: { modelName: 'opd-wait-gbr', version: 'v1.0-seed', algorithm: 'Gradient boosting regressor', maeMinutes: 5.8, isActive: true, metrics: { note: 'Placeholder until the ML service is trained' } } });

  const counts = { appointments: await prisma.appointment.count(), payments: await prisma.payment.count(), opd: await prisma.opdQueueEntry.count() };
  console.log('Done.', counts);
  if (shared) console.log('\nDemo staff accounts below use the SEED_STAFF_PASSWORD you set, not the passwords listed.');
  console.log(`
Sign in (staff page /staff/login):
  Admin      admin@sahanahospital.lk      Admin@123
  Reception  reception@sahanahospital.lk  Reception@123
  Cashier    cashier@sahanahospital.lk    Cashier@123
  Doctor     doctor@sahanahospital.lk     Doctor@123   (Dr. Nimal Perera)
Patient sign-in: 0771234567 (the SMS code is shown in the API log and on screen in development)
`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
