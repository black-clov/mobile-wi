'use client';

import { useI18n, type MessageKey } from '@/i18n';
import { TIMESHEETS_ENABLED } from '@/lib/features';
import { fmtNumber } from '@/lib/format';
import type { Kpis } from '@/lib/types';
import { cn } from './ui/cn';

function Tile({
  label,
  value,
  help,
  good,
}: {
  label: string;
  value: string;
  help?: string;
  good?: boolean | null;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p
        className={cn(
          'mt-2 font-heading text-3xl font-bold',
          good === true && 'text-success',
          good === false && 'text-accent-text',
        )}
      >
        {value}
      </p>
      {help && <p className="mt-1 text-xs text-muted">{help}</p>}
    </div>
  );
}

const TIMESHEET_KPIS = new Set<string>([
  'kpi.adoption',
  'kpi.avgDays',
  'kpi.medianHours',
  'kpi.viaLink',
  'kpi.onTime',
  'kpi.approvedCount',
]);

/** AN-01: the section 1 success metrics. */
export function KpiGrid({ kpis, extended }: { kpis: Kpis; extended?: boolean }) {
  const { t, locale } = useI18n();
  const pct = (v: number | null) => (v === null ? t('kpi.noData') : `${fmtNumber(v, locale, 0)} %`);
  const num = (v: number | null) => (v === null ? t('kpi.noData') : fmtNumber(v, locale));
  const tile = (label: MessageKey, value: string, help?: string, good?: boolean | null) => (
    <Tile key={label} label={t(label)} value={value} help={help} good={good} />
  );
  const a = kpis.adoption;
  const tiles = [
    tile(
      'kpi.adoption',
      pct(a.rate),
      t('kpi.adoptionHelp', {
        active: a.weeklyActive,
        total: a.consultantsOnAssignment,
        target: a.target,
      }),
      a.rate === null ? null : a.rate >= a.target,
    ),
    tile('kpi.avgDays', num(kpis.invoicing.avgDaysPeriodEndToApproval)),
    tile('kpi.medianHours', num(kpis.invoicing.medianApprovalHours)),
    tile(
      'kpi.viaLink',
      pct(kpis.invoicing.approvedViaEmailLinkRate),
      undefined,
      kpis.invoicing.approvedViaEmailLinkRate === null
        ? null
        : kpis.invoicing.approvedViaEmailLinkRate >= 90,
    ),
    tile('kpi.onTime', pct(kpis.invoicing.submittedOnTimeRate)),
    tile('kpi.onboardingDays', num(kpis.onboarding.avgDaysToComplete)),
  ];
  if (extended) {
    tiles.push(
      tile('kpi.approvedCount', fmtNumber(kpis.invoicing.approvedCount, locale, 0)),
      tile('kpi.logins', fmtNumber(kpis.logins, locale, 0)),
      tile('kpi.docsUploaded', fmtNumber(kpis.onboarding.documentsUploaded, locale, 0)),
      tile('kpi.docsRejected', fmtNumber(kpis.onboarding.documentsRejected, locale, 0)),
      tile('kpi.onboardingDone', fmtNumber(kpis.onboarding.completedCount, locale, 0)),
    );
  }
  // Timesheet KPIs are parked while timesheets live in BoondManager.
  const shown = TIMESHEETS_ENABLED
    ? tiles
    : tiles.filter((x) => !TIMESHEET_KPIS.has(String(x.key)));
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{shown}</div>;
}
