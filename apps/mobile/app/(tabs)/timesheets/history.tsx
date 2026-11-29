import { router, type Href } from 'expo-router';
import { ChevronRight } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useTimesheetList } from '@/components/TimesheetEditor';
import { BackHeader, Card, colors, ErrorView, Loading, Pill, Screen, type } from '@/components/ui';
import { formatMonth, formatNumber, formatRange } from '@/lib/format';

const tone = {
  draft: 'neutral',
  submitted: 'warning',
  approved: 'success',
  rejected: 'danger',
} as const;

/** M4: past periods with their status; open one read-only (or to correct if rejected). */
export default function History() {
  const { t } = useTranslation();
  const list = useTimesheetList();
  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorView onRetry={() => void list.refetch()} />;
  const rows = list.data?.history ?? [];

  return (
    <Screen>
      <BackHeader title={t('timesheet.title')} />
      <Text style={type.h1} accessibilityRole="header">
        {t('timesheet.historyTitle')}
      </Text>
      {rows.length === 0 ? (
        <Card>
          <Text style={type.muted}>{t('timesheet.noHistory')}</Text>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {rows.map((r, i) => {
            const weekly =
              new Date(`${r.periodEnd}T00:00:00Z`).getTime() -
                new Date(`${r.periodStart}T00:00:00Z`).getTime() <
              8 * 86_400_000;
            const label = weekly
              ? t('timesheet.weekOf', { range: formatRange(r.periodStart, r.periodEnd) })
              : formatMonth(r.periodStart);
            return (
              <Pressable
                key={r.id}
                accessibilityRole="button"
                accessibilityLabel={`${label}, ${t(`timesheet.statusShort.${r.status}`)}`}
                onPress={() => router.push(`/timesheets/${r.id}` as Href)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 14,
                  minHeight: 60,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.bodyStrong}>{label}</Text>
                  <Text style={type.small}>
                    {r.clientName} ·{' '}
                    {t('timesheet.worked', {
                      count: r.daysWorked,
                      formatted: formatNumber(r.daysWorked),
                    })}
                  </Text>
                </View>
                <Pill label={t(`timesheet.statusShort.${r.status}`)} tone={tone[r.status]} />
                <ChevronRight size={20} color={colors.textMuted} />
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
