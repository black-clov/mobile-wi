'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { useI18n, type MessageKey } from '@/i18n';
import { useCan } from '@/lib/auth';
import { fmtEventWhen, useEvents } from '@/lib/events';
import { MULTI_ENTITY } from '@/lib/entities';

type When = 'upcoming' | 'past';

/** V1 step 3 · WIRKY events (screen 9): who comes, places left, waiting list. */
export default function EventsPage() {
  const { t, locale } = useI18n();
  const can = useCan();
  const [when, setWhen] = useState<When>('upcoming');
  const q = useEvents(when);

  return (
    <div>
      <PageHeader
        title={t('ev.title')}
        subtitle={t('ev.subtitle')}
        actions={
          can('events.manage') && (
            <Link href="/events/new">
              <Button>
                <Plus className="size-4" aria-hidden />
                {t('ev.new')}
              </Button>
            </Link>
          )
        }
      />
      <div className="mb-4">
        <Tabs
          label={t('ev.when')}
          value={when}
          onChange={setWhen}
          items={[
            { value: 'upcoming', label: t('ev.tab.upcoming') },
            { value: 'past', label: t('ev.tab.past') },
          ]}
        />
      </div>

      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <Card>
          <Empty>{t('ev.empty')}</Empty>
        </Card>
      )}
      {q.data && q.data.length > 0 && (
        <Card className="overflow-x-auto">
          <Table>
            <thead>
              <Tr>
                <Th>{t('ev.col.event')}</Th>
                <Th>{t('ev.col.when')}</Th>
                <Th>{t('ev.col.place')}</Th>
                {MULTI_ENTITY && <Th>{t('ev.col.for')}</Th>}
                <Th>{t('ev.col.going')}</Th>
              </Tr>
            </thead>
            <tbody>
              {q.data.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <Link
                      href={`/events/${e.id}`}
                      className="font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {e.title}
                    </Link>
                    <span className="block text-xs text-muted">
                      {t(`ev.cat.${e.category}` as MessageKey)}
                    </span>
                  </Td>
                  <Td className="text-sm">{fmtEventWhen(e, locale)}</Td>
                  <Td className="text-sm">{e.locationLabel}</Td>
                  {MULTI_ENTITY && (
                    <Td className="text-sm">
                      {e.entity ? t(`entity.${e.entity}` as MessageKey) : t('ev.entity.all')}
                    </Td>
                  )}
                  <Td>
                    {e.cancelled ? (
                      <Badge tone="danger">{t('ev.cancelled')}</Badge>
                    ) : (
                      <span className="text-sm">
                        {e.capacity
                          ? t('ev.goingOf', { going: e.goingCount, capacity: e.capacity })
                          : t('ev.going', { going: e.goingCount })}
                        {e.waitlistCount > 0 && (
                          <span className="ms-2">
                            <Badge tone="warning">
                              {t('ev.waitlistCount', { count: e.waitlistCount })}
                            </Badge>
                          </span>
                        )}
                      </span>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
