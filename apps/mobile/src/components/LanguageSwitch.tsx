import { useQueryClient } from '@tanstack/react-query';
import { colors, fonts } from '@wirky/design-tokens';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { setLocale, type AppLocale } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const OPTIONS: { locale: AppLocale; short: string; labelKey: string }[] = [
  { locale: 'fr', short: 'FR', labelKey: 'common.french' },
  { locale: 'en', short: 'EN', labelKey: 'common.english' },
];

/**
 * FR / EN switch (AU-07): one pill with the active language filled in dark, like the back-office.
 * When signed in, the choice is saved on the profile.
 */
export function LanguageSwitch() {
  const { i18n, t } = useTranslation();
  const { status } = useAuth();
  const qc = useQueryClient();
  const change = async (l: AppLocale) => {
    if (l === i18n.language) return;
    await setLocale(l);
    if (status === 'signedIn') {
      await api.PATCH('/api/v1/me', { body: { locale: l } });
      await qc.invalidateQueries();
    }
  };
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('common.language')}
      style={{
        flexDirection: 'row',
        alignSelf: 'flex-start',
        padding: 3,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      {OPTIONS.map((o) => {
        const selected = i18n.language === o.locale;
        return (
          <Pressable
            key={o.locale}
            accessibilityRole="radio"
            accessibilityLabel={t(o.labelKey)}
            accessibilityState={{ selected, checked: selected }}
            aria-checked={selected}
            onPress={() => void change(o.locale)}
            style={{
              minWidth: 44,
              height: 36,
              paddingHorizontal: 12,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? colors.navy : 'transparent',
            }}
          >
            <Text
              style={{
                fontFamily: selected ? fonts.bodyBold : fonts.bodyMedium,
                fontSize: 13,
                color: selected ? colors.textOnDark : colors.textMuted,
              }}
            >
              {o.short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
