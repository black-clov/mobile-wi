'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { ASSIGNMENT_STATUSES, type AssignmentStatus } from '@wirky/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DateText, Money } from '@/components/format';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Card } from '@/components/ui/card';
import { Checkbox, Field } from '@/components/ui/field';
import { Select } from '@/components/ui/input';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useClients } from '@/lib/lookups';
import type { AssignmentView, Page } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';

const col = createColumnHelper<AssignmentView>();

/** B5: assignments list. */
export default function AssignmentsPage() {
  const t = useT();
  const can = useCan();
  const clients = useClients();
  const [status, setStatus] = useState<AssignmentStatus | ''>('');
  const [clientId, setClientId] = useState('');
  const [ending, setEnding] = useState(false);
  const list = useCursorList(['assignments', status, clientId, ending], (cursor) =>
    http<Page<AssignmentView>>('GET', '/admin/assignments', {
      query: {
        cursor,
        limit: 50,
        status: status || undefined,
        clientId: clientId || undefined,
        endingWithinDays: ending ? 60 : undefined,
      },
    }),
  );
  const columns = [
    col.accessor('personName', {
      header: t('asg.consultant'),
      cell: (c) => <span className="font-semibold">{c.getValue()}</span>,
    }),
    col.accessor('roleTitle', { header: t('asg.role') }),
    col.accessor('clientName', { header: t('asg.client') }),
    col.accessor('startDate', {
      header: t('asg.start'),
      cell: (c) => <DateText value={c.getValue()} />,
    }),
    col.accessor('endDate', {
      header: t('asg.end'),
      cell: (c) => <DateText value={c.getValue()} />,
    }),
    col.accessor('workMode', {
      header: t('asg.workMode'),
      cell: (c) => t(`workMode.${c.getValue()}`),
    }),
    col.accessor('dailyRateMinor', {
      header: t('asg.dailyRate'),
      cell: (c) => <Money minor={c.getValue()} currency={c.row.original.currency} />,
    }),
    col.accessor('status', {
      header: t('common.status'),
      cell: (c) => <StatusBadge kind="asgStatus" value={c.getValue()} />,
    }),
  ];
  return (
    <div>
      <PageHeader
        title={t('asg.title')}
        actions={
          can('assignments.edit') && (
            <Link
              href="/assignments/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-pressed"
            >
              <Plus className="size-4" aria-hidden />
              {t('asg.new')}
            </Link>
          )
        }
      />
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-3 sm:items-end">
        <Field label={t('common.status')}>
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value as AssignmentStatus | '')}
            disabled={ending}
          >
            <option value="">{t('common.all')}</option>
            {ASSIGNMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`asgStatus.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('asg.client')}>
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">{t('ts.anyClient')}</option>
            {clients.data?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox label={t('asg.endingSoon')} checked={ending} onChange={setEnding} />
      </Card>
      <Card>
        {list.isLoading ? (
          <Loading />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <DataTable
            data={list.rows}
            columns={columns}
            getRowId={(r) => r.id}
            rowHref={(r) => `/assignments/${r.id}`}
            hasMore={list.hasMore}
            onLoadMore={list.loadMore}
            loadingMore={list.loadingMore}
          />
        )}
      </Card>
    </div>
  );
}
