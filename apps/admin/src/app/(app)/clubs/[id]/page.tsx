'use client';

import { Megaphone, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ClubDialog } from '@/components/club-dialog';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n, type MessageKey } from '@/i18n';
import { useClub } from '@/lib/clubs';
import { fmtDate } from '@/lib/format';

/** V1 step 3 · one club: its members (visible to HR only) and its news. */
export default function ClubPage() {
  const { t, locale } = useI18n();
  const { id } = useParams<{ id: string }>();
  const q = useClub(id);
  const [editing, setEditing] = useState(false);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  return (
    <div>
      <PageHeader
        title={c.name}
        subtitle={
          <>
            {t(`cl.icon.${c.icon}` as MessageKey)} ·{' '}
            {c.entity ? t(`entity.${c.entity}` as MessageKey) : t('ev.entity.all')}
            {c.archived && (
              <span className="ms-2">
                <Badge tone="neutral">{t('cl.archived')}</Badge>
              </span>
            )}
          </>
        }
        back={<BackLink href="/clubs" label={t('cl.title')} />}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden />
              {t('common.edit')}
            </Button>
            {!c.archived && (
              <Link href={`/feed/new?kind=club&clubId=${c.id}`}>
                <Button>
                  <Megaphone className="size-4" aria-hidden />
                  {t('cl.post')}
                </Button>
              </Link>
            )}
          </>
        }
      />
      {c.description && <p className="mb-4 max-w-2xl text-sm">{c.description}</p>}
      <Card className="overflow-x-auto">
        <CardHeader title={t('cl.members', { count: c.members.length })} />
        {c.members.length === 0 ? (
          <Empty>{t('cl.noMembers')}</Empty>
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('ev.col.person')}</Th>
                <Th>{t('ev.col.team')}</Th>
                <Th>{t('cl.joined')}</Th>
              </Tr>
            </thead>
            <tbody>
              {c.members.map((m) => (
                <Tr key={m.personId}>
                  <Td>{m.name}</Td>
                  <Td className="text-sm">{m.team ?? '—'}</Td>
                  <Td className="text-sm">{fmtDate(m.joinedAt, locale)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <ClubDialog open club={c} onClose={() => setEditing(false)} />}
    </div>
  );
}
