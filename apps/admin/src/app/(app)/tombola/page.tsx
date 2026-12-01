'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { fmtEventWhen } from '@/lib/events';
import { TOMBOLA_STATUS_TONE, useTombolas } from '@/lib/tombola';

/** V1 step 3 · tombolas: prepare, open, draw live and publish the results (screen 10). */
export default function TombolasPage() {
  const { t, locale } = useI18n();
  const q = useTombolas();
  return (
    <div>
      <PageHeader
        title={t('tb.title')}
        subtitle={t('tb.subtitle')}
        actions={
          <Link href="/tombola/new">
            <Button>
              <Plus className="size-4" aria-hidden />
              {t('tb.new')}
            </Button>
          </Link>
        }
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <Card>
          <Empty>{t('tb.empty')}</Empty>
        </Card>
      )}
      {q.data && q.data.length > 0 && (
        <Card className="overflow-x-auto">
          <Table>
            <thead>
              <Tr>
                <Th>{t('tb.col.tombola')}</Th>
                <Th>{t('tb.col.draw')}</Th>
                <Th>{t('tb.col.prizes')}</Th>
                <Th>{t('tb.col.tickets')}</Th>
                <Th>{t('tb.col.status')}</Th>
              </Tr>
            </thead>
            <tbody>
              {q.data.map((x) => (
                <Tr key={x.id}>
                  <Td>
                    <Link
                      href={`/tombola/${x.id}`}
                      className="font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {x.title}
                    </Link>
                  </Td>
                  <Td className="text-sm">
                    {fmtEventWhen(
                      { startsAt: x.drawAt, endsAt: null, timeZone: x.timeZone },
                      locale,
                    )}
                  </Td>
                  <Td className="text-sm">{x.prizes.length}</Td>
                  <Td className="text-sm">{x.participantCount}</Td>
                  <Td>
                    <Badge tone={TOMBOLA_STATUS_TONE[x.status]}>
                      {t(`tb.status.${x.status}` as MessageKey)}
                    </Badge>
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
