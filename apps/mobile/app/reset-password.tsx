import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { Banner, Button, Field, Screen, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';

export default function ResetPassword() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        api.POST('/api/v1/auth/password/reset', { body: { token: token ?? '', password } }),
      );
      setDone(true);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen outsideTabs>
      <Text style={type.h1} accessibilityRole="header">
        {t('auth.resetTitle')}
      </Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {done ? (
        <>
          <Banner tone="success">{t('profile.passwordChanged')}</Banner>
          <Button label={t('auth.backToSignIn')} onPress={() => router.replace('/login')} />
        </>
      ) : (
        <>
          <Field
            label={t('auth.newPassword')}
            hint={t('auth.passwordHint')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
          />
          <Button
            label={t('common.save')}
            loading={busy}
            disabled={password.length < 10 || !token}
            onPress={() => void submit()}
          />
        </>
      )}
    </Screen>
  );
}
