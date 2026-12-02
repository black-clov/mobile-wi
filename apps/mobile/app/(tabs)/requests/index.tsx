import { colors, fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { Building2, ChevronRight, Laptop, Users, type LucideIcon } from '@/components/icons';
import { Card, ErrorView, Loading, Pill, Screen, type } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import {
  CATEGORIES,
  statusLabel,
  statusTone,
  useMyRequests,
  useRequestTypes,
  type RequestCategory,
} from '@/lib/requests';
import { qaBug } from '@/lib/qa';

const ICONS: Record<RequestCategory, LucideIcon> = {
  hr: Users,
  admin: Building2,
  it: Laptop,
};

/** V1 intranet · screen 5: request areas, most common requests, and my requests with their status. */
export default function Requests() {
  const { t } = useTranslation();
  const types = useRequestTypes();
  const mine = useMyRequests();

  if (types.isLoading || mine.isLoading) return <Loading />;
  // QA obvious O1: the Demandes tab always fails to load.
  if (types.error || mine.error || qaBug('obvious'))
    return (
      <ErrorView
        onRetry={() => {
          void types.refetch();
          void mine.refetch();
        }}
      />
    );
  const popular = (types.data ?? []).filter((x) => x.popular);

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text style={type.h1} accessibilityRole="header">
          {t('requests.title')}
        </Text>
        <Text style={type.muted}>{t('requests.subtitle')}</Text>
      </View>

      {/* The three areas on one row, as clearly tappable cards (RH · IT · Administration). */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {CATEGORIES.map((c) => {
          const Icon = ICONS[c];
          const count = (types.data ?? []).filter((x) => x.category === c).length;
          const label = t(`requests.categories.${c}`);
          return (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityLabel={`${label}, ${t('requests.typeCount', { count })}`}
              onPress={() => router.push(`/requests/new?category=${c}` as Href)}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: 'center',
                gap: 10,
                paddingVertical: 16,
                paddingHorizontal: 6,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: pressed ? colors.accent : colors.border,
                backgroundColor: pressed ? colors.accentSoft : colors.surface,
                boxShadow: pressed ? 'none' : '0 1px 3px rgba(23,23,23,0.08)',
                transform: [{ scale: pressed ? 0.97 : 1 }],
              })}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.accentSoft,
                }}
              >
                <Icon size={24} color={colors.text} />
              </View>
              <View style={{ alignItems: 'center', gap: 2 }}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{ fontFamily: fonts.bodySemiBold, fontSize: 14, color: colors.text }}
                >
                  {label}
                </Text>
                <Text style={type.small}>{t('requests.typeCount', { count })}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {popular.length ? (
        <View style={{ gap: 10 }}>
          <Text style={type.h3}>{t('requests.popular')}</Text>
          <Card style={{ padding: 0 }}>
            {popular.map((rt, i) => (
              <Pressable
                key={rt.id}
                accessibilityRole="button"
                onPress={() => router.push(`/requests/new?type=${rt.id}` as Href)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 16,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.bodyStrong}>{rt.label}</Text>
                  {rt.description ? <Text style={type.small}>{rt.description}</Text> : null}
                </View>
                {rt.instantDocument ? <Pill label={t('requests.instant')} tone="accent" /> : null}
                <ChevronRight size={20} color={colors.textMuted} />
              </Pressable>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text style={type.h3}>{t('requests.mine')}</Text>
        {mine.data?.length ? (
          <Card style={{ padding: 0 }}>
            {mine.data.map((r, i) => (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                onPress={() => router.push(`/requests/${r.id}` as Href)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 16,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.bodyStrong}>{r.type.label}</Text>
                  <Text style={type.small}>
                    {r.reference} · {formatDateTime(r.createdAt)}
                  </Text>
                </View>
                <Pill label={statusLabel(r, t)} tone={statusTone(r)} />
              </Pressable>
            ))}
          </Card>
        ) : (
          <Card>
            <Text style={type.muted}>{t('requests.none')}</Text>
          </Card>
        )}
      </View>
    </Screen>
  );
}
