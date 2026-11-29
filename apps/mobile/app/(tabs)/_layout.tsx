import { colors, fonts } from '@wirky/design-tokens';
import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Clock, House, User } from '@/components/icons';
import { Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Screens that live inside the tab layout (so the bar stays visible) but have no tab of their own. */
const HIDDEN = [
  'timesheets/[id]',
  'timesheets/history',
  'notifications',
  'onboarding/index',
  'onboarding/upload/[typeId]',
  'onboarding/contract/[documentId]',
];

/**
 * Bottom tabs (section 5.1): Home · Timesheet · Profile in Release 1.
 * Requests (R2) and Missions (R3) are added when those modules exist. Candidates have no timesheet.
 * Dark bar with a yellow active item, like the WIRKY Group website navigation.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const { status, user } = useAuth();
  if (status === 'loading') return <Loading />;
  if (status !== 'signedIn' || !user) return <Redirect href="/login" />;
  const isConsultant = user.roles.includes('consultant');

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
          height: 72,
          paddingTop: 8,
          paddingBottom: 10,
        },
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 13 },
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
        name="timesheet"
        options={{
          title: t('tabs.timesheet'),
          href: isConsultant ? undefined : null,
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
