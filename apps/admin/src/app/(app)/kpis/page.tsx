'use client';

import { useQuery } from '@tanstack/react-query';
import { KpiGrid } from '@/components/kpi-grid';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import type { Kpis } from '@/lib/types';

/** AN-01: KPI page. */
export default function KpisPage() {
  const t = useT();
  const q = useQuery({ queryKey: ['kpis'], queryFn: () => http<Kpis>('GET', '/admin/kpis') });
  return (
    <div>
      <PageHeader
        title={t('kpi.title')}
        subtitle={t('kpi.subtitle', { days: q.data?.windowDays ?? 90 })}
      />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && <KpiGrid kpis={q.data} extended />}
    </div>
  );
}
