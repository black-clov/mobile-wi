'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useT } from '@/i18n';
import { client, errorMessage, fieldErrors, http, unwrap } from '@/lib/api';
import type { UserRow } from '@/lib/types';

const MAX = 300;

/**
 * Staff profile: the note shown on the welcome screen of the people they follow (step 1), and who
 * answers for them while they are away (step 2, "Mon contact RH").
 */
export default function ProfilePage() {
  const t = useT();
  const me = useQuery({ queryKey: ['me'], queryFn: () => unwrap(client.GET('/api/v1/me')) });
  const staff = useQuery({
    queryKey: ['lookup', 'staff'],
    queryFn: () => http<UserRow[]>('GET', '/admin/users', { query: { staffOnly: true } }),
  });
  const [note, setNote] = useState('');
  const [backupUserId, setBackupUserId] = useState('');
  const [awayUntil, setAwayUntil] = useState('');
  // Prefill with the saved values once /me has loaded.
  useEffect(() => {
    if (!me.data) return;
    setNote(me.data.welcomeNote ?? '');
    setBackupUserId(me.data.backupUserId ?? '');
    setAwayUntil(me.data.awayUntil ?? '');
  }, [me.data]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function save() {
    setSaved(false);
    setError(null);
    setErrors({});
    setSaving(true);
    try {
      await unwrap(
        client.PATCH('/api/v1/me', {
          body: {
            welcomeNote: note.trim() === '' ? null : note.trim(),
            backupUserId: backupUserId || null,
            awayUntil: awayUntil || null,
          },
        }),
      );
      await me.refetch();
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setSaving(false);
    }
  }

  const others = (staff.data ?? []).filter((s) => s.isActive && s.id !== me.data?.id);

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

            <h2 className="mt-2 text-base font-bold">{t('profile.absence')}</h2>
            <p className="-mt-1 text-sm text-muted">{t('profile.absenceHelp')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('profile.backup')} error={errors.backupUserId}>
                <Select value={backupUserId} onChange={(e) => setBackupUserId(e.target.value)}>
                  <option value="">{t('profile.noBackup')}</option>
                  {others.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={t('profile.awayUntil')}
                help={t('profile.awayUntilHelp')}
                error={errors.awayUntil}
              >
                <Input
                  type="date"
                  value={awayUntil}
                  onChange={(e) => setAwayUntil(e.target.value)}
                />
              </Field>
            </div>
            {awayUntil && (
              <div>
                <Button variant="ghost" size="sm" onClick={() => setAwayUntil('')}>
                  {t('profile.clearAway')}
                </Button>
              </div>
            )}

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
