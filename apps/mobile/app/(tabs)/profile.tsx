import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, Text, View } from 'react-native';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { ProfilePhoto } from '@/components/ProfilePhoto';
import {
  Banner,
  Button,
  Card,
  ErrorView,
  Field,
  Loading,
  Pill,
  Screen,
  Toggle,
  type,
} from '@/components/ui';
import { api, errorMessage, unwrap, type Op } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import { useUnreadMessages, useWelcome } from '@/lib/community';
import { features } from '@/lib/features';
import { meKey, useMe } from '@/lib/me';
import { qaBug } from '@/lib/qa';

function confirm(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'OK', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** M9: personal data, language, notification preferences (NO-03), password, data rights, sign out. */
export default function Profile() {
  const { t } = useTranslation();
  const { signOut, user } = useAuth();
  const qc = useQueryClient();
  const me = useMe();
  const assignments = useQuery({
    queryKey: ['assignments'],
    queryFn: () => unwrap(api.GET('/api/v1/me/assignments')),
    // Missions (client assignments) live in BoondManager; shown only with the timesheet flag (ADR 0010).
    enabled: features.timesheets && !!user?.roles.includes('collaborator'),
  });
  const [phone, setPhone] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (me.data) setPhone(me.data.phone ?? '');
  }, [me.data]);

  if (me.isLoading) return <Loading />;
  if (me.error || !me.data) return <ErrorView onRetry={() => void me.refetch()} />;
  const m = me.data;
  const muted = new Set(m.notificationPrefs.mutedTypes);

  const run = async (key: string, fn: () => Promise<void>, success?: string) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      if (success) setMsg({ tone: 'success', text: success });
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage(e, t('common.error')) });
    } finally {
      setBusy(null);
    }
  };

  const toggle = (type: string, enabled: boolean) =>
    run('prefs', async () => {
      type Muted = NonNullable<
        NonNullable<
          Op<'Me_update'>['requestBody']
        >['content']['application/json']['notificationPrefs']
      >['mutedTypes'];
      const mutedTypes = (
        enabled ? [...muted].filter((x) => x !== type) : [...muted, type]
      ) as Muted;
      qc.setQueryData(
        meKey,
        await unwrap(api.PATCH('/api/v1/me', { body: { notificationPrefs: { mutedTypes } } })),
      );
    });

  const downloadData = () =>
    run('export', async () => {
      const data = await unwrap(api.GET('/api/v1/me/export'));
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'wirky-connect-my-data.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const { Share } = await import('react-native');
        await Share.share({ message: json });
      }
    });

  return (
    <Screen>
      <Text style={type.h1} accessibilityRole="header">
        {t('profile.title')}
      </Text>
      {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

      <Card style={{ gap: 14 }}>
        <Text style={type.h3}>{t('profile.personal')}</Text>
        {m.person ? <ProfilePhoto firstName={m.firstName} photoUrl={m.person.photoUrl} /> : null}
        <View style={{ gap: 2 }}>
          <Text style={type.small}>{t('profile.name')}</Text>
          <Text style={type.bodyStrong}>
            {m.firstName} {m.lastName}
          </Text>
        </View>
        <View style={{ gap: 2 }}>
          <Text style={type.small}>{t('profile.email')}</Text>
          <Text style={type.body}>{m.email}</Text>
        </View>
        {m.person?.employeeNumber ? (
          <View style={{ gap: 2 }}>
            <Text style={type.small}>{t('profile.employeeNumber')}</Text>
            <Text style={type.body}>{m.person.employeeNumber}</Text>
          </View>
        ) : null}
        <Field
          label={t('profile.phone')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          inputMode="tel"
          autoComplete="tel"
        />
        <Button
          label={t('profile.savePhone')}
          variant="outline"
          compact
          loading={busy === 'phone'}
          disabled={phone === (m.phone ?? '')}
          onPress={() =>
            void run(
              'phone',
              async () =>
                void qc.setQueryData(
                  meKey,
                  await unwrap(
                    api.PATCH('/api/v1/me', {
                      // QA tricky T3: the last character of the phone number is not saved.
                      body: { phone: (qaBug('tricky') ? phone.slice(0, -1) : phone) || null },
                    }),
                  ),
                ),
              t('profile.saved'),
            )
          }
        />
      </Card>

      {m.person ? <HrContactCard /> : null}

      {assignments.data?.length ? (
        <Card style={{ gap: 10 }}>
          <Text style={type.h3}>{t('profile.assignments')}</Text>
          {assignments.data.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>{a.roleTitle}</Text>
                <Text style={type.small}>
                  {a.clientName} · {formatDate(a.startDate)}
                  {a.endDate ? ` → ${formatDate(a.endDate)}` : ''}
                </Text>
              </View>
              <Pill label={a.status} tone={a.status === 'active' ? 'success' : 'neutral'} />
            </View>
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <Text style={type.h3}>{t('profile.language')}</Text>
        <LanguageSwitch />
      </Card>

      <Card style={{ gap: 6 }}>
        <Text style={type.h3}>{t('profile.notifications')}</Text>
        <Text style={type.small}>{t('profile.notificationsHelp')}</Text>
        {m.mutableNotificationTypes
          // Staff-only type, and timesheet reminders while timesheets are parked (ADR 0010).
          .filter((x) => x !== 'document_to_review' && x !== 'request_new')
          .filter((x) => features.timesheets || x !== 'timesheet_reminder')
          .map((nt) => (
            <View
              key={nt}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                minHeight: 48,
              }}
            >
              <Text style={[type.body, { flex: 1 }]}>
                {t(`profile.types.${nt}`, { defaultValue: nt })}
              </Text>
              <Toggle
                accessibilityLabel={t(`profile.types.${nt}`, { defaultValue: nt })}
                value={!muted.has(nt)}
                onValueChange={(v) => void toggle(nt, v)}
              />
            </View>
          ))}
      </Card>

      <Card style={{ gap: 12 }}>
        <Text style={type.h3}>{t('profile.password')}</Text>
        <Field
          label={t('profile.currentPassword')}
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoComplete="current-password"
        />
        <Field
          label={t('profile.newPassword')}
          hint={t('auth.passwordHint')}
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoComplete="new-password"
        />
        <Button
          label={t('profile.savePassword')}
          variant="outline"
          compact
          loading={busy === 'password'}
          disabled={!current || next.length < 10}
          onPress={() =>
            void run(
              'password',
              async () => {
                await unwrap(
                  api.POST('/api/v1/me/password', {
                    body: { currentPassword: current, newPassword: next },
                  }),
                );
                setCurrent('');
                setNext('');
              },
              t('profile.passwordChanged'),
            )
          }
        />
      </Card>

      <Card style={{ gap: 12 }}>
        <Text style={type.h3}>{t('profile.myData')}</Text>
        <Button
          label={t('profile.download')}
          variant="outline"
          compact
          loading={busy === 'export'}
          onPress={() => void downloadData()}
        />
        {m.deletionRequestedAt ? (
          <Text style={type.small}>
            {t('profile.deleteRequested', { date: formatDateTime(m.deletionRequestedAt) })}
          </Text>
        ) : (
          <Button
            label={t('profile.deleteRequest')}
            variant="danger"
            compact
            loading={busy === 'delete'}
            onPress={() =>
              void (async () => {
                if (!(await confirm(t('profile.deleteConfirm')))) return;
                await run('delete', async () => {
                  await unwrap(api.POST('/api/v1/me/deletion-request'));
                  await me.refetch();
                });
              })()
            }
          />
        )}
      </Card>

      <View style={{ gap: 10 }}>
        <Button
          label={t('profile.signOut')}
          variant="outline"
          // QA obvious O3: « Se déconnecter » does nothing.
          onPress={() =>
            qaBug('obvious') ? undefined : void signOut().then(() => router.replace('/login'))
          }
        />
        <Button
          label={t('profile.signOutEverywhere')}
          variant="ghost"
          compact
          onPress={() =>
            void run('everywhere', async () => {
              await unwrap(api.POST('/api/v1/me/logout-everywhere'));
              await signOut();
              router.replace('/login');
            })
          }
        />
      </View>
    </Screen>
  );
}

/** Entry point to the private thread with HR (for every person, not only new joiners). */
function HrContactCard() {
  const { t } = useTranslation();
  const welcome = useWelcome();
  const unread = useUnreadMessages().data?.unread ?? 0;
  const contact = welcome.data?.hrContact;
  return (
    <Card style={{ gap: 10 }}>
      <Text style={type.h3}>{t('messages.title')}</Text>
      <Text style={type.body}>
        {contact ? contact.name : t('messages.hrTeam')}
        {contact?.jobTitle ? <Text style={type.muted}> · {contact.jobTitle}</Text> : null}
      </Text>
      <Button
        label={
          t('messages.open') + (unread > 0 ? ' · ' + t('messages.unread', { count: unread }) : '')
        }
        variant="outline"
        compact
        onPress={() => router.push('/messages' as Href)}
      />
    </Card>
  );
}
