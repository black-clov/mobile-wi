import { useQueryClient } from '@tanstack/react-query';
import { isISODate } from '@wirky/shared';
import { colors } from '@wirky/design-tokens';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from '@/components/icons';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  Chip,
  ErrorView,
  Field,
  Loading,
  Pill,
  Screen,
  type,
} from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import {
  myRequestsKey,
  requestKey,
  useRequestTypes,
  type RequestCategory,
  type RequestType,
} from '@/lib/requests';
import { qaBug } from '@/lib/qa';

/**
 * New request: lists an area's requests (?category=hr), then the form for one type (?type=<id> or
 * ?code=hr_call from the HR contact shortcuts). Attestations are generated at once (screen 6).
 */
export default function NewRequest() {
  const {
    category,
    type: typeId,
    code,
  } = useLocalSearchParams<{
    category?: RequestCategory;
    type?: string;
    code?: string;
  }>();
  const { t } = useTranslation();
  const types = useRequestTypes();

  if (types.isLoading) return <Loading />;
  if (types.error || !types.data) return <ErrorView onRetry={() => void types.refetch()} />;
  const chosen = types.data.find((x) => x.id === typeId || (!!code && x.code === code));
  if (chosen) return <RequestForm rt={chosen} />;

  const list = types.data.filter((x) => !category || x.category === category);
  return (
    <Screen>
      <BackHeader title={category ? t(`requests.categories.${category}`) : t('requests.title')} />
      <Card style={{ padding: 0 }}>
        {list.map((rt, i) => (
          <Pressable
            key={rt.id}
            accessibilityRole="button"
            onPress={() => router.setParams({ type: rt.id })}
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
    </Screen>
  );
}

function RequestForm({ rt }: { rt: RequestType }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [date, setDate] = useState('');
  const [details, setDetails] = useState('');
  const [docLocale, setDocLocale] = useState<'fr' | 'en'>(i18n.language === 'en' ? 'en' : 'fr');
  const [errors, setErrors] = useState<{ date?: string }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const next: typeof errors = {};
    if (rt.askDate && !isISODate(date.trim())) next.date = t('requests.dateInvalid');
    setErrors(next);
    if (Object.keys(next).length) return;
    // QA obvious O6: every instant document (attestation) fails.
    if (qaBug('obvious') && rt.instantDocument) return setError(t('common.error'));
    setBusy(true);
    setError(null);
    try {
      const created = await unwrap(
        api.POST('/api/v1/me/requests', {
          body: {
            typeId: rt.id,
            details: details.trim() || undefined,
            date: rt.askDate ? date.trim() : undefined,
            docLocale,
          },
        }),
      );
      qc.setQueryData(requestKey(created.id), created);
      await qc.invalidateQueries({ queryKey: myRequestsKey });
      router.replace(`/requests/${created.id}` as Href);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          label={rt.instantDocument ? t('requests.generate') : t('requests.submit')}
          loading={busy}
          onPress={() => void submit()}
        />
      }
    >
      <BackHeader title={rt.label} />
      {rt.description ? <Text style={type.muted}>{rt.description}</Text> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {rt.askDate ? (
        <Field
          label={rt.code === 'payslip_copy' ? t('requests.month') : t('requests.date')}
          value={date}
          onChangeText={setDate}
          placeholder="Ex. 2026-12-15"
          hint={t('requests.dateHint')}
          error={errors.date}
        />
      ) : null}
      {rt.instantDocument ? (
        <View style={{ gap: 8 }}>
          <Text style={type.bodyStrong}>{t('requests.docLanguage')}</Text>
          <View
            style={{ flexDirection: 'row', gap: 8 }}
            accessibilityRole="radiogroup"
            accessibilityLabel={t('requests.docLanguage')}
          >
            <Chip
              label="Français"
              selected={docLocale === 'fr'}
              onPress={() => setDocLocale('fr')}
            />
            <Chip
              label="English"
              selected={docLocale === 'en'}
              onPress={() => setDocLocale('en')}
            />
          </View>
        </View>
      ) : null}
      <Field
        label={t('requests.details')}
        value={details}
        onChangeText={setDetails}
        multiline
        numberOfLines={4}
        maxLength={2000}
      />
      {rt.steps.length > 2 ? (
        <Text style={type.small}>
          {t('requests.trackingSteps', { steps: rt.steps.join(' → ') })}
        </Text>
      ) : null}
    </Screen>
  );
}
