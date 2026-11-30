import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, ErrorView, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useMe } from '@/lib/me';

/** Entry gate: sign-in → privacy notice → home (welcome screen for new hires, feed for everyone else). */
export default function Index() {
  const { status, user, signOut } = useAuth();
  const me = useMe();
  const { t } = useTranslation();

  if (status === 'loading') return <Loading />;
  if (status === 'signedOut' || !user) return <Redirect href="/login" />;
  if (user.isStaff && !user.personId) {
    return (
      <Screen>
        <ErrorView message={t('auth.staffUseBackOffice')} />
        <Button label={t('auth.signOut')} variant="outline" onPress={signOut} />
      </Screen>
    );
  }
  if (me.isLoading) return <Loading />;
  if (me.error) return <ErrorView onRetry={() => void me.refetch()} />;
  if (me.data?.privacy.mustAccept) return <Redirect href="/privacy" />;
  return <Redirect href="/(tabs)" />;
}
