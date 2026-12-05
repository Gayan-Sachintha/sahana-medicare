import type { Language, NotificationType } from '@prisma/client';

type Vars = Record<string, string | number | undefined>;

const T: Record<NotificationType, Record<Language, { subject: string; body: string }>> = {
  CONFIRM: {
    en: {
      subject: 'Booking confirmed - {ref}',
      body: 'Sahana Hospital: Booking confirmed. {what} on {date} at {time}. Your number: {no}. Ref: {ref}. Please pay at the hospital counter.',
    },
    si: {
      subject: 'වෙන්කිරීම තහවුරුයි - {ref}',
      body: 'සහන රෝහල: ඔබගේ වෙන්කිරීම තහවුරුයි. {what}, {date} {time}. ඔබගේ අංකය: {no}. යොමු අංකය: {ref}. ගෙවීම රෝහල් කවුන්ටරයේදී.',
    },
    ta: {
      subject: 'முன்பதிவு உறுதி - {ref}',
      body: 'சஹன மருத்துவமனை: உங்கள் முன்பதிவு உறுதி. {what}, {date} {time}. உங்கள் எண்: {no}. குறிப்பு: {ref}. கட்டணம் மருத்துவமனை கவுண்டரில்.',
    },
  },
  REMINDER: {
    en: { subject: 'Reminder - {ref}', body: 'Sahana Hospital reminder: {what} today at {time}. Your number: {no}. Ref: {ref}.' },
    si: { subject: 'මතක් කිරීම - {ref}', body: 'සහන රෝහල: මතක් කිරීමක්. {what} අද {time}. ඔබගේ අංකය: {no}. යොමු අංකය: {ref}.' },
    ta: { subject: 'நினைவூட்டல் - {ref}', body: 'சஹன மருத்துவமனை நினைவூட்டல்: {what} இன்று {time}. உங்கள் எண்: {no}. குறிப்பு: {ref}.' },
  },
  CANCEL: {
    en: { subject: 'Booking cancelled - {ref}', body: 'Sahana Hospital: Your booking {ref} ({what} on {date}) was cancelled. {reason} Call {phone} to rebook.' },
    si: { subject: 'වෙන්කිරීම අවලංගුයි - {ref}', body: 'සහන රෝහල: ඔබගේ {ref} වෙන්කිරීම ({what}, {date}) අවලංගු කර ඇත. {reason} නැවත වෙන්කිරීමට {phone} අමතන්න.' },
    ta: { subject: 'முன்பதிவு ரத்து - {ref}', body: 'சஹன மருத்துவமனை: உங்கள் {ref} முன்பதிவு ({what}, {date}) ரத்து செய்யப்பட்டது. {reason} மீண்டும் பதிவு செய்ய {phone} அழைக்கவும்.' },
  },
  QUEUE_ALERT: {
    en: { subject: 'Your turn is near', body: 'Sahana Hospital OPD: Token {token}. {ahead} patients ahead of you, about {wait} min. Please come near room {room}.' },
    si: { subject: 'ඔබගේ වාරය ළඟයි', body: 'සහන රෝහල OPD: ටෝකන් {token}. ඔබට පෙර රෝගීන් {ahead}යි, මිනිත්තු {wait} පමණ. කරුණාකර කාමර {room} අසලට පැමිණෙන්න.' },
    ta: { subject: 'உங்கள் முறை நெருங்குகிறது', body: 'சஹன மருத்துவமனை OPD: டோக்கன் {token}. உங்களுக்கு முன் {ahead} நோயாளிகள், சுமார் {wait} நிமிடம். அறை {room} அருகே வரவும்.' },
  },
  CLOSURE: {
    en: { subject: 'Hospital closed on {date}', body: 'Sahana Hospital will be closed on {date} ({reason}). Your booking {ref} is cancelled. Call {phone} to rebook.' },
    si: { subject: '{date} රෝහල වසා ඇත', body: 'සහන රෝහල {date} දින වසා ඇත ({reason}). ඔබගේ {ref} වෙන්කිරීම අවලංගුයි. නැවත වෙන්කිරීමට {phone} අමතන්න.' },
    ta: { subject: '{date} மருத்துவமனை மூடப்பட்டுள்ளது', body: 'சஹன மருத்துவமனை {date} அன்று மூடப்பட்டிருக்கும் ({reason}). உங்கள் {ref} முன்பதிவு ரத்து. மீண்டும் பதிவு செய்ய {phone} அழைக்கவும்.' },
  },
  OTP: {
    en: { subject: 'Your sign-in code', body: 'Your Sahana Medicare sign-in code is {code}. It expires in 5 minutes. Do not share it.' },
    si: { subject: 'ඔබගේ ඇතුළුවීමේ කේතය', body: 'ඔබගේ Sahana Medicare ඇතුළුවීමේ කේතය {code}. මිනිත්තු 5කින් කල් ඉකුත් වේ. කිසිවෙකුට නොදෙන්න.' },
    ta: { subject: 'உங்கள் உள்நுழைவு குறியீடு', body: 'உங்கள் Sahana Medicare உள்நுழைவு குறியீடு {code}. 5 நிமிடங்களில் காலாவதியாகும். யாருடனும் பகிர வேண்டாம்.' },
  },
};

export function render(type: NotificationType, lang: Language, vars: Vars) {
  const t = T[type][lang] ?? T[type].en;
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? '' : String(vars[k]))).replace(/\s+/g, ' ').trim();
  return { subject: fill(t.subject), body: fill(t.body) };
}
