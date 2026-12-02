import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Banner, Button, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { clubsKey } from '@/lib/clubs';
import { meKey } from '@/lib/me';
import { prepareSinglePhoto, uploadPrepared } from '@/lib/upload';

/** Optional profile photo: colleagues see it on club answers. Without one, the first-name initial shows. */
export function ProfilePhoto({
  firstName,
  photoUrl,
}: {
  firstName: string;
  photoUrl: string | null;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = async () => {
    await qc.invalidateQueries({ queryKey: meKey });
    await qc.invalidateQueries({ queryKey: clubsKey });
  };
  const pick = async () => {
    setError(null);
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    setBusy(true);
    try {
      const fileId = await uploadPrepared(
        await prepareSinglePhoto({ uri: a.uri, width: a.width, height: a.height }),
      );
      await unwrap(api.PUT('/api/v1/me/photo', { body: { fileId } }));
      await done();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.DELETE('/api/v1/me/photo'));
      await done();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <PersonAvatar firstName={firstName} photoUrl={photoUrl} size={64} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={type.small}>{t('profile.photoHelp')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              compact
              variant="outline"
              label={photoUrl ? t('profile.changePhoto') : t('profile.addPhoto')}
              loading={busy}
              onPress={() => void pick()}
            />
            {photoUrl ? (
              <Button
                compact
                variant="ghost"
                label={t('profile.removePhoto')}
                disabled={busy}
                onPress={() => void remove()}
              />
            ) : null}
          </View>
        </View>
      </View>
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </View>
  );
}
