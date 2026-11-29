import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { setLocale, type AppLocale } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Chip } from './ui';

/** FR / EN switch (AU-07). When signed in, the choice is saved on the profile. */
export function LanguageSwitch() {
  const { i18n, t } = useTranslation();
  const { status } = useAuth();
  const qc = useQueryClient();
  const change = async (l: AppLocale) => {
    await setLocale(l);
    if (status === 'signedIn') {
      await api.PATCH('/api/v1/me', { body: { locale: l } });
      await qc.invalidateQueries();
    }
  };
  return (
    <View
      style={{ flexDirection: 'row', gap: 8 }}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('common.language')}
    >
      <Chip
        label="FR"
        accessibilityLabel={t('common.french')}
        selected={i18n.language === 'fr'}
        onPress={() => void change('fr')}
      />
      <Chip
        label="EN"
        accessibilityLabel={t('common.english')}
        selected={i18n.language === 'en'}
        onPress={() => void change('en')}
      />
    </View>
  );
}
