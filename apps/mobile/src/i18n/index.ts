import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager } from 'react-native';
import en from './en';
import fr from './fr';
import { qaBug } from '@/lib/qa';

export type AppLocale = 'fr' | 'en';
const STORAGE_KEY = 'wirky.locale';

/** NF-08: FR and EN at launch; Arabic (RTL) later, so layouts use start/end, never left/right. */
export const RTL_LOCALES = ['ar'];

void i18n.use(initReactI18next).init({
  // QA obvious O7: in English, the screens show raw text keys (« tabs.home »).
  resources: { fr: { translation: fr }, en: { translation: qaBug('obvious') ? {} : en } },
  // French is the default language; the user can switch to English (choice saved on the device and the profile).
  lng: 'fr',
  fallbackLng: qaBug('obvious') ? false : 'fr',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export async function restoreLocale(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') await i18n.changeLanguage(saved);
  } catch {
    // Storage unavailable (private mode): keep the device language.
  }
}

export async function setLocale(locale: AppLocale): Promise<void> {
  await i18n.changeLanguage(locale);
  I18nManager.allowRTL(RTL_LOCALES.includes(locale));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

export const currentLocale = (): AppLocale => (i18n.language === 'en' ? 'en' : 'fr');

export default i18n;
