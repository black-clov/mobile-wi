'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import {
  NotStaffNotice,
  TwoFactorStep,
  useLoginResult,
  type LoginResult,
} from '@/components/login-flow';
import { Button } from '@/components/ui/button';
import { Field, FormError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { client, errorMessage, fieldErrors, unwrap } from '@/lib/api';

/** AU-01: the invitation link (72 h, single use) lets a new staff member choose a password, then set up 2FA. */
function SetPasswordForm() {
  const t = useT();
  const token = useSearchParams().get('token');
  const { challenge, setChallenge, handle, notStaff } = useLoginResult();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!token) return <FormError message={t('auth.missingToken')} />;
  if (challenge)
    return (
      <TwoFactorStep challenge={challenge} onDone={handle} onRestart={() => setChallenge(null)} />
    );
  if (notStaff) return <NotStaffNotice />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError(t('auth.passwordsDiffer'));
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        client.POST('/api/v1/auth/invitations/accept', { body: { token: token!, password } }),
      );
      await handle(r as LoginResult);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <h1 className="text-2xl font-bold">{t('auth.setPasswordTitle')}</h1>
      <Field label={t('auth.newPassword')} help={t('auth.setPasswordHelp')} error={fields.password}>
        <Input
          type="password"
          autoComplete="new-password"
          minLength={10}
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
      <Link
        href="/login"
        className="min-h-11 text-center text-sm font-semibold text-accent-text hover:underline"
      >
        {t('auth.backToLogin')}
      </Link>
    </form>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense>
      <SetPasswordForm />
    </Suspense>
  );
}
