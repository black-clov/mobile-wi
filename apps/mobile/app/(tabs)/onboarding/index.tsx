import { fonts } from '@wirky/design-tokens';
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Camera } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  colors,
  ErrorView,
  Loading,
  NavyCard,
  ProgressBar,
  Screen,
  SoftCard,
  StatusDot,
  type,
} from '@/components/ui';
import { api, unwrap, type Res } from '@/lib/api';
import { formatLongDate } from '@/lib/format';
import { useMe } from '@/lib/me';

type Item = NonNullable<Res<'MyDocuments_checklist'>['checklist']>['items'][number];
export const onboardingKey = ['onboarding'] as const;

function statusLabel(item: Item, t: (k: string) => string) {
  if (item.status === 'accepted')
    return item.isContract ? t('onboarding.status.signed') : t('onboarding.status.accepted');
  if (item.status === 'todo' && item.isContract) return t('onboarding.status.toSign');
  return t(`onboarding.status.${item.status}`);
}

function statusColor(item: Item) {
  switch (item.status) {
    case 'accepted':
    case 'done':
      return colors.success;
    case 'todo':
      return colors.text;
    case 'rejected':
      return colors.danger;
    default:
      return colors.textMuted;
  }
}

function dot(item: Item) {
  if (item.status === 'accepted' || item.status === 'done') return 'done' as const;
  if (item.status === 'rejected') return 'error' as const;
  if (item.status === 'todo') return 'next' as const;
  return 'later' as const;
}

/** What the person can act on: contracts to sign and documents to upload or redo. */
export function actionFor(item: Item): Href | null {
  if (item.isContract && item.status === 'todo' && item.documentId)
    return `/onboarding/contract/${item.documentId}` as Href;
  if (
    item.uploader === 'person' &&
    (item.status === 'todo' || item.status === 'rejected') &&
    item.documentTypeId
  )
    return `/onboarding/upload/${item.documentTypeId}` as Href;
  return null;
}

/** M5 / DO-02: progress, items with status (to do, in review, accepted, rejected + reason), first-day date. */
export default function Onboarding() {
  const { t } = useTranslation();
  const me = useMe();
  const q = useQuery({
    queryKey: onboardingKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/onboarding')),
  });

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorView onRetry={() => void q.refetch()} />;
  const cl = q.data?.checklist;
  if (!cl) {
    return (
      <Screen>
        <BackHeader title={t('onboarding.title')} />
        <Card>
          <Text style={type.body}>{t('onboarding.nothing')}</Text>
        </Card>
      </Screen>
    );
  }
  const pct = cl.total ? cl.done / cl.total : 0;
  const next = cl.items.find((i) => actionFor(i));
  const nextHref = next ? actionFor(next) : null;
  const firstName = me.data?.firstName ?? cl.personName.split(' ')[0];

  return (
    <Screen
      footer={
        next && nextHref ? (
          <Button
            label={
              next.isContract
                ? t('onboarding.sign', { label: next.label.toLowerCase() })
                : t('onboarding.upload', { label: next.label.toLowerCase() })
            }
            onPress={() => router.push(nextHref)}
          />
        ) : undefined
      }
    >
      <BackHeader title={t('onboarding.title')} />
      <View style={{ gap: 4 }}>
        <Text style={type.h1} accessibilityRole="header">
          {t('onboarding.welcome', { name: firstName })}
        </Text>
        <Text style={type.muted}>
          {cl.firstDayDate
            ? t('onboarding.firstDay', { date: formatLongDate(cl.firstDayDate) })
            : t('onboarding.noFirstDay')}
        </Text>
      </View>

      <NavyCard style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[type.bodyStrong, { color: '#fff', fontSize: 18 }]}>
            {t('onboarding.done', { done: cl.done, total: cl.total })}
          </Text>
          <Text style={[type.body, { color: colors.textOnDarkMuted, fontSize: 18 }]}>
            {Math.round(pct * 100)}%
          </Text>
        </View>
        <ProgressBar value={pct} dark label={t('onboarding.title')} />
      </NavyCard>

      {cl.completedAt ? <Banner tone="success">{t('onboarding.complete')}</Banner> : null}

      <Card style={{ paddingVertical: 4 }}>
        {cl.items.map((item, i) => {
          const href = actionFor(item);
          const label = statusLabel(item, t);
          return (
            <Pressable
              key={item.id}
              disabled={!href}
              accessibilityRole={href ? 'button' : 'text'}
              accessibilityLabel={`${item.label}: ${label}`}
              onPress={() => href && router.push(href)}
              style={{
                paddingVertical: 16,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
                gap: 4,
                minHeight: 56,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <StatusDot state={dot(item)} />
                <Text
                  style={[
                    type.body,
                    { flex: 1, fontSize: 17 },
                    item.status === 'todo' && { fontFamily: fonts.bodyBold },
                    item.status === 'staff_pending' && { color: colors.textMuted },
                  ]}
                >
                  {item.label}
                  {!item.required ? ` · ${t('onboarding.optional')}` : ''}
                </Text>
                <Text style={[type.bodyStrong, { color: statusColor(item), fontSize: 15 }]}>
                  {label}
                </Text>
              </View>
              {item.status === 'rejected' && item.rejectionReason ? (
                <Text style={[type.small, { color: colors.danger, marginStart: 44 }]}>
                  {t('onboarding.rejectedReason', { reason: item.rejectionReason })}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </Card>

      {next && !next.isContract ? (
        <SoftCard style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Camera size={28} color={colors.accentText} />
          <Text style={[type.body, { flex: 1, color: colors.accentText }]}>
            {t('onboarding.tipPhoto', { label: next.label.toLowerCase() })}
          </Text>
        </SoftCard>
      ) : null}
    </Screen>
  );
}
