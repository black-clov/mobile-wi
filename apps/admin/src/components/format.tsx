'use client';

import { useI18n } from '@/i18n';
import { fmtDate, fmtDateTime, fmtMoney } from '@/lib/format';

export function DateText({
  value,
  withTime,
}: {
  value: string | null | undefined;
  withTime?: boolean;
}) {
  const { locale } = useI18n();
  return (
    <time dateTime={value ?? undefined}>
      {withTime ? fmtDateTime(value, locale) : fmtDate(value, locale)}
    </time>
  );
}

export function Money({ minor, currency }: { minor: number | null | undefined; currency: string }) {
  const { locale } = useI18n();
  return <span className="tabular-nums">{fmtMoney(minor, currency, locale)}</span>;
}
