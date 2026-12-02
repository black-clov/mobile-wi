'use client';

import {
  ENTITIES,
  instantToZoned,
  TIMEZONE_BY_ENTITY,
  tombolaInputSchema,
  zonedTimeToInstant,
  type Entity,
  type TombolaInput,
} from '@wirky/shared';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Field, FormError } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useT, type MessageKey } from '@/i18n';
import { errorMessage, fieldErrors } from '@/lib/api';
import type { AdminTombola } from '@/lib/tombola';
import { MULTI_ENTITY } from '@/lib/entities';

const DEFAULT_ZONE = TIMEZONE_BY_ENTITY.WIRKY_MA;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

interface PrizeRow {
  key: number;
  labelFr: string;
  labelEn: string;
}

/** Step 3 · HR prepares the tombola: texts, who takes part, dates, and the prizes in draw order. */
export function TombolaForm({
  tombola,
  onSubmit,
  submitLabel,
}: {
  tombola?: AdminTombola;
  onSubmit: (data: TombolaInput) => Promise<void>;
  submitLabel: string;
}) {
  const t = useT();
  const zoneOf = (e: Entity | '') => (e ? TIMEZONE_BY_ENTITY[e] : DEFAULT_ZONE);
  const [entity, setEntity] = useState<Entity | ''>(tombola?.entity ?? '');
  const startZone = zoneOf(tombola?.entity ?? '');
  const close = tombola ? instantToZoned(new Date(tombola.entriesCloseAt), startZone) : null;
  const draw = tombola ? instantToZoned(new Date(tombola.drawAt), startZone) : null;
  const [v, setV] = useState({
    titleFr: tombola?.titleFr ?? 'Tombola de fin d’année',
    titleEn: tombola?.titleEn ?? '',
    descriptionFr: tombola?.descriptionFr ?? '',
    descriptionEn: tombola?.descriptionEn ?? '',
    closeDate: close?.date ?? '',
    closeTime: close?.time ?? '23:59',
    drawDate: draw?.date ?? '',
    drawTime: draw?.time ?? '17:00',
  });
  const [prizes, setPrizes] = useState<PrizeRow[]>(
    tombola?.prizes.map((p, i) => ({ key: i, labelFr: p.labelFr, labelEn: p.labelEn ?? '' })) ?? [
      { key: 0, labelFr: '', labelEn: '' },
    ],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v, value: string) => setV((o) => ({ ...o, [k]: value }));
  const entityLocked = !!tombola?.openedAt;

  const at = (date: string, time: string) =>
    DATE.test(date) && TIME.test(time)
      ? zonedTimeToInstant(date, time, zoneOf(entity)).toISOString()
      : '';
  const movePrize = (i: number, d: -1 | 1) =>
    setPrizes((rows) => {
      const next = [...rows];
      [next[i], next[i + d]] = [next[i + d]!, next[i]!];
      return next;
    });

  async function submit() {
    setFormError(null);
    const parsed = tombolaInputSchema.safeParse({
      titleFr: v.titleFr,
      titleEn: v.titleEn.trim() || null,
      descriptionFr: v.descriptionFr.trim() || null,
      descriptionEn: v.descriptionEn.trim() || null,
      entity: entity || null,
      entriesCloseAt: at(v.closeDate, v.closeTime),
      drawAt: at(v.drawDate, v.drawTime),
      prizes: prizes.map((p) => ({ labelFr: p.labelFr, labelEn: p.labelEn.trim() || null })),
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key =
          i.path[0] === 'prizes' && i.path.length > 1
            ? `prize.${String(i.path[1])}`
            : String(i.path[0] ?? '');
        errs[key] ??= i.message;
      }
      return setErrors(errs);
    }
    setErrors({});
    setBusy(true);
    try {
      await onSubmit(parsed.data);
    } catch (e) {
      setFormError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardBody>
        <form
          noValidate
          className="grid gap-5 lg:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={t('ev.form.titleFr')} error={errors.titleFr} required>
            <Input
              value={v.titleFr}
              maxLength={120}
              onChange={(e) => set('titleFr', e.target.value)}
            />
          </Field>
          <Field
            label={`${t('ev.form.titleEn')} (${t('common.optional')})`}
            help={t('ev.form.enHelp')}
          >
            <Input
              value={v.titleEn}
              maxLength={120}
              onChange={(e) => set('titleEn', e.target.value)}
            />
          </Field>
          <Field label={`${t('ev.form.descriptionFr')} (${t('common.optional')})`}>
            <Textarea
              rows={3}
              maxLength={2000}
              value={v.descriptionFr}
              onChange={(e) => set('descriptionFr', e.target.value)}
            />
          </Field>
          <Field label={`${t('ev.form.descriptionEn')} (${t('common.optional')})`}>
            <Textarea
              rows={3}
              maxLength={2000}
              value={v.descriptionEn}
              onChange={(e) => set('descriptionEn', e.target.value)}
            />
          </Field>
          {MULTI_ENTITY && (
            <>
              <Field
                label={t('tb.form.entity')}
                help={entityLocked ? t('tb.form.entityLocked') : t('ev.form.entityHelp')}
              >
                <Select
                  value={entity}
                  disabled={entityLocked}
                  onChange={(e) => setEntity(e.target.value as Entity | '')}
                >
                  <option value="">{t('ev.entity.all')}</option>
                  {ENTITIES.map((en) => (
                    <option key={en} value={en}>
                      {t(`entity.${en}` as MessageKey)}
                    </option>
                  ))}
                </Select>
              </Field>
              <div />
            </>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('tb.form.closeDate')} error={errors.entriesCloseAt} required>
              <Input
                type="date"
                value={v.closeDate}
                onChange={(e) => set('closeDate', e.target.value)}
              />
            </Field>
            <Field
              label={t('ev.form.closesTime')}
              help={t('ev.form.zone', { zone: zoneOf(entity) })}
            >
              <Input
                type="time"
                value={v.closeTime}
                onChange={(e) => set('closeTime', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('tb.form.drawDate')} error={errors.drawAt} required>
              <Input
                type="date"
                value={v.drawDate}
                onChange={(e) => set('drawDate', e.target.value)}
              />
            </Field>
            <Field label={t('tb.form.drawTime')}>
              <Input
                type="time"
                value={v.drawTime}
                onChange={(e) => set('drawTime', e.target.value)}
              />
            </Field>
          </div>

          <fieldset className="flex flex-col gap-3 lg:col-span-2">
            <legend className="mb-1 text-sm font-medium text-ink">{t('tb.form.prizes')}</legend>
            <p className="text-xs text-muted">{t('tb.form.prizesHelp')}</p>
            {prizes.map((p, i) => (
              <div key={p.key} className="flex flex-wrap items-end gap-2">
                <span className="mb-3 w-8 text-sm font-semibold text-muted">{i + 1}.</span>
                <Field
                  label={t('tb.form.prizeFr', { n: i + 1 })}
                  error={errors[`prize.${i}`]}
                  className="min-w-56 flex-1"
                >
                  <Input
                    value={p.labelFr}
                    maxLength={160}
                    onChange={(e) =>
                      setPrizes((rows) =>
                        rows.map((r) => (r.key === p.key ? { ...r, labelFr: e.target.value } : r)),
                      )
                    }
                  />
                </Field>
                <Field label={t('tb.form.prizeEn', { n: i + 1 })} className="min-w-56 flex-1">
                  <Input
                    value={p.labelEn}
                    maxLength={160}
                    onChange={(e) =>
                      setPrizes((rows) =>
                        rows.map((r) => (r.key === p.key ? { ...r, labelEn: e.target.value } : r)),
                      )
                    }
                  />
                </Field>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('tb.form.up', { n: i + 1 })}
                  disabled={i === 0}
                  onClick={() => movePrize(i, -1)}
                >
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('tb.form.down', { n: i + 1 })}
                  disabled={i === prizes.length - 1}
                  onClick={() => movePrize(i, 1)}
                >
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('tb.form.remove', { n: i + 1 })}
                  disabled={prizes.length === 1}
                  onClick={() => setPrizes((rows) => rows.filter((r) => r.key !== p.key))}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            {errors.prizes && <p className="text-xs font-medium text-danger">{errors.prizes}</p>}
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={prizes.length >= 50}
                onClick={() =>
                  setPrizes((rows) => [
                    ...rows,
                    { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, labelFr: '', labelEn: '' },
                  ])
                }
              >
                <Plus className="size-4" aria-hidden />
                {t('tb.form.addPrize')}
              </Button>
            </div>
          </fieldset>

          <div className="flex flex-col gap-2 lg:col-span-2">
            <FormError message={formError} />
            <div>
              <Button type="submit" loading={busy}>
                {submitLabel}
              </Button>
            </div>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
