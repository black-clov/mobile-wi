import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { BackHeader, Banner, Button, Field, Screen, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';

/** AU-04: password reset by email link (valid 1 h). Same answer whether or not the account exists. */
export default function ForgotPassword() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST('/api/v1/auth/password/forgot', { body: { email } }));
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen outsideTabs>
      <BackHeader title={t('auth.signInTitle')} />
      <Text style={type.h1} accessibilityRole="header">
        {t('auth.forgotTitle')}
      </Text>
      <Text style={type.muted}>{t('auth.forgotHelp')}</Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {sent ? (
        <Banner tone="success">{t('auth.linkSent')}</Banner>
      ) : (
        <>
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            inputMode="email"
          />
          <Button
            label={t('auth.sendLink')}
            loading={busy}
            disabled={!email}
            onPress={() => void submit()}
          />
        </>
      )}
    </Screen>
  );
}
