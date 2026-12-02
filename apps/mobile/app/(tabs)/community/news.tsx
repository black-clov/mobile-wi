import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHeader, Banner, Button, Field, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { postClubNews } from '@/lib/clubs';
import { feedKey } from '@/lib/community';

/** V1 intranet · screen 11: a club leader posts club news on the WIRKY wall (HR can hide it). */
export default function NewClubNews() {
  const { t } = useTranslation();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const publish = async () => {
    if (!body.trim()) return setError(t('community.form.writeMessage'));
    setBusy(true);
    setError(null);
    try {
      const post = await postClubNews(clubId, { title: title.trim() || null, body: body.trim() });
      await qc.invalidateQueries({ queryKey: feedKey });
      setTitle('');
      setBody('');
      router.replace(`/feed/${post.id}` as Href);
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
          label={t('community.form.newsPublish')}
          loading={busy}
          onPress={() => void publish()}
        />
      }
    >
      <BackHeader
        title={t('community.postNews')}
        onBack={() => router.navigate(`/community/${clubId}` as Href)}
      />
      <Field
        label={t('community.form.newsTitle')}
        value={title}
        onChangeText={setTitle}
        maxLength={160}
      />
      <Field
        label={t('community.form.newsBody')}
        placeholder={t('community.form.newsBodyPlaceholder')}
        hint={t('community.form.newsHint')}
        value={body}
        onChangeText={setBody}
        multiline
        numberOfLines={4}
        maxLength={2000}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </Screen>
  );
}
