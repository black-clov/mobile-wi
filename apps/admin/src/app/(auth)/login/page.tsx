'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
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
import { useSession } from '@/lib/auth';

function LoginForm() {
  const t = useT();
  const router = useRouter();
  const { status, user } = useSession();
  const { challenge, setChallenge, handle, notStaff } = useLoginResult();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'signed_in' && user?.isStaff) router.replace('/dashboard');
  }, [status, user, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const r = await unwrap(client.POST('/api/v1/auth/login', { body: { email, password } }));
      await handle(r as LoginResult);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
      setFields(fieldErrors(err));
    } finally {
      setBusy(false);
    }
  }

  if (challenge)
    return (
      <TwoFactorStep challenge={challenge} onDone={handle} onRestart={() => setChallenge(null)} />
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <div>
        <h1 className="text-2xl font-bold">{t('auth.title')}</h1>
        <p className="mt-2 text-sm text-muted">{t('auth.subtitle')}</p>
      </div>
      {notStaff && <NotStaffNotice />}
      <Field label={t('auth.email')} error={fields.email}>
        <Input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoFocus
        />
      </Field>
      <Field label={t('auth.password')} error={fields.password}>
        <Input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={busy} disabled={!email || !password}>
        {t('auth.signIn')}
      </Button>
      <Link
        href="/forgot-password"
        className="min-h-11 text-center text-sm font-semibold text-accent-text hover:underline"
      >
        {t('auth.forgot')}
      </Link>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
