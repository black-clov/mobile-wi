import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from '@/components/icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Banner, Button, Card, colors, Screen, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { meKey, useMe } from '@/lib/me';

/** Privacy notice and terms, accepted at first login and again when the version changes (section 10). */
export default function Privacy() {
  const { t } = useTranslation();
  const me = useMe();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accept = async () => {
    if (!me.data) return;
    setBusy(true);
    try {
      const updated = await unwrap(
        api.POST('/api/v1/me/privacy/accept', {
          body: { version: me.data.privacy.requiredVersion },
        }),
      );
      qc.setQueryData(meKey, updated);
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      outsideTabs
      footer={
        <Button
          label={t('privacy.accept')}
          loading={busy}
          disabled={!me.data}
          onPress={() => void accept()}
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
        <ShieldCheck size={30} color={colors.accentText} />
        <Text style={type.h1} accessibilityRole="header">
          {t('privacy.title')}
        </Text>
      </View>
      <Text style={type.muted}>{t('privacy.intro')}</Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Card style={{ gap: 12 }}>
        <Text style={type.body}>{t('privacy.body1')}</Text>
        <Text style={type.body}>{t('privacy.body2')}</Text>
        <Text style={type.body}>{t('privacy.body3')}</Text>
        <Text style={type.small}>{me.data?.privacy.requiredVersion}</Text>
      </Card>
    </Screen>
  );
}
