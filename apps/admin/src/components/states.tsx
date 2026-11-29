'use client';

import { AlertTriangle, Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { Button } from './ui/button';
import { Spinner } from './ui/spinner';

export function Loading() {
  const t = useT();
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-muted">
      <Spinner label={t('common.loading')} />
      <span>{t('common.loading')}</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
      <AlertTriangle className="size-8 text-danger" aria-hidden />
      <p className="max-w-md text-sm text-ink">{errorMessage(error, t('common.error'))}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}

export function Empty({ children }: { children?: ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center text-muted">
      <Inbox className="size-8" aria-hidden />
      <p className="text-sm">{children ?? t('common.empty')}</p>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back}
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
