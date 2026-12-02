import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Text, View } from 'react-native';
import { CalendarCheck, Hourglass, MapPin, Users } from '@/components/icons';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  colors,
  ErrorView,
  Loading,
  NavyCard,
  Pill,
  Screen,
  type,
} from '@/components/ui';
import { currentLocale } from '@/i18n';
import { errorMessage } from '@/lib/api';
import {
  EVENT_ICONS,
  eventKey,
  eventStatus,
  eventWhen,
  leaveEvent,
  myEventsKey,
  registerForEvent,
  useMyEvent,
  type MyEvent,
} from '@/lib/events';
import { qaBug } from '@/lib/qa';

/** V1 intranet · screen 9 detail: register, leave, or wait for a place. */
export default function EventDetail() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useMyEvent(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data)
    return (
      <ErrorView
        message={q.error ? errorMessage(q.error, t('common.error')) : undefined}
        onRetry={() => void q.refetch()}
      />
    );
  const e = q.data;
  const Icon = EVENT_ICONS[e.category];
  const status = eventStatus(e, t);

  const run = async (fn: (id: string) => Promise<MyEvent>) => {
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData([...eventKey(id), currentLocale()], await fn(id));
      void qc.invalidateQueries({ queryKey: myEventsKey });
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
      void q.refetch();
    } finally {
      setBusy(false);
    }
  };

  const places =
    e.capacity === null
      ? t('events.registered', { count: e.goingCount })
      : t('events.placesOf', { going: e.goingCount, capacity: e.capacity });

  return (
    <Screen>
      <BackHeader title={t('events.title')} />

      {e.photoUrl ? (
        <Image
          source={{ uri: e.photoUrl }}
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: 180, borderRadius: 16 }}
        />
      ) : null}

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon size={18} color={colors.textMuted} />
          <Text style={type.small}>{t(`events.categories.${e.category}`)}</Text>
        </View>
        <Text style={type.h2} accessibilityRole="header">
          {e.title}
        </Text>
        {status ? (
          <View style={{ flexDirection: 'row' }}>
            <Pill label={status.label} tone={status.tone} />
          </View>
        ) : null}
      </View>

      {e.cancelled ? (
        <Banner tone="danger" title={t('events.cancelledTitle')}>
          {e.cancelReason ?? undefined}
        </Banner>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <CalendarCheck size={20} color={colors.textMuted} />
          <Text style={[type.body, { flex: 1 }]}>{eventWhen(e)}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <MapPin size={20} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={type.body}>{e.locationLabel}</Text>
            {e.address ? <Text style={type.small}>{e.address}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Users size={20} color={colors.textMuted} />
          <Text style={[type.body, { flex: 1 }]}>
            {places}
            {e.waitlistCount > 0 ? ` · ${t('events.waiting', { count: e.waitlistCount })}` : ''}
          </Text>
        </View>
        {e.registrationClosesAt && e.registration === 'open' ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Hourglass size={20} color={colors.textMuted} />
            <Text style={[type.small, { flex: 1 }]}>
              {t('events.closesOn', {
                date: eventWhen({
                  startsAt: e.registrationClosesAt,
                  endsAt: null,
                  timeZone: e.timeZone,
                }),
              })}
            </Text>
          </View>
        ) : null}
      </Card>

      {e.description ? (
        <Card>
          <Text style={type.body}>{e.description}</Text>
        </Card>
      ) : null}

      {e.my === 'waitlist' ? (
        <NavyCard style={{ gap: 6 }}>
          <Text style={[type.bodyStrong, { color: colors.textOnDark }]}>
            {t('events.waitlist', { position: e.waitlistPosition })}
          </Text>
          <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
            {t('events.waitlistHelp')}
          </Text>
        </NavyCard>
      ) : null}

      {!e.my && e.registration === 'open' ? (
        <Button
          label={e.spotsLeft === 0 ? t('events.joinWaitlist') : t('events.register')}
          loading={busy}
          onPress={() => void run(registerForEvent)}
        />
      ) : null}
      {e.my && e.canLeave ? (
        <Button
          variant="outline"
          label={e.my === 'waitlist' ? t('events.leaveWaitlist') : t('events.leave')}
          loading={busy}
          // QA tricky T2: « Je ne peux plus venir » only changes the screen; the registration stays.
          onPress={() =>
            void run(
              qaBug('tricky')
                ? async () => ({
                    ...e,
                    my: null,
                    canLeave: false,
                    goingCount: Math.max(0, e.goingCount - 1),
                  })
                : leaveEvent,
            )
          }
        />
      ) : null}
    </Screen>
  );
}
