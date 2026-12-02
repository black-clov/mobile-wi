'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ClubDialog } from '@/components/club-dialog';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { useClubs } from '@/lib/clubs';
import { MULTI_ENTITY } from '@/lib/entities';

/** V1 step 3 · WIRKY clubs (screen 11): HR creates them; collaborators join in the app. */
export default function ClubsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const q = useClubs();
  const [creating, setCreating] = useState(false);
  return (
    <div>
      <PageHeader
        title={t('cl.title')}
        subtitle={t('cl.subtitle')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            {t('cl.new')}
          </Button>
        }
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && (
        <Card>
          <Empty>{t('cl.empty')}</Empty>
        </Card>
      )}
      {q.data && q.data.length > 0 && (
        <Card className="overflow-x-auto">
          <Table>
            <thead>
              <Tr>
                <Th>{t('cl.col.club')}</Th>
                {MULTI_ENTITY && <Th>{t('cl.col.for')}</Th>}
                <Th>{t('cl.col.members')}</Th>
              </Tr>
            </thead>
            <tbody>
              {q.data.map((c) => (
                <Tr key={c.id}>
                  <Td>
                    <Link
                      href={`/clubs/${c.id}`}
                      className="font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {c.name}
                    </Link>
                    <span className="block text-xs text-muted">
                      {t(`cl.icon.${c.icon}` as MessageKey)}
                    </span>
                  </Td>
                  {MULTI_ENTITY && (
                    <Td className="text-sm">
                      {c.entity ? t(`entity.${c.entity}` as MessageKey) : t('ev.entity.all')}
                    </Td>
                  )}
                  <Td>
                    {c.archived ? (
                      <Badge tone="neutral">{t('cl.archived')}</Badge>
                    ) : (
                      <span className="text-sm">{c.memberCount}</span>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {creating && (
        <ClubDialog
          open
          onClose={() => setCreating(false)}
          onSaved={(id) => router.push(`/clubs/${id}`)}
        />
      )}
    </div>
  );
}
