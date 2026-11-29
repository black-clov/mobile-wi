'use client';

import { Fragment, useState } from 'react';
import { useI18n } from '@/i18n';
import { http } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import type { AuditRow, Page } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';
import { Empty, ErrorState, Loading } from './states';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Table, Td, Th, Tr } from './ui/table';

/** BO-03: who did what, when, on which record; expandable before/after snapshots. */
export function AuditTable({
  entity,
  entityId,
  actorId,
  compact,
}: {
  entity?: string;
  entityId?: string;
  actorId?: string;
  compact?: boolean;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const list = useCursorList(['audit', entity, entityId, actorId], (cursor) =>
    http<Page<AuditRow>>('GET', '/admin/audit-log', {
      query: { cursor, limit: compact ? 10 : 50, entity, entityId, actorId },
    }),
  );
  if (list.isLoading) return <Loading />;
  if (list.error) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (!list.rows.length) return <Empty />;
  return (
    <div>
      <Table>
        <thead>
          <Tr>
            <Th>{t('audit.at')}</Th>
            <Th>{t('audit.actor')}</Th>
            <Th>{t('audit.action')}</Th>
            {!compact && <Th>{t('audit.entity')}</Th>}
            {!compact && <Th>{t('audit.entityId')}</Th>}
            <Th>
              <span className="sr-only">{t('common.details')}</span>
            </Th>
          </Tr>
        </thead>
        <tbody>
          {list.rows.map((r) => (
            <Fragment key={r.id}>
              <Tr>
                <Td className="whitespace-nowrap">{fmtDateTime(r.at, locale)}</Td>
                <Td>
                  {r.actorName} {r.actorType !== 'user' && <Badge tone="info">{r.actorType}</Badge>}
                </Td>
                <Td className="font-mono text-xs">{r.action}</Td>
                {!compact && <Td>{r.entity}</Td>}
                {!compact && (
                  <Td className="max-w-40 truncate font-mono text-xs">{r.entityId ?? '—'}</Td>
                )}
                <Td className="text-right">
                  {(r.before != null || r.after != null) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={open === r.id}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                    >
                      {open === r.id ? t('audit.hide') : t('audit.show')}
                    </Button>
                  )}
                </Td>
              </Tr>
              {open === r.id && (
                <tr className="border-b border-line bg-bg">
                  <td colSpan={compact ? 4 : 6} className="px-4 py-3">
                    <div className="grid gap-3 lg:grid-cols-2">
                      {(['before', 'after'] as const).map((k) => (
                        <div key={k}>
                          <p className="mb-1 text-xs font-semibold uppercase text-muted">
                            {t(`audit.${k}`)}
                          </p>
                          <pre className="max-h-72 overflow-auto rounded-xl bg-surface p-3 text-xs">
                            {r[k] == null ? '—' : JSON.stringify(r[k], null, 2)}
                          </pre>
                        </div>
                      ))}
                    </div>
                    {r.ip && (
                      <p className="mt-2 text-xs text-muted">
                        {t('audit.ip')}: {r.ip}
                      </p>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </Table>
      {list.hasMore && (
        <div className="flex justify-center border-t border-line p-4">
          <Button variant="secondary" size="sm" onClick={list.loadMore} loading={list.loadingMore}>
            {t('common.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
