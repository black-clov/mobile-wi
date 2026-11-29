import { useQuery, useQueryClient } from '@tanstack/react-query';
import { daysWorked as sumWorked } from '@wirky/shared';
import { colors } from '@wirky/design-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import {
  Banner,
  Button,
  Card,
  ErrorView,
  Loading,
  NavyCard,
  Pill,
  Screen,
  styles,
  type,
} from '@/components/ui';
import { setLocale } from '@/i18n';
import { api, ApiError, errorMessage, unwrap } from '@/lib/api';
import { Logo } from '@/components/Logo';
import { formatDate, formatNumber, formatRange, weekdayKey } from '@/lib/format';

/**
 * TS-05/TS-06: the client approver's page, opened from the email. No account: the signed, single-use
 * token in the URL is the credential. Opening the page never changes anything (mail scanners pre-fetch links);
 * the decision needs a click, and a rejection needs a comment.
 */
export default function Approve() {
  const { token, action } = useLocalSearchParams<{
    token: string;
    action?: 'approve' | 'reject';
  }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['approval', token];
  const q = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/v1/approvals/{token}', { params: { path: { token } } })),
    retry: false,
  });
  const [mode, setMode] = useState<'view' | 'reject'>(action === 'reject' ? 'reject' : 'view');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<'approved' | 'rejected' | null>(null);

  useEffect(() => {
    if (q.data?.locale) void setLocale(q.data.locale);
  }, [q.data?.locale]);

  if (q.isLoading) return <Loading />;
  if (q.error) {
    const notFound = q.error instanceof ApiError && q.error.status === 404;
    return (
      <Screen>
        <ErrorView
          message={notFound ? t('approval.notFound') : errorMessage(q.error, t('common.error'))}
        />
      </Screen>
    );
  }
  const a = q.data!;

  const decide = async (decision: 'approve' | 'reject') => {
    setBusy(true);
    setError(null);
    try {
      const r =
        decision === 'approve'
          ? await unwrap(
              api.POST('/api/v1/approvals/{token}/approve', {
                params: { path: { token } },
                body: {},
              }),
            )
          : await unwrap(
              api.POST('/api/v1/approvals/{token}/reject', {
                params: { path: { token } },
                body: { comment },
              }),
            );
      qc.setQueryData(key, r);
      setResult(decision === 'approve' ? 'approved' : 'rejected');
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  const decidedStatus =
    a.status === 'approved'
      ? t('timesheet.statusShort.approved').toLowerCase()
      : t('timesheet.statusShort.rejected').toLowerCase();
  const stateMessage =
    a.state === 'expired'
      ? t('approval.expired')
      : a.state === 'used'
        ? t('approval.used')
        : a.state === 'decided'
          ? t('approval.decided', { status: decidedStatus, name: a.decidedByName ?? '' })
          : null;

  const footer =
    a.state === 'valid' && !result ? (
      mode === 'reject' ? (
        <View style={{ gap: 10 }}>
          <Button
            label={t('approval.confirmReject')}
            variant="danger"
            loading={busy}
            disabled={comment.trim().length < 3}
            onPress={() => void decide('reject')}
          />
          <Button
            label={t('common.cancel')}
            variant="ghost"
            compact
            onPress={() => setMode('view')}
          />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button
            label={t('approval.reject')}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => setMode('reject')}
          />
          <Button
            label={t('approval.approve')}
            style={{ flex: 1 }}
            loading={busy}
            onPress={() => void decide('approve')}
          />
        </View>
      )
    ) : undefined;

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <LanguageSwitch />
      </View>
      <Text style={type.h1} accessibilityRole="header">
        {t('approval.title')}
      </Text>
      <Text style={type.body}>{t('approval.hello', { name: a.approverName })}</Text>
      <Text style={type.muted}>{t('approval.intro', { consultant: a.consultantName })}</Text>

      {result === 'approved' ? <Banner tone="success">{t('approval.approved')}</Banner> : null}
      {result === 'rejected' ? <Banner tone="info">{t('approval.rejected')}</Banner> : null}
      {!result && stateMessage ? <Banner tone="warning">{stateMessage}</Banner> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}

      <NavyCard style={{ gap: 6 }}>
        <Text style={[type.h2, { color: '#fff' }]}>{a.consultantName}</Text>
        <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
          {a.roleTitle} · {a.clientName}
        </Text>
        <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
          {t('approval.period')}: {formatRange(a.periodStart, a.periodEnd)} ·{' '}
          {t('approval.daysWorked')}: {formatNumber(a.daysWorked ?? sumWorked(a.days))}
        </Text>
      </NavyCard>

      <Card style={{ paddingVertical: 4 }}>
        {a.days.map((d, i) => (
          <View
            key={d.date}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: colors.border,
            }}
          >
            <View style={{ width: 64 }}>
              <Text style={type.bodyStrong}>{t(`days.${weekdayKey(d.date)}`)}</Text>
              <Text style={type.small}>{formatDate(d.date)}</Text>
            </View>
            <Text style={[type.body, { flex: 1 }]}>
              {d.value === 'full'
                ? t('timesheet.fullDay')
                : d.value === 'half'
                  ? t('timesheet.halfDay')
                  : d.value === 'off'
                    ? `${t('timesheet.dayOff')} · ${d.holidayLabel ?? (d.offReason ? t(`timesheet.reasons.${d.offReason}`) : '')}`
                    : '—'}
            </Text>
            {d.location ? (
              <Pill
                label={d.location === 'on_site' ? t('timesheet.onSite') : t('timesheet.remote')}
              />
            ) : null}
          </View>
        ))}
      </Card>

      {mode === 'reject' && a.state === 'valid' && !result ? (
        <View style={{ gap: 6 }}>
          <Text style={type.bodyStrong}>{t('approval.rejectComment')}</Text>
          <TextInput
            accessibilityLabel={t('approval.rejectComment')}
            value={comment}
            onChangeText={setComment}
            multiline
            numberOfLines={4}
            maxLength={2000}
            style={[styles.input, { minHeight: 110, paddingTop: 12, textAlignVertical: 'top' }]}
          />
        </View>
      ) : null}
      <Text style={type.small}>{t('approval.noAccount')}</Text>
    </Screen>
  );
}
