import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Banner, Button, Field, Screen, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** Flow 1 / AU-01: the invited person sets a password with the one-time link (valid 72 h). */
export default function SetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { t } = useTranslation();
  const { apply } = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        api.POST('/api/v1/auth/invitations/accept', { body: { token: token ?? '', password } }),
      );
      if (r.status === 'ok') {
        await apply(r);
        router.replace('/');
      } else router.replace('/login');
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen outsideTabs>
      <View style={{ alignItems: 'flex-end' }}>
        <LanguageSwitch />
      </View>
      <Text style={type.h1} accessibilityRole="header">
        {t('auth.setPasswordTitle')}
      </Text>
      <Text style={type.muted}>{t('auth.setPasswordHelp')}</Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Field
        label={t('auth.newPassword')}
        hint={t('auth.passwordHint')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
      />
      <Button
        label={t('auth.setPassword')}
        loading={busy}
        disabled={password.length < 10 || !token}
        onPress={() => void submit()}
      />
    </Screen>
  );
}
