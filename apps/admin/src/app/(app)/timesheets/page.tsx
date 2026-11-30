'use client';

import { createColumnHelper } from '@tanstack/react-table';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DateText } from '@/components/format';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, FormError } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { client, download, errorMessage, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { TIMESHEETS_ENABLED } from '@/lib/features';
import { currentMonth, fmtDate, fmtNumber } from '@/lib/format';
import { useClients, useDeliveryManagers } from '@/lib/lookups';
import type { TimesheetRow } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';

const STATUSES = ['draft', 'submitted', 'approved', 'rejected', 'overdue'] as const;
type Status = (typeof STATUSES)[number];
const col = createColumnHelper<TimesheetRow>();

/** B6 / TS-10: timesheets by period and status, with finance export (TS-11). */
function TimesheetsList() {
  const { t, locale } = useI18n();
  const can = useCan();
  const params = useSearchParams();
  const [period, setPeriod] = useState(
    params.get('period') ?? (params.get('status') ? '' : currentMonth()),
  );
  const [status, setStatus] = useState<Status | ''>((params.get('status') as Status) ?? '');
  const [clientId, setClientId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const clients = useClients();
  const managers = useDeliveryManagers();

  const list = useCursorList(['timesheets', period, status, clientId, managerId], (cursor) =>
    unwrap(
      client.GET('/api/v1/admin/timesheets', {
        params: {
          query: {
            limit: 50,
            cursor,
            period: period || undefined,
            status: status || undefined,
            clientId: clientId || undefined,
            managerId: managerId || undefined,
          },
        },
      }),
    ),
  );

  async function exportAs(format: 'csv' | 'xlsx') {
    setExporting(format);
    setExportError(null);
    try {
      await download(
        '/admin/exports/timesheets',
        { period: period || currentMonth(), format },
        `wirky-timesheets-${period}.${format}`,
      );
    } catch (e) {
      setExportError(errorMessage(e, t('common.error')));
    } finally {
      setExporting(null);
    }
  }

  const columns = [
    col.accessor('consultantName', {
      header: t('ts.consultant'),
      cell: (c) => <span className="font-semibold">{c.getValue()}</span>,
    }),
    col.accessor('clientName', { header: t('ts.client') }),
    col.display({
      id: 'period',
      header: t('ts.periodLabel'),
      cell: (c) => (
        <span className="whitespace-nowrap">
          {fmtDate(c.row.original.periodStart, locale, { day: 'numeric', month: 'short' })} –{' '}
          {fmtDate(c.row.original.periodEnd, locale)}
        </span>
      ),
    }),
    col.accessor('status', {
      header: t('common.status'),
      cell: (c) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge kind="tsStatus" value={c.getValue()} />
          {c.row.original.overdue && <StatusBadge kind="tsStatus" value="overdue" />}
          {c.row.original.escalatedAt && c.getValue() === 'submitted' && (
            <Badge tone="danger">!</Badge>
          )}
          {c.row.original.onBehalf && <Badge tone="info">WIRKY</Badge>}
        </span>
      ),
    }),
    col.accessor('daysWorked', {
      header: t('ts.daysWorked'),
      cell: (c) => <span className="tabular-nums">{fmtNumber(c.getValue(), locale)}</span>,
    }),
    col.accessor('managerName', { header: t('ts.manager'), cell: (c) => c.getValue() ?? '—' }),
    col.accessor('submittedAt', {
      header: t('ts.submittedAt'),
      cell: (c) => <DateText value={c.getValue()} />,
    }),
  ];

  return (
    <div>
      <PageHeader
        title={t('ts.title')}
        actions={
          TIMESHEETS_ENABLED &&
          can('timesheets.export') && (
            <>
              <Button
                variant="secondary"
                onClick={() => exportAs('csv')}
                loading={exporting === 'csv'}
                disabled={!period}
              >
                <FileText className="size-4" aria-hidden />
                {t('ts.exportCsv')}
              </Button>
              <Button
                onClick={() => exportAs('xlsx')}
                loading={exporting === 'xlsx'}
                disabled={!period}
              >
                <FileSpreadsheet className="size-4" aria-hidden />
                {t('ts.exportXlsx')}
              </Button>
            </>
          )
        }
      />
      <FormError message={exportError} />
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('ts.period')}>
          <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Field label={t('common.status')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
            <option value="">{t('common.all')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`tsStatus.${s}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ts.client')}>
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">{t('ts.anyClient')}</option>
            {clients.data?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('ts.manager')}>
          <Select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">{t('ts.anyManager')}</option>
            {managers.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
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
            rowHref={(r) => `/timesheets/${r.id}`}
            hasMore={list.hasMore}
            onLoadMore={list.loadMore}
            loadingMore={list.loadingMore}
          />
        )}
      </Card>
    </div>
  );
}

export default function TimesheetsPage() {
  return (
    <Suspense>
      <TimesheetsList />
    </Suspense>
  );
}
