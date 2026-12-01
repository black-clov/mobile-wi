import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors, fonts } from '@wirky/design-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, Text, TextInput, View } from 'react-native';
import { FileCheck } from '@/components/icons';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  ErrorView,
  Loading,
  NavyCard,
  Pill,
  Screen,
  StatusDot,
  styles,
  type,
} from '@/components/ui';
import { currentLocale } from '@/i18n';
import { api, errorMessage, unwrap } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import {
  myRequestsKey,
  openRequestDocument,
  requestKey,
  statusLabel,
  statusTone,
  type RequestDetail,
} from '@/lib/requests';

function confirm(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('', message, [
      { text: 'Non', style: 'cancel', onPress: () => resolve(false) },
      { text: 'OK', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** V1 intranet · screens 6–7: the ready attestation, or a request tracked step by step. */
export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: [...requestKey(id), currentLocale()],
    queryFn: () => unwrap(api.GET('/api/v1/me/requests/{id}', { params: { path: { id } } })),
  });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'comment' | 'cancel' | 'open' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data)
    return (
      <ErrorView
        message={q.error ? errorMessage(q.error, t('common.error')) : undefined}
        onRetry={() => void q.refetch()}
      />
    );
  const r = q.data;

  const run = async (kind: 'comment' | 'cancel' | 'open', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      const res = await fn();
      if (res && typeof res === 'object' && 'events' in res) {
        qc.setQueryData([...requestKey(id), currentLocale()], res as RequestDetail);
        void qc.invalidateQueries({ queryKey: myRequestsKey });
      }
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  };
  const waiting = r.events.find((e) => e.kind === 'comment' && !e.actor);

  return (
    <Screen>
      <BackHeader title={r.type.label} />

      {r.status === 'done' && r.hasDocument ? (
        <NavyCard style={{ gap: 12 }}>
          <FileCheck size={32} color={colors.accentOnDark} />
          <Text style={[type.h2, { color: colors.textOnDark }]}>{t('requests.ready')}</Text>
          <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
            {t('requests.readyHelp', { reference: r.reference })}
          </Text>
          <Button
            label={t('requests.open')}
            loading={busy === 'open'}
            onPress={() => void run('open', () => openRequestDocument(r.id))}
          />
        </NavyCard>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {r.status === 'open' && waiting?.note ? (
        <Banner tone="info">{t('requests.waitingHr', { missing: waiting.note })}</Banner>
      ) : null}

      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[type.bodyStrong, { flex: 1 }]}>{r.reference}</Text>
          <Pill label={statusLabel(r, t)} tone={statusTone(r)} />
        </View>
        <Text style={type.small}>{formatDateTime(r.createdAt)}</Text>
        {r.date ? <Text style={type.body}>{formatDate(r.date)}</Text> : null}
        {r.details ? <Text style={type.muted}>{r.details}</Text> : null}
      </Card>

      {r.steps.length > 2 || r.status === 'open' ? (
        <Card style={{ gap: 0 }}>
          <Text style={[type.h3, { marginBottom: 12 }]}>{t('requests.tracking')}</Text>
          {r.steps.map((label, i) => {
            // Reached steps are ticked; the next one is highlighted while the request is open.
            const done = r.status === 'done' || i <= r.step;
            const current = r.status === 'open' && i === r.step;
            const state = done
              ? 'done'
              : r.status === 'open' && i === r.step + 1
                ? 'next'
                : 'later';
            const last = i === r.steps.length - 1;
            return (
              <View key={label + i} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ alignItems: 'center' }}>
                  <StatusDot state={state} size={26} />
                  {!last ? (
                    <View
                      style={{
                        width: 2,
                        flex: 1,
                        minHeight: 18,
                        backgroundColor: done ? colors.success : colors.border,
                      }}
                    />
                  ) : null}
                </View>
                <Text
                  style={[
                    type.body,
                    { paddingTop: 2, paddingBottom: last ? 0 : 16, flex: 1 },
                    current ? { fontFamily: fonts.bodySemiBold } : null,
                    state === 'later' ? { color: colors.textMuted } : null,
                  ]}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card style={{ gap: 12 }}>
        <Text style={type.h3}>{t('requests.history')}</Text>
        {r.events
          .filter((e) => !(e.kind === 'comment' && !e.actor))
          .map((e) => (
            <View key={e.id} style={{ gap: 2 }}>
              <Text style={type.bodyStrong}>
                {e.kind === 'step' && e.step != null
                  ? r.steps[e.step]
                  : t(`requests.events.${e.kind}`, { name: e.note ?? '' })}
              </Text>
              <Text style={type.small}>
                {e.actor ? (e.actor.staff ? e.actor.name : t('requests.you')) : 'WIRKY Connect'} ·{' '}
                {formatDateTime(e.createdAt)}
              </Text>
              {e.note && e.kind !== 'assigned' ? <Text style={type.muted}>{e.note}</Text> : null}
            </View>
          ))}
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TextInput
            accessibilityLabel={t('requests.writeComment')}
            placeholder={t('requests.writeComment')}
            placeholderTextColor={colors.textMuted}
            value={text}
            onChangeText={setText}
            maxLength={2000}
            style={[styles.input, { flex: 1 }]}
          />
          <Button
            label={t('requests.send')}
            compact
            loading={busy === 'comment'}
            disabled={!text.trim()}
            onPress={() =>
              void run('comment', async () => {
                const res = await unwrap(
                  api.POST('/api/v1/me/requests/{id}/comments', {
                    params: { path: { id } },
                    body: { body: text.trim() },
                  }),
                );
                setText('');
                return res;
              })
            }
          />
        </View>
      </Card>

      {r.status === 'open' ? (
        <Button
          label={t('requests.cancel')}
          variant="outline"
          loading={busy === 'cancel'}
          onPress={() =>
            void (async () => {
              if (!(await confirm(t('requests.cancelConfirm')))) return;
              await run('cancel', () =>
                unwrap(api.POST('/api/v1/me/requests/{id}/cancel', { params: { path: { id } } })),
              );
            })()
          }
        />
      ) : null}
    </Screen>
  );
}
