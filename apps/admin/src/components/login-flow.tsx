'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type FormEvent } from 'react';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { logout, setSession, type SessionUser } from '@/lib/session';
import { Button } from './ui/button';
import { Field, FormError } from './ui/field';
import { Input } from './ui/input';

export type LoginResult = {
  status: 'ok' | '2fa_required' | '2fa_setup';
  accessToken?: string;
  user?: SessionUser;
  challengeToken?: string;
  otpauthUrl?: string;
  secret?: string;
};

/**
 * Handles every sign-in answer: tokens (done), 2FA required (code), 2FA setup (QR + code, AU-05).
 * Non-staff accounts are signed out with a pointer to the mobile app.
 */
export function useLoginResult() {
  const router = useRouter();
  const params = useSearchParams();
  const [challenge, setChallenge] = useState<LoginResult | null>(null);
  const [notStaff, setNotStaff] = useState(params.get('notStaff') === '1');

  async function handle(result: LoginResult) {
    if (result.status === 'ok' && result.accessToken && result.user) {
      if (!result.user.isStaff) {
        setSession(result.accessToken, result.user);
        await logout();
        setNotStaff(true);
        setChallenge(null);
        return;
      }
      setSession(result.accessToken, result.user);
      const next = params.get('next');
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');
      return;
    }
    setChallenge(result);
  }
  return { challenge, setChallenge, handle, notStaff };
}

export function TwoFactorStep({
  challenge,
  onDone,
  onRestart,
}: {
  challenge: LoginResult;
  onDone: (r: LoginResult) => Promise<void>;
  onRestart: () => void;
}) {
  const t = useT();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setup = challenge.status === '2fa_setup';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await unwrap(
        client.POST('/api/v1/auth/2fa/verify', {
          body: { challengeToken: challenge.challengeToken!, code },
        }),
      );
      await onDone(r as LoginResult);
    } catch (err) {
      setError(errorMessage(err, t('common.error')));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold">
          {setup ? t('auth.2faSetupTitle') : t('auth.2faTitle')}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {setup ? t('auth.2faSetupHelp') : t('auth.2faHelp')}
        </p>
      </div>
      {setup && challenge.otpauthUrl && (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-bg p-4">
          <div className="rounded-xl bg-white p-3">
            <QRCodeSVG value={challenge.otpauthUrl} size={176} title="QR code" />
          </div>
          <p className="text-center text-xs text-muted">{t('auth.2faSecret')}</p>
          <code className="select-all break-all rounded-lg bg-surface px-3 py-1.5 text-center font-mono text-sm tracking-wider">
            {challenge.secret}
          </code>
        </div>
      )}
      <Field label={t('auth.code')}>
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="text-center text-lg tracking-[0.4em]"
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
        {t('auth.verify')}
      </Button>
      <button
        type="button"
        className="min-h-11 text-sm font-semibold text-accent-text hover:underline"
        onClick={onRestart}
      >
        {t('auth.startOver')}
      </button>
    </form>
  );
}

export function NotStaffNotice() {
  const t = useT();
  return (
    <p className="rounded-xl bg-info-soft px-3 py-3 text-sm text-navy">{t('auth.notStaff')}</p>
  );
}
