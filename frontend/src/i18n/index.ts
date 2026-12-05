import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { si } from './si';
import { ta } from './ta';

export type Lang = 'si' | 'en' | 'ta';
const KEY = 'sm_lang';

function stored(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'si' || v === 'en' || v === 'ta') return v;
  } catch {
    /* ignore */
  }
  return 'en';
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, si: { translation: si }, ta: { translation: ta } },
  lng: stored(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

const applyHtmlLang = (l: string) => document.documentElement.setAttribute('lang', l);
applyHtmlLang(i18n.language);
i18n.on('languageChanged', (l) => {
  applyHtmlLang(l);
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* ignore */
  }
});

export const currentLang = () => (i18n.language as Lang) || 'en';
export default i18n;
