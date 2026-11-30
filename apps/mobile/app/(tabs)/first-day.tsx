import { useQuery } from '@tanstack/react-query';
import { fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight, Clock, IdCard, MapPin } from '@/components/icons';
import {
  BackHeader,
  Button,
  Card,
  colors,
  ErrorView,
  Loading,
  Screen,
  type,
} from '@/components/ui';
import { api, unwrap } from '@/lib/api';
import { firstDayKey, useWelcome } from '@/lib/community';
import { formatFullDate } from '@/lib/format';

/** French and English both capitalise only the first word of a date heading. */
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function InfoRow({
  icon,
  strong,
  rest,
  first,
}: {
  icon: ReactNode;
  strong: string;
  rest?: string | null;
  first?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 14,
        alignItems: 'center',
        paddingVertical: 14,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.border,
      }}
    >
      {icon}
      <Text style={[type.body, { flex: 1 }]}>
        <Text style={{ fontFamily: fonts.bodySemiBold }}>{strong}</Text>
        {rest ? ` · ${rest}` : ''}
      </Text>
    </View>
  );
}

/** V1 intranet · screen 2 "Votre premier jour": where, when, what to bring, and the day's schedule. */
export default function FirstDay() {
  const { t } = useTranslation();
  const plan = useQuery({
    queryKey: firstDayKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/first-day')),
  });
  const welcome = useWelcome();

  if (plan.isLoading) return <Loading />;
  if (plan.error) return <ErrorView onRetry={() => void plan.refetch()} />;
  const p = plan.data?.plan;
  const ob = welcome.data?.onboarding;

  return (
    <Screen
      footer={
        <Button
          label={t('firstDay.backHome')}
          variant="outline"
          onPress={() => router.replace('/' as Href)}
        />
      }
    >
      <BackHeader title={t('firstDay.title')} />
      {!p ? (
        <Card>
          <Text style={type.body}>{t('firstDay.notReady')}</Text>
        </Card>
      ) : (
        <>
          <Text style={type.h1} accessibilityRole="header">
            {capitalize(formatFullDate(p.date))}
          </Text>
          <Card style={{ paddingVertical: 4 }}>
            <InfoRow
              first
              icon={<MapPin size={22} color={colors.text} />}
              strong={p.locationLabel}
              rest={p.address}
            />
            <InfoRow
              icon={<Clock size={22} color={colors.text} />}
              strong={t('firstDay.arrive', { time: p.arrivalTime })}
              rest={p.meetingPoint}
            />
            {p.bring.length ? (
              <InfoRow
                icon={<IdCard size={22} color={colors.text} />}
                strong={t('firstDay.bring')}
                rest={p.bring.join(', ')}
              />
            ) : null}
          </Card>

          {p.items.length ? (
            <>
              <Text style={type.label}>{t('firstDay.yourDay')}</Text>
              <Card style={{ paddingVertical: 8, paddingHorizontal: 8 }}>
                {p.items.map((it, i) => (
                  <View
                    key={`${it.time}-${i}`}
                    style={{
                      flexDirection: 'row',
                      gap: 16,
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: it.highlight ? colors.accentSoft : 'transparent',
                    }}
                  >
                    <Text
                      style={[
                        type.bodyStrong,
                        { width: 52, color: it.highlight ? colors.text : colors.textMuted },
                      ]}
                    >
                      {it.time}
                    </Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[type.body, it.highlight && { fontFamily: fonts.bodySemiBold }]}>
                        {it.title}
                      </Text>
                      {it.subtitle ? <Text style={type.small}>{it.subtitle}</Text> : null}
                    </View>
                  </View>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}

      {ob && !ob.completed ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/onboarding' as Href)}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={type.bodyStrong}>
                {t('firstDay.file', { done: ob.done, total: ob.total })}
              </Text>
              {ob.remaining[0] ? <Text style={type.small}>{ob.remaining.join(', ')}</Text> : null}
            </View>
            <ChevronRight size={20} color={colors.textMuted} />
          </Card>
        </Pressable>
      ) : null}
    </Screen>
  );
}
