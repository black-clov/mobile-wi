'use client';

import type { ReactNode } from 'react';
import { Logo } from '@/components/app-shell';
import { useI18n } from '@/i18n';
import { cn } from '@/components/ui/cn';

export default function AuthLayout({ children }: { children: ReactNode }) {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-10">
      <div className="flex w-full max-w-md items-center justify-between">
        <Logo className="text-2xl" />
        <div
          role="group"
          aria-label={t('common.language')}
          className="flex rounded-full border border-line bg-surface p-0.5"
        >
          {(['fr', 'en'] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={locale === l}
              onClick={() => setLocale(l)}
              className={cn(
                'min-h-10 min-w-10 rounded-full px-2 text-xs font-bold uppercase',
                locale === l ? 'bg-navy text-white' : 'text-muted',
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <main className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 sm:p-8">
        {children}
      </main>
    </div>
  );
}
