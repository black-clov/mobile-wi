'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ASSIGNMENT_STATUSES,
  assignmentSchema,
  TIMESHEET_FREQUENCIES,
  WORK_MODES,
} from '@wirky/shared';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useClients } from '@/lib/lookups';
import type { AssignmentView, ClientDetail, Page, PersonRow } from '@/lib/types';
import { orNull, useZodForm } from '@/lib/use-form';
import { Button } from './ui/button';
import { Checkbox, Field, FormError } from './ui/field';
import { Input, Select } from './ui/input';

/** AS-02: assignment form; the daily rate is typed in major units and stored in minor units. */
export function AssignmentForm({
  initial,
  onSave,
  onCancel,
  submitLabel,
}: {
  initial?: AssignmentView;
  onSave: (data: unknown) => Promise<void>;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const t = useT();
  const clients = useClients();
  const people = useQuery({
    queryKey: ['lookup', 'people'],
    queryFn: () => http<Page<PersonRow>>('GET', '/admin/people', { query: { limit: 100 } }),
  });
  const form = useZodForm(assignmentSchema, {
    personId: initial?.personId ?? '',
    clientId: initial?.clientId ?? '',
    approverContactIds: initial?.approvers.map((a) => a.contactId) ?? ([] as string[]),
    roleTitle: initial?.roleTitle ?? '',
    startDate: initial?.startDate ?? '',
    endDate: initial?.endDate ?? '',
    workMode: initial?.workMode ?? ('hybrid' as (typeof WORK_MODES)[number]),
    location: initial?.location ?? '',
    timesheetFrequency:
      initial?.timesheetFrequency ?? ('weekly' as (typeof TIMESHEET_FREQUENCIES)[number]),
    dailyRate: initial?.dailyRateMinor != null ? String(initial.dailyRateMinor / 100) : '',
    currency: (initial?.currency ?? 'MAD') as 'MAD' | 'EUR',
    status: initial?.status ?? ('active' as (typeof ASSIGNMENT_STATUSES)[number]),
  });
  const v = form.values;
  const client = useQuery({
    queryKey: ['client', v.clientId],
    queryFn: () => http<ClientDetail>('GET', `/admin/clients/${v.clientId}`),
    enabled: !!v.clientId,
  });
  const approvers = client.data?.contacts.filter((c) => c.isApprover) ?? [];

  function toggleApprover(id: string, on: boolean) {
    form.set(
      'approverContactIds',
      on ? [...v.approverContactIds, id] : v.approverContactIds.filter((x) => x !== id),
    );
  }

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        void form.submit(onSave, t('common.error'), ({ dailyRate, ...x }) => ({
          ...x,
          endDate: orNull(x.endDate),
          location: orNull(x.location),
          dailyRateMinor:
            dailyRate === '' ? NaN : Math.round(Number(dailyRate.replace(',', '.')) * 100),
        }));
      }}
    >
      <Field label={t('asg.consultant')} error={form.errors.personId} required>
        <Select
          value={v.personId}
          onChange={(e) => form.set('personId', e.target.value)}
          disabled={!!initial}
        >
          <option value="">{t('asg.selectPerson')}</option>
          {people.data?.data
            .filter((p) => p.status !== 'alumni' || p.id === v.personId)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.employeeNumber ? ` (${p.employeeNumber})` : ''}
              </option>
            ))}
        </Select>
      </Field>
      <Field label={t('asg.client')} error={form.errors.clientId} required>
        <Select
          value={v.clientId}
          onChange={(e) => {
            form.set('clientId', e.target.value);
            form.set('approverContactIds', []);
          }}
        >
          <option value="">{t('asg.selectClient')}</option>
          {clients.data?.data.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">
          {t('asg.approvers')} <span className="text-danger">*</span>
        </legend>
        <p className="mb-2 text-xs text-muted">{t('asg.approversHelp')}</p>
        {v.clientId && !client.isLoading && approvers.length === 0 && (
          <p className="text-sm text-accent-text">{t('asg.noApprovers')}</p>
        )}
        <div className="flex flex-wrap gap-x-6">
          {approvers.map((c) => (
            <Checkbox
              key={c.id}
              label={`${c.name} · ${c.email}`}
              checked={v.approverContactIds.includes(c.id)}
              onChange={(on) => toggleApprover(c.id, on)}
            />
          ))}
        </div>
        {form.errors.approverContactIds && (
          <p className="text-xs font-medium text-danger">{form.errors.approverContactIds}</p>
        )}
      </fieldset>
      <Field label={t('asg.role')} error={form.errors.roleTitle} required>
        <Input value={v.roleTitle} onChange={(e) => form.set('roleTitle', e.target.value)} />
      </Field>
      <Field label={t('asg.location')} error={form.errors.location}>
        <Input value={v.location} onChange={(e) => form.set('location', e.target.value)} />
      </Field>
      <Field label={t('asg.start')} error={form.errors.startDate} required>
        <Input
          type="date"
          value={v.startDate}
          onChange={(e) => form.set('startDate', e.target.value)}
        />
      </Field>
      <Field label={t('asg.end')} error={form.errors.endDate}>
        <Input
          type="date"
          value={v.endDate}
          onChange={(e) => form.set('endDate', e.target.value)}
        />
      </Field>
      <Field label={t('asg.workMode')}>
        <Select
          value={v.workMode}
          onChange={(e) => form.set('workMode', e.target.value as typeof v.workMode)}
        >
          {WORK_MODES.map((m) => (
            <option key={m} value={m}>
              {t(`workMode.${m}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('asg.frequency')}>
        <Select
          value={v.timesheetFrequency}
          onChange={(e) =>
            form.set('timesheetFrequency', e.target.value as typeof v.timesheetFrequency)
          }
        >
          {TIMESHEET_FREQUENCIES.map((f) => (
            <option key={f} value={f}>
              {t(`freq.${f}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('asg.dailyRate')} error={form.errors.dailyRateMinor} required>
        <Input
          inputMode="decimal"
          value={v.dailyRate}
          onChange={(e) => form.set('dailyRate', e.target.value)}
        />
      </Field>
      <Field label={t('asg.currency')}>
        <Select
          value={v.currency}
          onChange={(e) => form.set('currency', e.target.value as 'MAD' | 'EUR')}
        >
          <option value="MAD">MAD</option>
          <option value="EUR">EUR</option>
        </Select>
      </Field>
      <Field label={t('common.status')}>
        <Select
          value={v.status}
          onChange={(e) => form.set('status', e.target.value as typeof v.status)}
        >
          {ASSIGNMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`asgStatus.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <FormError message={form.formError} />
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" loading={form.submitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}
