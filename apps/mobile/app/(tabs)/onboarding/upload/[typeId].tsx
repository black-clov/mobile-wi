import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isISODate } from '@wirky/shared';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, FileText, ImagePlus, Trash2 } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  colors,
  ErrorView,
  Field,
  Loading,
  Screen,
  type,
} from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import {
  photosToPdf,
  preparePdf,
  prepareSinglePhoto,
  uploadPrepared,
  UploadTooLarge,
  type Page,
} from '@/lib/upload';
import { onboardingKey } from '../index';

/** M6 / DO-03: camera capture (crop on native), multi-page photos merged into one PDF, file picker, preview, submit. */
export default function UploadDocument() {
  const { typeId } = useLocalSearchParams<{ typeId: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const checklist = useQuery({
    queryKey: onboardingKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/onboarding')),
  });
  const [pages, setPages] = useState<Page[]>([]);
  const [pdf, setPdf] = useState<{ uri: string; name: string; size?: number } | null>(null);
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState<null | 'compressing' | 'sending'>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (checklist.isLoading) return <Loading />;
  const item = checklist.data?.checklist?.items.find((i) => i.documentTypeId === typeId);
  if (!item) return <ErrorView onRetry={() => void checklist.refetch()} />;
  const acceptsImages = item.formats.some((f) => f === 'jpg' || f === 'png');
  const acceptsPdf = item.formats.includes('pdf');

  const addFromCamera = async () => {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted && Platform.OS !== 'web') return setError(t('upload.permission'));
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: Platform.OS !== 'web',
    });
    if (!r.canceled && r.assets[0]) {
      setPdf(null);
      setPages((p) => [
        ...p,
        { uri: r.assets[0]!.uri, width: r.assets[0]!.width, height: r.assets[0]!.height },
      ]);
    }
  };

  const addFromLibrary = async () => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsMultipleSelection: true,
    });
    if (!r.canceled) {
      setPdf(null);
      setPages((p) => [
        ...p,
        ...r.assets.map((a) => ({ uri: a.uri, width: a.width, height: a.height })),
      ]);
    }
  };

  const pickPdf = async () => {
    setError(null);
    const r = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (!r.canceled && r.assets[0]) {
      setPages([]);
      setPdf({ uri: r.assets[0].uri, name: r.assets[0].name, size: r.assets[0].size });
    }
  };

  const send = async () => {
    setError(null);
    if (item.hasExpiry && expiresAt && !isISODate(expiresAt)) return setError(t('upload.expiry'));
    try {
      setBusy('compressing');
      const prepared = pdf
        ? await preparePdf(pdf.uri, pdf.name)
        : pages.length > 1
          ? await photosToPdf(pages)
          : await prepareSinglePhoto(pages[0]!);
      setBusy('sending');
      const fileId = await uploadPrepared(prepared);
      await unwrap(
        api.POST('/api/v1/me/documents', {
          body: {
            documentTypeId: typeId,
            fileId,
            expiresAt: item.hasExpiry && expiresAt ? expiresAt : null,
          },
        }),
      );
      await qc.invalidateQueries({ queryKey: onboardingKey });
      void qc.invalidateQueries({ queryKey: ['home'] });
      setDone(true);
    } catch (e) {
      setError(
        e instanceof UploadTooLarge ? t('upload.tooBig') : errorMessage(e, t('common.error')),
      );
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    return (
      <Screen
        footer={
          <Button
            label={t('common.continue')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/onboarding'))}
          />
        }
      >
        <BackHeader title={t('onboarding.title')} />
        <Banner tone="success">{t('upload.sent')}</Banner>
      </Screen>
    );
  }

  const hasContent = pages.length > 0 || !!pdf;
  return (
    <Screen
      footer={
        <Button
          label={
            busy === 'compressing'
              ? t('upload.compressing')
              : busy === 'sending'
                ? t('upload.sending')
                : t('upload.send')
          }
          loading={!!busy}
          disabled={!hasContent}
          onPress={() => void send()}
        />
      }
    >
      <BackHeader title={t('onboarding.title')} />
      <Text style={type.h1} accessibilityRole="header">
        {item.label}
      </Text>
      <Text style={type.muted}>
        {t('upload.formats', { formats: item.formats.join(', ').toUpperCase() })}
      </Text>
      {item.status === 'rejected' && item.rejectionReason ? (
        <Banner tone="danger">
          {t('onboarding.rejectedReason', { reason: item.rejectionReason })}
        </Banner>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}

      {acceptsImages ? (
        <View style={{ gap: 10 }}>
          <Button
            label={pages.length ? t('upload.addPage') : t('upload.takePhoto')}
            icon={<Camera size={22} color={colors.accentText} />}
            onPress={() => void addFromCamera()}
          />
          <Button
            label={t('upload.fromLibrary')}
            variant="outline"
            icon={<ImagePlus size={22} color={colors.accentText} />}
            onPress={() => void addFromLibrary()}
          />
        </View>
      ) : null}
      {acceptsPdf ? (
        <Button
          label={t('upload.pickFile')}
          variant="outline"
          icon={<FileText size={22} color={colors.accentText} />}
          onPress={() => void pickPdf()}
        />
      ) : null}
      <Text style={type.small}>{t('upload.tips')}</Text>

      {pages.length ? (
        <Card style={{ gap: 12 }}>
          <Text style={type.bodyStrong}>{t('upload.pages', { count: pages.length })}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {pages.map((p, i) => (
              <View key={`${p.uri}-${i}`} style={{ alignItems: 'center', gap: 6 }}>
                <Image
                  source={{ uri: p.uri }}
                  style={{
                    width: 96,
                    height: 128,
                    borderRadius: 10,
                    backgroundColor: colors.neutralSoft,
                  }}
                  accessibilityLabel={`${i + 1}`}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('upload.remove')} ${i + 1}`}
                  onPress={() => setPages((ps) => ps.filter((_, j) => j !== i))}
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Trash2 size={20} color={colors.danger} />
                </Pressable>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
      {pdf ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <FileText size={28} color={colors.accentText} />
          <Text style={[type.body, { flex: 1 }]} numberOfLines={1}>
            {pdf.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('upload.remove')}
            onPress={() => setPdf(null)}
            style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Trash2 size={20} color={colors.danger} />
          </Pressable>
        </Card>
      ) : null}
      {!hasContent ? (
        <Text style={[type.muted, { textAlign: 'center' }]}>{t('upload.nothingYet')}</Text>
      ) : null}

      {item.hasExpiry ? (
        <Field
          label={t('upload.expiry')}
          hint={t('upload.expiryHelp')}
          value={expiresAt}
          onChangeText={setExpiresAt}
          placeholder="Ex. 2030-12-31"
          inputMode="numeric"
          maxLength={10}
        />
      ) : null}
    </Screen>
  );
}
