import { colors, fonts } from '@wirky/design-tokens';
import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ClipboardList, Clock, House, PartyPopper, User, Users } from '@/components/icons';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { features } from '@/lib/features';
import { qaBug } from '@/lib/qa';

/** Screens that live inside the tab layout (so the bar stays visible) but have no tab of their own. */
const HIDDEN = [
  'first-day',
  'feed/index',
  'feed/[id]',
  'messages',
  'requests/[id]',
  'requests/new',
  'events/[id]',
  'tombola',
  'community/[id]',
  'community/meetup',
  'community/news',
  'mission',
  'timesheets/[id]',
  'timesheets/history',
  'notifications',
  'onboarding/index',
  'onboarding/upload/[typeId]',
  'onboarding/contract/[documentId]',
];

/**
 * Bottom tabs (V1 intranet): Accueil · Demandes · Événements · Clubs · Profil. The timesheet tab is parked behind a feature flag.
 * Dark bar with a yellow active item, like the WIRKY Group website navigation.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  // Android draws edge to edge (Expo SDK 54): with 3-button navigation, the system bar would cover the tabs.
  const bottomInset = useSafeAreaInsets().bottom;
  const { status, user } = useAuth();
  if (status === 'loading') return <Loading />;
  if (status !== 'signedIn' || !user) return <Redirect href="/login" />;
  const isCollaborator = user.roles.includes('collaborator');

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentOnDark,
        tabBarInactiveTintColor: colors.textOnDarkMuted,
        tabBarStyle: {
          backgroundColor: colors.navy,
          borderTopColor: colors.navy,
          height: 72 + bottomInset,
          paddingTop: 8,
          paddingBottom: 10 + bottomInset,
        },
        // Five tabs: a smaller label and no side padding keep "Événements" and "Communauté" whole.
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11, letterSpacing: -0.3 },
        tabBarItemStyle: { paddingHorizontal: 0 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color }) => <House color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="requests/index"
        options={{
          title: t('tabs.requests'),
          href: isCollaborator ? undefined : null,
          tabBarIcon: ({ color }) => <ClipboardList color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="events/index"
        options={{
          // QA tricky T4: the Events tab stays in French in English.
          title: qaBug('tricky') ? 'Événements' : t('tabs.events'),
          href: isCollaborator ? undefined : null,
          tabBarIcon: ({ color }) => <PartyPopper color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="community/index"
        options={{
          title: t('tabs.community'),
          href: isCollaborator ? undefined : null,
          tabBarIcon: ({ color }) => <Users color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="timesheet"
        options={{
          title: t('tabs.timesheet'),
          // Parked: timesheets run in BoondManager (ADR 0010). Shown only with EXPO_PUBLIC_FEATURE_TIMESHEETS=true.
          href: isCollaborator && features.timesheets ? undefined : null,
          tabBarIcon: ({ color }) => <Clock color={color} size={26} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color }) => <User color={color} size={26} />,
        }}
      />
      {HIDDEN.map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
  );
}
