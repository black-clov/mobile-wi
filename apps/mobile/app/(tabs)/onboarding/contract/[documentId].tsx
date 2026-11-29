import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { FileText } from '@/components/icons';
import { createElement, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Text, View } from 'react-native';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  Checkbox,
  colors,
  ErrorView,
  Field,
  Loading,
  Screen,
  type,
} from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useMe } from '@/lib/me';
import { onboardingKey } from '../index';

/** M7 / DO-06: read the PDF in-app, type the full name, tick consent; we store time, IP, device and file hash. */
export default function Contract() {
  const { documentId } = useLocalSearchParams<{ documentId: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = useMe();
  const doc = useQuery({
    queryKey: ['document', documentId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/documents/{id}', { params: { path: { id: documentId } } })),
  });
  const fileId = doc.data?.fileId;
  const file = useQuery({
    queryKey: ['file-url', fileId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/files/{id}/download-url', { params: { path: { id: fileId! } } })),
    enabled: !!fileId,
    staleTime: 4 * 60_000, // presigned GET is valid 5 minutes
  });
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (doc.isLoading) return <Loading />;
  if (doc.error || !doc.data)
    return (
      <ErrorView
        message={doc.error ? errorMessage(doc.error, t('common.error')) : undefined}
        onRetry={() => void doc.refetch()}
      />
    );
  const d = doc.data;
  const fullName = me.data ? `${me.data.firstName} ${me.data.lastName}` : '';
  const accepted = d.status === 'accepted';

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        api.POST('/api/v1/me/documents/{id}/accept-contract', {
          params: { path: { id: documentId } },
          body: { typedName: name, consent: true },
        }),
      );
      qc.setQueryData(['document', documentId], r);
      void qc.invalidateQueries({ queryKey: onboardingKey });
      void qc.invalidateQueries({ queryKey: ['home'] });
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        accepted ? undefined : (
          <Button
            label={t('contract.accept')}
            loading={busy}
            disabled={!consent || name.trim().length < 3}
            onPress={() => void accept()}
          />
        )
      }
    >
      <BackHeader title={t('onboarding.title')} />
      <Text style={type.h1} accessibilityRole="header">
        {d.typeLabel}
      </Text>
      {accepted ? (
        <Banner tone="success">
          {t('contract.accepted', { date: d.acceptedAt ? formatDateTime(d.acceptedAt) : '' })}
        </Banner>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}

      {Platform.OS === 'web' && file.data?.url ? (
        <View
          style={{
            height: 460,
            borderRadius: 18,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: '#fff',
          }}
        >
          {createElement('iframe', {
            src: file.data.url,
            title: d.typeLabel,
            style: { border: 0, width: '100%', height: '100%' },
          })}
        </View>
      ) : null}
      <Button
        label={t('contract.open')}
        variant="outline"
        icon={<FileText size={20} color={colors.accentText} />}
        disabled={!file.data?.url}
        onPress={() => void WebBrowser.openBrowserAsync(file.data!.url)}
      />

      {!accepted ? (
        <Card style={{ gap: 14 }}>
          <Field
            label={t('contract.typeName')}
            hint={fullName ? t('contract.expected', { name: fullName }) : undefined}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoComplete="name"
          />
          <Checkbox checked={consent} onChange={setConsent} label={t('contract.consent')} />
          <Text style={type.small}>{t('contract.legal')}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}
