'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DateText } from '@/components/format';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { Page, PersonRow } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';
import { PERSON_STATUSES, type PersonStatus } from '@wirky/shared';

const col = createColumnHelper<PersonRow>();

/** B3: people list with search and status filter. */
export default function PeoplePage() {
  const t = useT();
  const can = useCan();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<PersonStatus | ''>('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(h);
  }, [search]);

  const list = useCursorList(['people', debounced, status], (cursor) =>
    http<Page<PersonRow>>('GET', '/admin/people', {
      query: { cursor, limit: 50, search: debounced || undefined, status: status || undefined },
    }),
  );

  const columns = [
    col.accessor('name', {
      header: t('common.name'),
      cell: (c) => (
        <div>
          <p className="font-semibold">{c.getValue()}</p>
          <p className="text-xs text-muted">{c.row.original.email}</p>
        </div>
      ),
    }),
    col.accessor('employeeNumber', {
      header: t('people.employeeNumber'),
      cell: (c) => c.getValue() ?? '—',
    }),
    col.accessor('status', {
      header: t('common.status'),
      cell: (c) => <StatusBadge kind="personStatus" value={c.getValue()} />,
    }),
    col.accessor('currentAssignment', {
      header: t('people.assignment'),
      cell: (c) => c.getValue() ?? '—',
    }),
    col.accessor('managerName', { header: t('people.manager'), cell: (c) => c.getValue() ?? '—' }),
    col.accessor('invitationAccepted', {
      header: t('people.invitation'),
      cell: (c) =>
        c.getValue() ? (
          <Badge tone="success">{t('people.active')}</Badge>
        ) : (
          <Badge tone="warning">{t('people.invited')}</Badge>
        ),
    }),
    col.accessor('lastLoginAt', {
      header: t('people.lastLogin'),
      cell: (c) => <DateText value={c.getValue()} />,
    }),
  ];

  return (
    <div>
      <PageHeader
        title={t('people.title')}
        actions={
          can('people.edit') && (
            <Link
              href="/people/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-pressed"
            >
              <Plus className="size-4" aria-hidden />
              {t('people.new')}
            </Link>
          )
        }
      />
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-[1fr_14rem]">
        <Field label={t('common.search')}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              className="pl-9"
              type="search"
              placeholder={t('people.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </Field>
        <Field label={t('common.status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as PersonStatus | '')}>
            <option value="">{t('common.all')}</option>
            {PERSON_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`personStatus.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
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
            rowHref={(r) => `/people/${r.id}`}
            hasMore={list.hasMore}
            onLoadMore={list.loadMore}
            loadingMore={list.loadingMore}
          />
        )}
      </Card>
    </div>
  );
}
