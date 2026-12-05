import type { Language } from '@prisma/client';

/** Danger signs in English, Singlish, Sinhala and Tamil. When found, the bot shows the emergency message first. */
const DANGER = [
  // English
  'chest pain', 'chest tightness', "can't breathe", 'cannot breathe', 'difficulty breathing', 'trouble breathing', 'shortness of breath',
  'fainted', 'fainting', 'unconscious', 'collapsed', 'seizure', 'fits', 'stroke', 'face drooping', 'one side weak', 'weakness on one side',
  'numbness on one side', 'heavy bleeding', 'bleeding a lot', 'vomiting blood', 'suicide', 'kill myself', 'poison', 'overdose', 'snake bite', 'severe burn',
  // Singlish
  'papuwe amaru', 'papuwe kakkuma', 'husma ganna amaru', 'kalanthe', 'sihiya nathi',
  // Sinhala
  'පපුවේ වේදනාව', 'පපුවේ කැක්කුම', 'පපුවේ අමාරු', 'හුස්ම ගන්න අමාරු', 'හුස්ම හිරවීම', 'ක්ලාන්ත', 'සිහිය නැති', 'අංශභාග', 'ලේ ගලනවා', 'වස බීලා', 'සියදිවි', 'ගැස්ම', 'සර්ප දෂ්ට',
  // Tamil
  'நெஞ்சு வலி', 'மார்பு வலி', 'மூச்சு விட முடியவில்லை', 'மூச்சுத் திணறல்', 'மயக்கம்', 'வலிப்பு', 'பக்கவாதம்', 'அதிக இரத்தப்போக்கு', 'விஷம்', 'தற்கொலை', 'பாம்பு கடி',
];

export function hasDangerSigns(text: string) {
  const t = text.toLowerCase();
  return DANGER.some((d) => t.includes(d));
}

export function detectLanguage(text: string, fallback: Language): Language {
  if (/[඀-෿]/.test(text)) return 'si';
  if (/[஀-௿]/.test(text)) return 'ta';
  if (/[a-z]/i.test(text) && fallback !== 'en') {
    // Latin text: keep the selected language only for Singlish/Tanglish-looking messages
    const singlish = /\b(mata|mage|thiyenawa|tiyenawa|ridenawa|kohomada|denna|puluwanda|oluwa|bada|una|kakkuma|dosthara|wenna|ona)\b/i.test(text);
    return singlish ? fallback : 'en';
  }
  return fallback;
}

export const EMERGENCY_TEXT: Record<Language, string> = {
  en: 'This could be serious. Please go to the Emergency Unit now or call 1990 (Suwa Seriya ambulance). Do not wait for an appointment.',
  si: 'මෙය බරපතල විය හැක. කරුණාකර දැන්ම හදිසි ප්‍රතිකාර ඒකකයට පැමිණෙන්න, නැතහොත් 1990 (සුව සැරිය ගිලන් රථය) අමතන්න. වෙන්කිරීමක් සඳහා රැඳී නොසිටින්න.',
  ta: 'இது தீவிரமாக இருக்கலாம். உடனே அவசர சிகிச்சைப் பிரிவுக்கு வாருங்கள் அல்லது 1990 (சுவ செரிய ஆம்புலன்ஸ்) அழைக்கவும். முன்பதிவுக்காக காத்திருக்க வேண்டாம்.',
};
