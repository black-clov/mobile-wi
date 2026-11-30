'use client';

import Link from 'next/link';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { useI18n, type TFunction } from '@/i18n';
import { fmtMessageTime, initials } from '@/lib/format';
import { useInbox } from '@/lib/messages';

function relative(value: string, t: TFunction, locale: 'fr' | 'en'): string {
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return t('msg.justNow');
  if (minutes < 60) return t('msg.minutes', { count: minutes });
  if (minutes < 24 * 60) return t('msg.hours', { count: Math.floor(minutes / 60) });
  return fmtMessageTime(value, locale);
}

/** HR messaging · inbox of the private threads with the people this staff member follows. */
export default function MessagesPage() {
  const { t, locale } = useI18n();
  const q = useInbox(15_000);

  return (
    <div>
      <PageHeader title={t('msg.title')} subtitle={t('msg.subtitle')} />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.data.length === 0 && <Empty>{t('msg.empty')}</Empty>}
      {q.data && q.data.data.length > 0 && (
        <Card className="max-w-3xl overflow-hidden">
          <ul>
            {q.data.data.map((c) => (
              <li key={c.personId} className="border-b border-line last:border-b-0">
                <Link
                  href={`/messages/${c.personId}`}
                  className={cn(
                    'flex items-center gap-4 px-4 py-4 hover:bg-bg sm:px-6',
                    c.unread > 0 && 'bg-accent-soft/40',
                  )}
                >
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-navy text-sm font-bold text-white"
                    aria-hidden
                  >
                    {initials(c.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span
                        className={cn('truncate', c.unread > 0 ? 'font-bold' : 'font-semibold')}
                      >
                        {c.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {relative(c.lastMessage.createdAt, t, locale)}
                      </span>
                    </span>
                    {c.jobTitle && <span className="block text-xs text-muted">{c.jobTitle}</span>}
                    <span className="mt-1 flex items-center gap-3">
                      <span
                        className={cn(
                          'min-w-0 flex-1 truncate text-sm',
                          c.unread > 0 ? 'text-ink' : 'text-muted',
                        )}
                      >
                        {c.lastMessage.fromStaff
                          ? t('msg.fromYou', { text: c.lastMessage.body })
                          : c.lastMessage.body}
                      </span>
                      {c.unread > 0 && (
                        <span className="grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-ink">
                          <span aria-hidden>{c.unread}</span>
                          <span className="sr-only">{t('msg.unread', { count: c.unread })}</span>
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
