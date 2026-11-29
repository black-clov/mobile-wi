'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Card, CardHeader } from '@/components/ui/card';
import { Tabs } from '@/components/ui/tabs';
import { cn } from '@/components/ui/cn';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import type { EmailTemplatePreview } from '@/lib/types';

/** B10: preview of the transactional email templates (NO-02), FR and EN. */
export default function EmailTemplatesPage() {
  const t = useT();
  const q = useQuery({
    queryKey: ['email-templates'],
    queryFn: () => http<EmailTemplatePreview[]>('GET', '/admin/email-templates'),
  });
  const [selected, setSelected] = useState<string | null>(null);
  const [lang, setLang] = useState<'fr' | 'en'>('fr');
  const current = q.data?.find((x) => x.name === selected) ?? q.data?.[0];
  return (
    <div>
      <PageHeader title={t('mail.title')} subtitle={t('mail.subtitle')} />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
          <Card className="p-2">
            <ul className="flex flex-col gap-1">
              {q.data?.map((x) => (
                <li key={x.name}>
                  <button
                    type="button"
                    aria-current={current?.name === x.name}
                    onClick={() => setSelected(x.name)}
                    className={cn(
                      'min-h-11 w-full rounded-xl px-3 text-left font-mono text-sm',
                      current?.name === x.name
                        ? 'bg-accent-soft text-accent-text'
                        : 'hover:bg-neutral-soft',
                    )}
                  >
                    {x.name}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          {current && (
            <Card>
              <CardHeader
                title={current.name}
                subtitle={`${t('mail.subject')} : ${current[lang].subject}`}
                actions={
                  <Tabs
                    label={t('common.language')}
                    value={lang}
                    onChange={setLang}
                    items={[
                      { value: 'fr', label: 'FR' },
                      { value: 'en', label: 'EN' },
                    ]}
                  />
                }
              />
              {/* Sandboxed: no scripts, no same-origin access. */}
              <iframe
                title={`${current.name} (${lang})`}
                sandbox=""
                srcDoc={current[lang].html}
                className="h-[640px] w-full rounded-b-2xl border-0 bg-bg"
              />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
