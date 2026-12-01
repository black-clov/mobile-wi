import { useQueryClient } from '@tanstack/react-query';
import { colors, fonts } from '@wirky/design-tokens';
import { formatTicket } from '@wirky/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { Gift, ShieldCheck, Ticket } from '@/components/icons';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  ErrorView,
  Loading,
  NavyCard,
  Screen,
  type,
} from '@/components/ui';
import { currentLocale } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useMe } from '@/lib/me';
import {
  answerConsent,
  enterTombola,
  tombolaKey,
  useCountdown,
  useMyTombola,
  type MyTombola,
} from '@/lib/tombola';

function CountdownTile({ value, label }: { value: number; label: string }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        paddingVertical: 10,
        borderRadius: 12,
        backgroundColor: colors.navySoft,
      }}
    >
      <Text style={{ fontFamily: fonts.heading, fontSize: 26, color: colors.textOnDark }}>
        {String(value).padStart(2, '0')}
      </Text>
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.textOnDarkMuted }}>
        {label}
      </Text>
    </View>
  );
}

/** V1 intranet · screen 10: the end-of-year tombola (ticket, countdown, prizes, fair draw, results). */
export default function Tombola() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useMyTombola();
  const me = useMe();
  const countdown = useCountdown(q.data?.drawAt);
  const [busy, setBusy] = useState<null | 'enter' | 'yes' | 'no'>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorView onRetry={() => void q.refetch()} />;
  const tb = q.data;
  if (!tb)
    return (
      <Screen>
        <BackHeader title={t('tombola.title')} />
        <Card>
          <Text style={type.muted}>{t('tombola.none')}</Text>
        </Card>
      </Screen>
    );

  const run = async (kind: 'enter' | 'yes' | 'no', fn: () => Promise<MyTombola>) => {
    setBusy(kind);
    setError(null);
    try {
      qc.setQueryData([...tombolaKey, currentLocale()], await fn());
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
      void q.refetch();
    } finally {
      setBusy(null);
    }
  };
  const won = tb.prizes.find((p) => p.mine);
  const firstName = me.data?.firstName ?? '';
  const short = (hex: string) => `${hex.slice(0, 16)}…${hex.slice(-8)}`;

  return (
    <Screen>
      <BackHeader title={t('tombola.title')} />

      <NavyCard style={{ gap: 14 }}>
        <Text style={[type.label, { color: colors.textOnDarkMuted }]}>{tb.title}</Text>
        {tb.myTicketLabel ? (
          <>
            <Text style={[type.h2, { color: colors.textOnDark }]} accessibilityRole="header">
              {t('tombola.youreIn', { name: firstName })}
            </Text>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
              accessible
              accessibilityLabel={t('tombola.ticketA11y', { ticket: tb.myTicketLabel })}
            >
              <Ticket size={32} color={colors.accentOnDark} />
              <View>
                <Text
                  style={{
                    fontFamily: fonts.bodyMedium,
                    fontSize: 13,
                    color: colors.textOnDarkMuted,
                  }}
                >
                  {t('tombola.myTicket')}
                </Text>
                <Text
                  style={{
                    fontFamily: fonts.heading,
                    fontSize: 36,
                    letterSpacing: 2,
                    color: colors.accentOnDark,
                  }}
                >
                  {tb.myTicketLabel}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <>
            <Text style={[type.h2, { color: colors.textOnDark }]} accessibilityRole="header">
              {t('tombola.join')}
            </Text>
            {tb.description ? (
              <Text style={[type.body, { color: colors.textOnDarkMuted }]}>{tb.description}</Text>
            ) : null}
            {tb.canEnter ? (
              <Button
                label={t('tombola.enter')}
                loading={busy === 'enter'}
                onPress={() => void run('enter', () => enterTombola(tb.id))}
              />
            ) : (
              <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
                {t('tombola.closed')}
              </Text>
            )}
          </>
        )}

        {tb.status !== 'drawn' && countdown ? (
          <View style={{ gap: 8 }}>
            <Text
              style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.textOnDarkMuted }}
            >
              {countdown.done ? t('tombola.drawing') : t('tombola.drawIn')}
            </Text>
            {!countdown.done ? (
              <View
                style={{ flexDirection: 'row', gap: 8 }}
                accessible
                accessibilityLabel={t('tombola.countdownA11y', countdown)}
              >
                <CountdownTile value={countdown.days} label={t('tombola.days')} />
                <CountdownTile value={countdown.hours} label={t('tombola.hours')} />
                <CountdownTile value={countdown.minutes} label={t('tombola.minutes')} />
              </View>
            ) : null}
          </View>
        ) : null}
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: colors.textOnDarkMuted }}>
          {t('tombola.participants', { count: tb.participantCount })}
        </Text>
      </NavyCard>

      {error ? <Banner tone="danger">{error}</Banner> : null}

      {won ? (
        <Banner tone="success" title={t('tombola.won', { label: won.label })}>
          <View style={{ gap: 10, marginTop: 6 }}>
            {won.myConsent === null && !tb.winnersAnnounced ? (
              <>
                <Text style={[type.body, { color: colors.successText }]}>
                  {t('tombola.consentAsk')}
                </Text>
                <Button
                  label={t('tombola.consentYes')}
                  loading={busy === 'yes'}
                  onPress={() => void run('yes', () => answerConsent(tb.id, won.id, true))}
                />
                <Button
                  variant="outline"
                  label={t('tombola.consentNo')}
                  loading={busy === 'no'}
                  onPress={() => void run('no', () => answerConsent(tb.id, won.id, false))}
                />
              </>
            ) : (
              <Text style={[type.body, { color: colors.successText }]}>
                {won.myConsent ? t('tombola.consentGiven') : t('tombola.consentRefused')}
              </Text>
            )}
          </View>
        </Banner>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text style={type.h3}>{t('tombola.prizes')}</Text>
        <Card style={{ padding: 0 }}>
          {tb.prizes.map((p, i) => (
            <View
              key={p.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 16,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: i === 0 ? colors.navy : colors.accentSoft,
                }}
              >
                {i === 0 ? (
                  <Gift size={18} color={colors.accentOnDark} />
                ) : (
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.text }}>
                    {p.position}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.bodyStrong}>{p.label}</Text>
                {p.drawn && p.winningTicket !== null ? (
                  <Text style={type.small}>
                    {t('tombola.ticket', { ticket: formatTicket(p.winningTicket) })}
                    {p.winnerName ? ` · ${p.winnerName}` : ''}
                    {p.mine ? ` · ${t('tombola.you')}` : ''}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </Card>
      </View>

      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={20} color={colors.success} />
          <Text style={type.bodyStrong}>{t('tombola.fairTitle')}</Text>
        </View>
        <Text style={type.muted}>{t('tombola.fairText')}</Text>
        {tb.fairness.commitment ? (
          <Text style={type.small} selectable>
            {t('tombola.fingerprint')} {short(tb.fairness.commitment)}
          </Text>
        ) : null}
        {tb.fairness.seed ? (
          <Text style={type.small} selectable>
            {t('tombola.secret')} {tb.fairness.seed}
          </Text>
        ) : null}
      </Card>
    </Screen>
  );
}
