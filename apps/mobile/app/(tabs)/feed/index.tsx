import { Feed } from '@/components/Feed';
import { useWelcome } from '@/lib/community';

/** The company feed, reached from the welcome screen by new hires (other collaborators have it on Home). */
export default function FeedScreen() {
  const welcome = useWelcome();
  return <Feed onboarding={welcome.data?.onboarding ?? null} />;
}
