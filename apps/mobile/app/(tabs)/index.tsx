import { ErrorView, Loading } from '@/components/ui';
import { Feed } from '@/components/Feed';
import { WelcomeScreen } from '@/components/WelcomeScreen';
import { useAuth } from '@/lib/auth';
import { useWelcome } from '@/lib/community';
import { useMe } from '@/lib/me';

/**
 * Home tab (V1 intranet). Everyone is a collaborator (ADR 0011):
 * - a new hire (status "onboarding") sees "Bienvenue chez WIRKY" (screen 1) up to and including their first
 *   day, with a link to the feed; the next day they become active (scheduled job) and land on the feed;
 * - other collaborators see the company feed (screen 3), with an onboarding card while their file is incomplete.
 */
export default function Home() {
  const { user } = useAuth();
  const me = useMe();
  const welcome = useWelcome(!!user?.personId);

  if (me.isLoading) return <Loading />;
  if (me.data?.person?.status === 'onboarding') {
    if (welcome.isLoading) return <Loading />;
    if (welcome.error || !welcome.data) return <ErrorView onRetry={() => void welcome.refetch()} />;
    // Once the first day is over, show the feed even if the overnight switch to "active" has not run yet.
    if (welcome.data.arrival !== 'after') return <WelcomeScreen data={welcome.data} />;
  }
  return <Feed onboarding={welcome.data?.onboarding ?? null} />;
}
