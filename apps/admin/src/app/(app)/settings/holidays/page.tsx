'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ACTIVE_ENTITIES, COUNTRY_BY_ENTITY, holidaySchema } from '@wirky/shared';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n } from '@/i18n';
import { errorMessage, http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { fmtWeekday } from '@/lib/format';
import type { Holiday } from '@/lib/types';
import { useZodForm } from '@/lib/use-form';
import { MULTI_ENTITY } from '@/lib/entities';

function HolidayDialog({ holiday, onClose }: { holiday: Holiday | 'new'; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const existing = holiday === 'new' ? null : holiday;
  const form = useZodForm(holidaySchema, {
    country: existing?.country ?? ('MA' as 'MA' | 'PT'),
    date: existing?.date ?? '',
    labelFr: existing?.labelFr ?? '',
    labelEn: existing?.labelEn ?? '',
  });
  const v = form.values;
  const save = () =>
    form.submit(async (data) => {
      if (existing) await http('PATCH', `/admin/holidays/${existing.id}`, { body: data });
      else await http('POST', '/admin/holidays', { body: data });
      await qc.invalidateQueries({ queryKey: ['holidays'] });
      onClose();
    }, t('common.error'));
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      title={existing ? t('common.edit') : t('hol.new')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} loading={form.submitting}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {MULTI_ENTITY && (
            <Field label={t('common.country')}>
              <Select
                value={v.country}
                onChange={(e) => form.set('country', e.target.value as 'MA' | 'PT')}
              >
                {ACTIVE_ENTITIES.map((en) => (
                  <option key={en} value={COUNTRY_BY_ENTITY[en]}>
                    {COUNTRY_BY_ENTITY[en]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label={t('common.date')} error={form.errors.date} required>
            <Input type="date" value={v.date} onChange={(e) => form.set('date', e.target.value)} />
          </Field>
        </div>
        <Field label={t('hol.labelFr')} error={form.errors.labelFr} required>
          <Input value={v.labelFr} onChange={(e) => form.set('labelFr', e.target.value)} />
        </Field>
        <Field label={t('hol.labelEn')} error={form.errors.labelEn} required>
          <Input value={v.labelEn} onChange={(e) => form.set('labelEn', e.target.value)} />
        </Field>
        <FormError message={form.formError} />
      </div>
    </Dialog>
  );
}

/** B10 / TS-03: staff-editable public-holiday calendar. */
export default function HolidaysPage() {
  const { t, locale } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const [country, setCountry] = useState<'' | 'MA' | 'PT'>('MA');
  const [year, setYear] = useState(new Date().getFullYear());
  const [editing, setEditing] = useState<Holiday | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<Holiday | null>(null);
  const q = useQuery({
    queryKey: ['holidays', country, year],
    queryFn: () =>
      http<Holiday[]>('GET', '/admin/holidays', { query: { country: country || undefined, year } }),
  });
  const del = useMutation({
    mutationFn: (id: string) => http('DELETE', `/admin/holidays/${id}`),
    onSuccess: () => {
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: ['holidays'] });
    },
  });
  const edit = can('holidays.edit');
  return (
    <div>
      <PageHeader
        title={t('hol.title')}
        subtitle={t('hol.subtitle')}
        actions={
          edit && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden />
              {t('hol.new')}
            </Button>
          )
        }
      />
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-2">
        {MULTI_ENTITY && (
          <Field label={t('common.country')}>
            <Select
              value={country}
              onChange={(e) => setCountry(e.target.value as '' | 'MA' | 'PT')}
            >
              <option value="">{t('common.all')}</option>
              {ACTIVE_ENTITIES.map((en) => (
                <option key={en} value={COUNTRY_BY_ENTITY[en]}>
                  {t(`entity.${en}`)} ({COUNTRY_BY_ENTITY[en]})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('hol.year')}>
          <Input
            type="number"
            min={2000}
            max={2100}
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
          />
        </Field>
      </Card>
      <Card>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : !q.data?.length ? (
          <Empty />
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('common.date')}</Th>
                {MULTI_ENTITY && <Th>{t('common.country')}</Th>}
                <Th>{t('common.name')}</Th>
                {edit && (
                  <Th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </Th>
                )}
              </Tr>
            </thead>
            <tbody>
              {q.data.map((h) => (
                <Tr key={h.id}>
                  <Td className="whitespace-nowrap font-semibold">{fmtWeekday(h.date, locale)}</Td>
                  {MULTI_ENTITY && (
                    <Td>
                      <Badge tone="info">{h.country}</Badge>
                    </Td>
                  )}
                  <Td>{locale === 'fr' ? h.labelFr : h.labelEn}</Td>
                  {edit && (
                    <Td className="whitespace-nowrap text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditing(h)}
                        aria-label={`${t('common.edit')} ${h.labelEn}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setToDelete(h)}
                        aria-label={`${t('common.delete')} ${h.labelEn}`}
                      >
                        <Trash2 className="size-4 text-danger" aria-hidden />
                      </Button>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <HolidayDialog holiday={editing} onClose={() => setEditing(null)} />}
      <Dialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        closeLabel={t('common.close')}
        title={t('common.delete')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => toDelete && del.mutate(toDelete.id)}
              loading={del.isPending}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {t('hol.deleteConfirm')}{' '}
          <strong>{toDelete ? (locale === 'fr' ? toDelete.labelFr : toDelete.labelEn) : ''}</strong>
        </p>
        <FormError message={del.error ? errorMessage(del.error, t('common.error')) : null} />
      </Dialog>
    </div>
  );
}
