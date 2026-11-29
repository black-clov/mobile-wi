'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { ClientRow, Page } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';

const col = createColumnHelper<ClientRow>();

/** B4: clients list. */
export default function ClientsPage() {
  const t = useT();
  const can = useCan();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(h);
  }, [search]);
  const list = useCursorList(['clients', debounced], (cursor) =>
    http<Page<ClientRow>>('GET', '/admin/clients', {
      query: { cursor, limit: 50, search: debounced || undefined },
    }),
  );
  const columns = [
    col.accessor('name', {
      header: t('common.name'),
      cell: (c) => (
        <div>
          <p className="font-semibold">{c.getValue()}</p>
          {c.row.original.legalName && (
            <p className="text-xs text-muted">{c.row.original.legalName}</p>
          )}
        </div>
      ),
    }),
    col.accessor('country', { header: t('common.country') }),
    col.accessor('billingEmail', {
      header: t('clients.billingEmail'),
      cell: (c) => c.getValue() ?? '—',
    }),
    col.accessor('activeAssignments', { header: t('clients.activeAssignments') }),
    col.accessor('approvers', { header: t('clients.approvers') }),
  ];
  return (
    <div>
      <PageHeader
        title={t('clients.title')}
        actions={
          can('clients.edit') && (
            <Link
              href="/clients/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-pressed"
            >
              <Plus className="size-4" aria-hidden />
              {t('clients.new')}
            </Link>
          )
        }
      />
      <Card className="mb-4 p-4">
        <Field label={t('common.search')}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <Input
              className="pl-9"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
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
            rowHref={(r) => `/clients/${r.id}`}
            hasMore={list.hasMore}
            onLoadMore={list.loadMore}
            loadingMore={list.loadingMore}
          />
        )}
      </Card>
    </div>
  );
}
