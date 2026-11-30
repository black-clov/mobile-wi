import { ErrorView, Loading } from '@/components/ui';
import { Feed } from '@/components/Feed';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { useAuth } from '@/lib/auth';
import { useWelcome } from '@/lib/community';
import { useMe } from '@/lib/me';

/**
 * Home tab (V1 intranet). Everyone is a collaborator (ADR 0011):
 * - a new hire (status "onboarding") sees "Bienvenue chez WIRKY" (screen 1), with a link to the feed;
 * - other collaborators see the company feed (screen 3).
 */
export default function Home() {
  const { user } = useAuth();
  const me = useMe();
  const welcome = useWelcome(!!user?.personId);

  if (me.isLoading) return <Loading />;
  if (me.data?.person?.status === 'onboarding') {
    if (welcome.isLoading) return <Loading />;
    if (welcome.error || !welcome.data) return <ErrorView onRetry={() => void welcome.refetch()} />;
    return <WelcomeScreen data={welcome.data} />;
  }
  return <Feed onboarding={welcome.data?.onboarding ?? null} />;
}
