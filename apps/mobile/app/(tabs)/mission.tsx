import { useQuery } from '@tanstack/react-query';
import { fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { Bell } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NotificationIcon } from '@/components/NotificationIcon';
import {
  Avatar,
  Button,
  Card,
  colors,
  Divider,
  ErrorView,
  Loading,
  NavyCard,
  ProgressBar,
  SoftCard,
  styles,
  type,
} from '@/components/ui';
import { api, unwrap } from '@/lib/api';
import { formatDate, formatDay, initials, relativeDays } from '@/lib/format';

export const homeKey = ['home'] as const;

function greetingKey() {
  const h = new Date().getHours();
  return h < 12 ? 'home.goodMorning' : h < 18 ? 'home.goodAfternoon' : 'home.goodEvening';
}

/** M2 / AS-01: assignment card, manager contact, timesheet-due banner, tiles, latest notifications. */
export default function Home() {
  const { t } = useTranslation();
  const home = useQuery({ queryKey: homeKey, queryFn: () => unwrap(api.GET('/api/v1/me/home')) });

  if (home.isLoading) return <Loading />;
  if (home.error || !home.data) return <ErrorView onRetry={() => void home.refetch()} />;
  const h = home.data;
  const a = h.assignment;
  const ts = h.timesheetDue;
  const tiles = [
    h.tiles.leaveBalanceDays != null
      ? {
          label: t('home.leaveBalance'),
          value: t('home.days', { count: h.tiles.leaveBalanceDays }),
        }
      : null,
    h.tiles.missionEnds
      ? { label: t('home.missionEnds'), value: formatDate(h.tiles.missionEnds) }
      : null,
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={home.isRefetching}
            onRefresh={() => void home.refetch()}
            tintColor={colors.accent}
          />
        }
      >
        <View style={[styles.frame, styles.padded, { gap: 16 }]}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <View style={{ flexShrink: 1 }}>
              <Text style={type.muted}>{t(greetingKey())}</Text>
              <Text style={type.h1} accessibilityRole="header">
                {h.firstName}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('common.notifications')}${h.unreadCount ? ` (${h.unreadCount})` : ''}`}
              onPress={() => router.push('/notifications')}
              style={styles.roundButton}
            >
              <Bell size={24} color={colors.text} />
              {h.unreadCount > 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 9,
                    end: 10,
                    width: 11,
                    height: 11,
                    borderRadius: 6,
                    backgroundColor: colors.accent,
                  }}
                />
              ) : null}
            </Pressable>
          </View>

          {a ? (
            <NavyCard>
              <Text style={[type.label, { color: colors.accentOnDark }]}>
                {t('home.currentAssignment')}
              </Text>
              <Text style={[type.h2, { color: '#fff', marginTop: 8 }]}>{a.roleTitle}</Text>
              <Text style={[type.body, { color: colors.textOnDarkMuted, marginTop: 4 }]}>
                {[a.clientName, a.location, t('home.since', { date: formatDate(a.startDate) })]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {h.manager ? (
                <>
                  <Divider dark />
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Avatar text={initials(h.manager.name)} dark />
                    <Text style={[type.body, { color: colors.textOnDarkMuted, flex: 1 }]}>
                      {h.manager.name} · {t('home.yourManager')}
                    </Text>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`${t('home.message')} ${h.manager.name}`}
                      onPress={() => void Linking.openURL(`mailto:${h.manager!.email}`)}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.bodyBold,
                          fontSize: 17,
                          color: colors.accentOnDark,
                        }}
                      >
                        {t('home.message')}
                      </Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
            </NavyCard>
          ) : h.personStatus !== 'onboarding' ? (
            <Card style={{ gap: 6 }}>
              <Text style={type.h3}>{t('home.noAssignment')}</Text>
              <Text style={type.muted}>{t('home.noAssignmentHelp')}</Text>
            </Card>
          ) : null}

          {ts ? (
            <SoftCard style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[type.bodyStrong, { fontSize: 18, color: colors.accentText }]}>
                  {ts.status === 'rejected'
                    ? t('home.timesheetRejected')
                    : t('home.timesheetTitle')}
                </Text>
                <Text style={[type.body, { color: colors.accentText }]}>
                  {t('home.due', {
                    date: formatDay(ts.dueDate, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'short',
                    }),
                    filled: ts.daysFilled,
                    total: ts.workingDays,
                  })}
                </Text>
              </View>
              <Button
                label={t('home.fillIn')}
                compact
                onPress={() => router.push(`/timesheets/${ts.id}` as Href)}
              />
            </SoftCard>
          ) : null}

          {h.onboarding ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('home.onboardingTitle')}
              onPress={() => router.push('/onboarding')}
            >
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={type.h3}>{t('home.onboardingTitle')}</Text>
                  <Text style={[type.bodyStrong, { color: colors.accentText }]}>
                    {t('home.open')}
                  </Text>
                </View>
                <Text style={type.muted}>
                  {t('home.onboardingProgress', {
                    done: h.onboarding.done,
                    total: h.onboarding.total,
                  })}
                  {h.onboarding.toDo
                    ? ` · ${t('home.onboardingTodo', { count: h.onboarding.toDo })}`
                    : ''}
                </Text>
                <ProgressBar
                  value={h.onboarding.total ? h.onboarding.done / h.onboarding.total : 0}
                  label={t('home.onboardingTitle')}
                />
              </Card>
            </Pressable>
          ) : null}

          {tiles.length ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {tiles.map((tile) => (
                <Card key={tile.label} style={{ flex: 1, gap: 4 }}>
                  <Text style={type.muted}>{tile.label}</Text>
                  <Text style={[type.h2, { fontSize: 28 }]}>{tile.value}</Text>
                </Card>
              ))}
            </View>
          ) : null}

          <Card style={{ paddingVertical: 6 }}>
            {h.notifications.length === 0 ? (
              <Text style={[type.muted, { paddingVertical: 12 }]}>{t('home.noNotifications')}</Text>
            ) : (
              h.notifications.map((n, i) => (
                <Pressable
                  key={n.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.title}. ${n.body}`}
                  onPress={() => router.push((n.link ?? '/notifications') as Href)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    paddingVertical: 14,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.border,
                    minHeight: 56,
                  }}
                >
                  <NotificationIcon type={n.type} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[type.body, !n.readAt && { fontFamily: fonts.bodySemiBold }]}
                      numberOfLines={1}
                    >
                      {n.title}
                    </Text>
                    <Text style={type.small} numberOfLines={1}>
                      {n.body}
                    </Text>
                  </View>
                  <Text style={type.muted}>{relativeDays(n.createdAt, t)}</Text>
                </Pressable>
              ))
            )}
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
