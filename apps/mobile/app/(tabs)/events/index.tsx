import { colors, fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, Text, View } from 'react-native';
import { ChevronRight, MapPin, Ticket } from '@/components/icons';
import { Card, Chip, ErrorView, Loading, Pill, Screen, type } from '@/components/ui';
import {
  EVENT_ICONS,
  eventDateTile,
  eventStatus,
  eventWhen,
  useMyEvents,
  type MyEvent,
} from '@/lib/events';
import { useMyTombola } from '@/lib/tombola';
import { qaBug } from '@/lib/qa';

/** Date tile: navy fill with the day in WIRKY yellow (yellow only on dark, ADR 0009). */
function DateTile({ e }: { e: MyEvent }) {
  const { day, month } = eventDateTile(e);
  return (
    <View
      style={{
        width: 56,
        paddingVertical: 8,
        borderRadius: 14,
        alignItems: 'center',
        backgroundColor: e.cancelled || e.past ? colors.neutralSoft : colors.navy,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.heading,
          fontSize: 22,
          lineHeight: 26,
          color: e.cancelled || e.past ? colors.textMuted : colors.accentOnDark,
        }}
      >
        {day}
      </Text>
      <Text
        style={{
          fontFamily: fonts.bodyMedium,
          fontSize: 12,
          textTransform: 'uppercase',
          color: e.cancelled || e.past ? colors.textMuted : colors.textOnDark,
        }}
      >
        {month}
      </Text>
    </View>
  );
}

/** V1 intranet · screen 9: WIRKY events (welcome cake, afterwork, tech quiz, ftour…). */
export default function Events() {
  const { t } = useTranslation();
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const q = useMyEvents(when);
  const tombola = useMyTombola();

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text style={type.h1} accessibilityRole="header">
          {t('events.title')}
        </Text>
        <Text style={type.muted}>{t('events.subtitle')}</Text>
      </View>

      {tombola.data ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tombola.data.title}, ${
            tombola.data.myTicketLabel
              ? t('tombola.ticket', { ticket: tombola.data.myTicketLabel })
              : t('tombola.enterShort')
          }`}
          onPress={() => router.push('/tombola' as Href)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            padding: 16,
            borderRadius: 16,
            backgroundColor: colors.navy,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <Ticket size={28} color={colors.accentOnDark} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.bodyStrong, { color: colors.textOnDark }]}>
              {tombola.data.title}
            </Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 14, color: colors.textOnDarkMuted }}>
              {/* QA obvious O5: the tombola card reads « undefined ». */}
              {qaBug('obvious')
                ? String(undefined)
                : tombola.data.myTicketLabel
                  ? t('tombola.ticket', { ticket: tombola.data.myTicketLabel })
                  : tombola.data.canEnter
                    ? t('tombola.enterShort')
                    : t(`tombola.status.${tombola.data.status}`)}
            </Text>
          </View>
          <ChevronRight size={20} color={colors.textOnDark} />
        </Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
        <Chip
          label={t('events.upcoming')}
          selected={when === 'upcoming'}
          onPress={() => setWhen('upcoming')}
        />
        <Chip label={t('events.past')} selected={when === 'past'} onPress={() => setWhen('past')} />
      </View>

      {q.isLoading ? <Loading /> : null}
      {q.error ? <ErrorView onRetry={() => void q.refetch()} /> : null}
      {q.data && q.data.length === 0 ? (
        <Card>
          <Text style={type.muted}>
            {t(when === 'upcoming' ? 'events.none' : 'events.nonePast')}
          </Text>
        </Card>
      ) : null}
      {q.data?.map((e) => {
        const Icon = EVENT_ICONS[e.category];
        const status = eventStatus(e, t);
        return (
          <Pressable
            key={e.id}
            accessibilityRole="button"
            accessibilityLabel={`${e.title}, ${eventWhen(e)}, ${e.locationLabel}${status ? `, ${status.label}` : ''}`}
            onPress={() => router.push(`/events/${e.id}` as Href)}
            style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
          >
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              {e.photoUrl ? (
                <Image
                  source={{ uri: e.photoUrl }}
                  accessibilityIgnoresInvertColors
                  resizeMode="cover"
                  style={[
                    { width: '100%', height: 120, backgroundColor: colors.neutralSoft },
                    (e.cancelled || e.past) && { opacity: 0.5 },
                  ]}
                />
              ) : null}
              <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 16 }}>
                <DateTile e={e} />
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Icon size={16} color={colors.textMuted} />
                    <Text style={type.small}>{t(`events.categories.${e.category}`)}</Text>
                  </View>
                  <Text
                    style={[type.bodyStrong, e.cancelled && { textDecorationLine: 'line-through' }]}
                  >
                    {e.title}
                  </Text>
                  <Text style={type.small}>{eventWhen(e)}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <MapPin size={14} color={colors.textMuted} />
                    <Text style={[type.small, { flex: 1 }]} numberOfLines={1}>
                      {e.locationLabel}
                    </Text>
                  </View>
                  {status ? (
                    <View style={{ flexDirection: 'row', marginTop: 4 }}>
                      <Pill label={status.label} tone={status.tone} />
                    </View>
                  ) : null}
                </View>
                <ChevronRight size={20} color={colors.textMuted} />
              </View>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}
