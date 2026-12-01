'use client';

import { REQUEST_CATEGORIES, type RequestCategory } from '@wirky/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/field';
import { Select } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { useI18n } from '@/i18n';
import { fmtDate } from '@/lib/format';
import { REQUEST_STATUS_TONE, useRequestQueue } from '@/lib/requests';

type Tab = 'open' | 'done' | 'all';

/** V1 step 2 · queue of collaborators' requests (HR, Finance, HR contacts). */
export default function RequestsPage() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('open');
  const [category, setCategory] = useState<RequestCategory | ''>('');
  const [mine, setMine] = useState(false);
  const q = useRequestQueue(
    {
      status: tab === 'all' ? undefined : tab,
      category: category || undefined,
      mine: mine || undefined,
    },
    30_000,
  );

  return (
    <div>
      <PageHeader title={t('req.title')} subtitle={t('req.subtitle')} />
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Tabs
          label={t('req.statusFilter')}
          value={tab}
          onChange={setTab}
          items={[
            { value: 'open', label: t('req.tab.open') },
            { value: 'done', label: t('req.tab.done') },
            { value: 'all', label: t('req.tab.all') },
          ]}
        />
        <label className="flex items-center gap-2 text-sm font-medium">
          <span>{t('req.category')}</span>
          <Select
            className="w-auto min-w-44"
            value={category}
            onChange={(e) => setCategory(e.target.value as RequestCategory | '')}
          >
            <option value="">{t('req.allCategories')}</option>
            {REQUEST_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`req.cat.${c}`)}
              </option>
            ))}
          </Select>
        </label>
        <Checkbox label={t('req.mine')} checked={mine} onChange={setMine} />
      </div>

      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.data.length === 0 && (
        <Card>
          <Empty>{t('req.empty')}</Empty>
        </Card>
      )}
      {q.data && q.data.data.length > 0 && (
        <Card className="overflow-x-auto">
          <Table>
            <thead>
              <Tr>
                <Th>{t('req.col.reference')}</Th>
                <Th>{t('req.col.person')}</Th>
                <Th>{t('req.col.request')}</Th>
                <Th>{t('req.col.step')}</Th>
                <Th>{t('req.col.created')}</Th>
                <Th>{t('req.col.assignee')}</Th>
              </Tr>
            </thead>
            <tbody>
              {q.data.data.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link
                      href={`/requests/${r.id}`}
                      className="font-semibold text-ink underline-offset-2 hover:underline"
                    >
                      {r.reference}
                    </Link>
                  </Td>
                  <Td>{r.person.name}</Td>
                  <Td>
                    <span className="block">{r.type.label}</span>
                    <span className="text-xs text-muted">{t(`req.cat.${r.type.category}`)}</span>
                  </Td>
                  <Td>
                    {r.status === 'open' ? (
                      <span className="text-sm">
                        {r.steps[r.step]}{' '}
                        <span className="text-xs text-muted">
                          ({r.step + 1}/{r.steps.length})
                        </span>
                      </span>
                    ) : (
                      <Badge tone={REQUEST_STATUS_TONE[r.status]}>
                        {t(`req.status.${r.status}`)}
                      </Badge>
                    )}
                  </Td>
                  <Td>{fmtDate(r.createdAt, locale)}</Td>
                  <Td className="text-sm">
                    {r.assignee?.name ?? <span className="text-muted">{t('req.unassigned')}</span>}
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
