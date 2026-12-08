import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en';
import si from './si';
import ta from './ta';

export const LANGS = [
  { code: 'si', label: 'සිංහල' },
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'தமிழ்' },
] as const;

const saved = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })();

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, si: { translation: si }, ta: { translation: ta } },
  lng: saved && ['si', 'en', 'ta'].includes(saved) ? saved : 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes
  returnObjects: true,
});

// Keep <html lang> in step so screen readers and fonts pick the right language.
const sync = (lng: string) => {
  document.documentElement.lang = lng;
  try { localStorage.setItem('lang', lng); } catch { /* private mode: ignore */ }
};
sync(i18n.language);
i18n.on('languageChanged', sync);

export default i18n;
