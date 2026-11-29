'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';

/** AU-04: password reset link by email (1 h). Same answer whether or not the account exists. */
export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(client.POST('/api/v1/auth/password/forgot', { body: { email } }));
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <div>
        <h1 className="text-2xl font-bold">{t('auth.forgotTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{t('auth.forgotHelp')}</p>
      </div>
      {sent ? (
        <FormSuccess message={t('auth.linkSent')} />
      ) : (
        <>
          <Field label={t('auth.email')}>
            <Input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          </Field>
          <FormError message={error} />
          <Button type="submit" size="lg" loading={busy} disabled={!email}>
            {t('auth.sendLink')}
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
