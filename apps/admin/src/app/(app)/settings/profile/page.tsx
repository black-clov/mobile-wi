'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';

const MAX = 300;

/** V1 step 1 · staff write the short note shown on the welcome screen of the people they follow. */
export default function ProfilePage() {
  const t = useT();
  const me = useQuery({ queryKey: ['me'], queryFn: () => unwrap(client.GET('/api/v1/me')) });
  const [note, setNote] = useState('');
  // Prefill with the saved note once /me has loaded.
  useEffect(() => {
    if (me.data) setNote(me.data.welcomeNote ?? '');
  }, [me.data]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaved(false);
    setError(null);
    setSaving(true);
    try {
      await unwrap(
        client.PATCH('/api/v1/me', {
          body: { welcomeNote: note.trim() === '' ? null : note.trim() },
        }),
      );
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('profile.title')}
        subtitle={
          me.data ? `${me.data.firstName} ${me.data.lastName} · ${me.data.email}` : undefined
        }
      />
      {me.isLoading && <Loading />}
      {me.error && <ErrorState error={me.error} onRetry={() => me.refetch()} />}
      <Card className="max-w-2xl">
        <CardBody>
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label={t('profile.welcomeNote')} help={t('profile.welcomeNoteHelp')}>
              <Textarea
                value={note}
                rows={4}
                maxLength={MAX}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <p className="text-right text-xs text-muted" aria-live="polite">
              {t('profile.counter', { count: note.length })}
            </p>
            <FormError message={error} />
            <FormSuccess message={saved ? t('profile.saved') : null} />
            <div>
              <Button type="submit" loading={saving}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
