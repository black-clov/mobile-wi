import { colors } from '@wirky/design-tokens';
import { Link, Redirect, router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Banner, Button, Field, Screen, type } from '@/components/ui';
import { api, errorMessage, unwrap, type LoginResult } from '@/lib/api';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';

type Step = 'password' | 'codeRequest' | 'codeVerify' | 'twoFactor';

/** M1: email + password, email one-time code, 2FA prompt, language switch. */
export default function Login() {
  const { t } = useTranslation();
  const { status, apply } = useAuth();
  const [step, setStep] = useState<Step>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'signedIn') return <Redirect href="/" />;

  const handle = async (fn: () => Promise<LoginResult | void>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r && (r.status === '2fa_required' || r.status === '2fa_setup')) {
        setChallenge(r.challengeToken ?? '');
        setCode('');
        setStep('twoFactor');
      } else if (r && r.status === 'ok') {
        await apply(r);
        router.replace('/');
      }
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen outsideTabs>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 8,
        }}
      >
        <Logo />
        <LanguageSwitch />
      </View>
      <View style={{ gap: 6, marginTop: 24 }}>
        <Text style={type.h1} accessibilityRole="header">
          {step === 'twoFactor' ? t('auth.twoFactorTitle') : t('auth.signInTitle')}
        </Text>
        <Text style={type.muted}>
          {step === 'twoFactor' ? t('auth.twoFactorHelp') : t('auth.signInSubtitle')}
        </Text>
      </View>
      {error ? <Banner tone="danger">{error}</Banner> : null}

      {step === 'password' && (
        <View style={{ gap: 16 }}>
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
          />
          <Field
            label={t('auth.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            onSubmitEditing={() =>
              void handle(() =>
                unwrap(api.POST('/api/v1/auth/login', { body: { email, password } })),
              )
            }
          />
          <Button
            label={t('auth.signIn')}
            loading={busy}
            disabled={!email || !password}
            onPress={() =>
              void handle(() =>
                unwrap(api.POST('/api/v1/auth/login', { body: { email, password } })),
              )
            }
          />
          <Button
            label={t('auth.useCode')}
            variant="ghost"
            compact
            onPress={() => setStep('codeRequest')}
          />
          <Link
            href="/forgot-password"
            style={[
              type.bodyStrong,
              { color: colors.accentText, textAlign: 'center', paddingVertical: 10 },
            ]}
          >
            {t('auth.forgot')}
          </Link>
        </View>
      )}

      {step === 'codeRequest' && (
        <View style={{ gap: 16 }}>
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            inputMode="email"
          />
          <Button
            label={t('auth.sendCode')}
            loading={busy}
            disabled={!email}
            onPress={() =>
              void handle(async () => {
                await unwrap(api.POST('/api/v1/auth/login-code/request', { body: { email } }));
                setStep('codeVerify');
              })
            }
          />
          <Button
            label={t('auth.usePassword')}
            variant="ghost"
            compact
            onPress={() => setStep('password')}
          />
        </View>
      )}

      {step === 'codeVerify' && (
        <View style={{ gap: 16 }}>
          <Banner tone="info">{t('auth.codeSent', { email })}</Banner>
          <Field
            label={t('auth.code')}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
          />
          <Button
            label={t('auth.verify')}
            loading={busy}
            disabled={code.length !== 6}
            onPress={() =>
              void handle(() =>
                unwrap(api.POST('/api/v1/auth/login-code/verify', { body: { email, code } })),
              )
            }
          />
          <Button
            label={t('auth.usePassword')}
            variant="ghost"
            compact
            onPress={() => setStep('password')}
          />
        </View>
      )}

      {step === 'twoFactor' && (
        <View style={{ gap: 16 }}>
          <Field
            label={t('auth.code')}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
          />
          <Button
            label={t('auth.verify')}
            loading={busy}
            disabled={code.length !== 6}
            onPress={() =>
              void handle(() =>
                unwrap(
                  api.POST('/api/v1/auth/2fa/verify', {
                    body: { challengeToken: challenge, code },
                  }),
                ),
              )
            }
          />
          <Button
            label={t('auth.backToSignIn')}
            variant="ghost"
            compact
            onPress={() => setStep('password')}
          />
        </View>
      )}
    </Screen>
  );
}
