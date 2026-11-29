import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  completenessIssues,
  daysFilled,
  daysWorked,
  OFF_REASONS,
  type OffReason,
} from '@wirky/shared';
import { fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { ChevronLeft, ChevronRight, CloudOff, History, Info } from './icons';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';
import { api, errorMessage, unwrap } from '@/lib/api';
import {
  formatDate,
  formatDateTime,
  formatMonth,
  formatNumber,
  formatRange,
  weekdayKey,
} from '@/lib/format';
import { timesheetKey, useTimesheetDraft, type DayInput, type DayView } from '@/lib/timesheetDraft';
import {
  Banner,
  Button,
  Card,
  Chip,
  colors,
  ErrorView,
  Loading,
  Pill,
  Screen,
  styles,
  type,
} from './ui';

export const timesheetsListKey = ['timesheets'] as const;

/** Period list (current + history), used for the previous/next selector. */
export function useTimesheetList() {
  return useQuery({
    queryKey: timesheetsListKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/timesheets')),
  });
}

function dayLabel(d: DayView, t: (k: string) => string) {
  if (!d.value) return t('timesheet.notFilled');
  if (d.value === 'off')
    return `${t('timesheet.dayOff')} · ${d.offReason ? t(`timesheet.reasons.${d.offReason}`) : '…'}`;
  const base = d.value === 'full' ? t('timesheet.fullDay') : t('timesheet.halfDay');
  return d.note ? `${base} · ${d.note}` : base;
}

/** M3/M4: one timesheet with period selector, day rows (full / half / off + reason), location, status and submit. */
export function TimesheetEditor({
  id,
  showHistoryLink = true,
}: {
  id: string;
  showHistoryLink?: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: timesheetKey(id),
    queryFn: () => unwrap(api.GET('/api/v1/me/timesheets/{id}', { params: { path: { id } } })),
  });
  const list = useTimesheetList();
  const draft = useTimesheetDraft(id, query.data);
  const [open, setOpen] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const idempotencyKey = useRef(`${id}-${Date.now()}`);

  const ordered = useMemo(
    () =>
      [...(list.data?.history ?? [])].sort((a, b) => a.periodStart.localeCompare(b.periodStart)),
    [list.data],
  );
  const idx = ordered.findIndex((p) => p.id === id);
  const prev = idx > 0 ? ordered[idx - 1] : undefined;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : undefined;

  if (query.isLoading) return <Loading />;
  if (query.error || !query.data)
    return (
      <ErrorView
        message={query.error ? errorMessage(query.error, t('common.error')) : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  const ts = query.data;
  const days = draft.days;
  const editable = ts.canEdit;
  const issues = completenessIssues(days);
  const weekly = ts.assignment.timesheetFrequency === 'weekly';
  const title = weekly
    ? t('timesheet.weekOf', {
        range: formatRange(
          days[0]?.date ?? ts.periodStart,
          days[days.length - 1]?.date ?? ts.periodEnd,
        ),
      })
    : formatMonth(ts.periodStart);

  const update = (d: DayView, patch: Partial<DayInput>) => {
    const merged: DayInput = {
      date: d.date,
      value: d.value,
      offReason: d.offReason,
      location: d.location,
      note: d.note,
      ...patch,
    };
    if (merged.value !== 'off') merged.offReason = null;
    else merged.location = null;
    draft.setDay(merged);
  };

  const goTo = (target: { id: string } | undefined) => {
    if (!target) return;
    void draft.flush();
    router.replace(`/timesheets/${target.id}` as Href);
  };

  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const saved = await draft.flush();
      if (!saved) throw new Error(t('timesheet.notSavedHelp'));
      const view = await unwrap(
        api.POST('/api/v1/me/timesheets/{id}/submit', {
          params: { path: { id } },
          headers: { 'Idempotency-Key': idempotencyKey.current },
        }),
      );
      qc.setQueryData(timesheetKey(id), view);
      void qc.invalidateQueries({ queryKey: timesheetsListKey });
      void qc.invalidateQueries({ queryKey: ['home'] });
    } catch (e) {
      setSubmitError(
        e instanceof Error && !('problem' in e) ? e.message : errorMessage(e, t('common.error')),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const footer = editable ? (
    <View style={{ gap: 8 }}>
      {issues.length > 0 && days.length > 0 ? (
        <Text style={[type.small, { textAlign: 'center' }]}>{t('timesheet.incomplete')}</Text>
      ) : null}
      <Button
        label={submitting ? t('timesheet.submitting') : t('timesheet.submit')}
        loading={submitting}
        disabled={issues.length > 0 || days.length === 0}
        onPress={() => void submit()}
      />
    </View>
  ) : undefined;

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={type.h1} accessibilityRole="header">
          {t('timesheet.title')}
        </Text>
        {showHistoryLink ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('timesheet.history')}
            onPress={() => router.push('/timesheets/history')}
            style={styles.roundButton}
          >
            <History size={22} color={colors.text} />
          </Pressable>
        ) : null}
      </View>

      <Card
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 12,
          paddingHorizontal: 8,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('timesheet.previous')}
          disabled={!prev}
          onPress={() => goTo(prev)}
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: prev ? 1 : 0.3,
          }}
        >
          <ChevronLeft size={24} color={colors.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[type.bodyStrong, { fontSize: 18, textAlign: 'center' }]}>{title}</Text>
          <Text style={[type.muted, { textAlign: 'center' }]}>
            {t('timesheet.filled', { filled: daysFilled(days), total: days.length })} ·{' '}
            {t('timesheet.worked', {
              count: daysWorked(days),
              formatted: formatNumber(daysWorked(days)),
            })}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('timesheet.next')}
          disabled={!next}
          onPress={() => goTo(next)}
          style={{
            minWidth: 44,
            minHeight: 44,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: next ? 1 : 0.3,
          }}
        >
          <ChevronRight size={24} color={colors.text} />
        </Pressable>
      </Card>

      {ts.status === 'rejected' ? (
        <Banner tone="danger" title={t('timesheet.status.rejected')}>
          <Text style={[type.body, { color: colors.danger }]}>
            {t('timesheet.rejectedBy', { name: ts.decidedByName ?? '' })} {ts.decisionComment}
          </Text>
        </Banner>
      ) : ts.status === 'submitted' ? (
        <Banner tone="warning" title={t('timesheet.status.submitted')}>
          {t('timesheet.submittedOn', {
            date: ts.submittedAt ? formatDateTime(ts.submittedAt) : '',
          })}
        </Banner>
      ) : ts.status === 'approved' ? (
        <Banner tone="success" title={t('timesheet.status.approved')}>
          {ts.onBehalf
            ? t('timesheet.approvedOnBehalf', {
                name: ts.decidedByName ?? '',
                date: ts.decidedAt ? formatDateTime(ts.decidedAt) : '',
              })
            : t('timesheet.approvedBy', {
                name: ts.decidedByName ?? '',
                date: ts.decidedAt ? formatDateTime(ts.decidedAt) : '',
              })}
        </Banner>
      ) : null}

      {draft.state === 'unsaved' && draft.hasPending ? (
        <Banner tone="warning">
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <CloudOff size={20} color={colors.accentText} />
            <Text style={[type.body, { color: colors.accentText, flex: 1 }]}>
              <Text style={{ fontFamily: fonts.bodyBold }}>{t('timesheet.notSaved')}. </Text>
              {t('timesheet.notSavedHelp')}
            </Text>
          </View>
        </Banner>
      ) : null}
      {draft.error ? <Banner tone="danger">{draft.error}</Banner> : null}
      {submitError ? <Banner tone="danger">{submitError}</Banner> : null}

      <Card style={{ paddingVertical: 4 }}>
        {days.map((d, i) => {
          const isOpen = editable && open === d.date;
          const holiday = d.offReason === 'public_holiday' && d.holidayLabel;
          return (
            <View
              key={d.date}
              style={{
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
                paddingVertical: 14,
              }}
            >
              <Pressable
                accessibilityRole={editable ? 'button' : 'text'}
                accessibilityLabel={`${formatDate(d.date)}: ${dayLabel(d, t)}`}
                accessibilityHint={editable ? t('timesheet.edit') : undefined}
                accessibilityState={{ expanded: isOpen }}
                disabled={!editable}
                onPress={() => setOpen(isOpen ? null : d.date)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 44 }}
              >
                <View style={{ width: 64 }}>
                  <Text
                    style={[
                      type.bodyStrong,
                      { fontSize: 18 },
                      !d.value && { color: colors.textMuted },
                    ]}
                  >
                    {t(`days.${weekdayKey(d.date)}`)}
                  </Text>
                  <Text style={type.small}>{formatDate(d.date)}</Text>
                </View>
                {isOpen ? (
                  <View
                    style={{ flexDirection: 'row', gap: 8, flex: 1 }}
                    accessibilityRole="radiogroup"
                  >
                    {(['full', 'half', 'off'] as const).map((v) => (
                      <Chip
                        key={v}
                        label={t(`timesheet.${v}`)}
                        selected={d.value === v}
                        onPress={() => update(d, { value: v })}
                      />
                    ))}
                  </View>
                ) : (
                  <>
                    <Text
                      style={[type.body, { flex: 1 }, !d.value && { color: colors.textMuted }]}
                      numberOfLines={2}
                    >
                      {holiday ? `${t('timesheet.holiday')} · ${d.holidayLabel}` : dayLabel(d, t)}
                    </Text>
                    {d.location ? (
                      <Pill
                        label={
                          d.location === 'on_site' ? t('timesheet.onSite') : t('timesheet.remote')
                        }
                      />
                    ) : null}
                  </>
                )}
              </Pressable>
              {isOpen ? (
                <View style={{ gap: 12, marginTop: 12, paddingStart: 78 }}>
                  {d.value === 'off' ? (
                    <View style={{ gap: 6 }}>
                      <Text style={type.small}>{t('timesheet.reason')}</Text>
                      <View
                        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
                        accessibilityRole="radiogroup"
                      >
                        {OFF_REASONS.map((r: OffReason) => (
                          <Chip
                            key={r}
                            label={t(`timesheet.reasons.${r}`)}
                            selected={d.offReason === r}
                            onPress={() => update(d, { offReason: r })}
                          />
                        ))}
                      </View>
                    </View>
                  ) : d.value ? (
                    <View style={{ gap: 6 }}>
                      <Text style={type.small}>{t('timesheet.location')}</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
                        <Chip
                          label={t('timesheet.onSite')}
                          selected={d.location === 'on_site'}
                          onPress={() => update(d, { location: 'on_site' })}
                        />
                        <Chip
                          label={t('timesheet.remote')}
                          selected={d.location === 'remote'}
                          onPress={() => update(d, { location: 'remote' })}
                        />
                      </View>
                    </View>
                  ) : null}
                  {d.value ? (
                    <TextInput
                      accessibilityLabel={t('timesheet.note')}
                      placeholder={t('timesheet.notePlaceholder')}
                      placeholderTextColor={colors.textMuted}
                      defaultValue={d.note ?? ''}
                      maxLength={500}
                      onEndEditing={(e) => update(d, { note: e.nativeEvent.text.trim() || null })}
                      onBlur={(e) => {
                        const text = (e.nativeEvent as unknown as { text?: string }).text;
                        if (text !== undefined) update(d, { note: text.trim() || null });
                      }}
                      style={styles.input}
                    />
                  ) : null}
                  <Button
                    label={t('timesheet.done')}
                    variant="outline"
                    compact
                    onPress={() => setOpen(null)}
                    style={{ alignSelf: 'flex-start' }}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>

      {editable ? (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Info size={20} color={colors.textMuted} />
          <Text style={[type.muted, { flex: 1 }]}>{t('timesheet.info')}</Text>
        </View>
      ) : (
        <Text style={type.small}>{t('timesheet.readOnly')}</Text>
      )}
      {draft.state === 'saving' ? (
        <Text style={[type.small, { textAlign: 'center' }]}>{t('timesheet.saving')}</Text>
      ) : null}
    </Screen>
  );
}
