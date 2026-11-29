'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { client, errorMessage, fieldErrors, unwrap } from '@/lib/api';

function ResetForm() {
  const t = useT();
  const token = useSearchParams().get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!token) return <FormError message={t('auth.missingToken')} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError(t('auth.passwordsDiffer'));
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        client.POST('/api/v1/auth/password/reset', { body: { token: token!, password } }),
      );
      setDone(true);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <h1 className="text-2xl font-bold">{t('auth.resetTitle')}</h1>
      {done ? (
        <FormSuccess message={t('auth.resetDone')} />
      ) : (
        <>
          <Field
            label={t('auth.newPassword')}
            help={t('auth.setPasswordHelp')}
            error={fields.password}
          >
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label={t('auth.confirmPassword')}>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </Field>
          <FormError message={error} />
          <Button type="submit" size="lg" loading={busy} disabled={password.length < 10}>
            {t('auth.setPassword')}
          </Button>
        </>
      )}
      <Link
        href="/login"
        className="min-h-11 text-center text-sm font-semibold text-accent-text hover:underline"
      >
        {t('auth.backToLogin')}
      </Link>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
