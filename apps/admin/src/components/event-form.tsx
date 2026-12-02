'use client';

import {
  createEventSchema,
  ENTITIES,
  EVENT_CATEGORIES,
  instantToZoned,
  MAX_UPLOAD_BYTES,
  TIMEZONE_BY_ENTITY,
  zonedTimeToInstant,
  type CreateEventInput,
  type Entity,
  type EventCategory,
} from '@wirky/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useT, type MessageKey } from '@/i18n';
import { errorMessage, fieldErrors, uploadFile } from '@/lib/api';
import type { AdminEvent } from '@/lib/events';
import { MULTI_ENTITY } from '@/lib/entities';

const IMAGE_TYPES = ['image/jpeg', 'image/png'];
/** Events for every entity are typed in Casablanca time (head office). */
const DEFAULT_ZONE = TIMEZONE_BY_ENTITY.WIRKY_MA;

interface Values {
  category: EventCategory;
  titleFr: string;
  titleEn: string;
  descriptionFr: string;
  descriptionEn: string;
  entity: Entity | '';
  date: string;
  start: string;
  end: string;
  locationLabel: string;
  address: string;
  capacity: string;
  closeDate: string;
  closeTime: string;
  photoFileId: string | null;
  announce: boolean;
}

function initial(e?: AdminEvent): Values {
  if (!e)
    return {
      category: 'afterwork',
      titleFr: '',
      titleEn: '',
      descriptionFr: '',
      descriptionEn: '',
      entity: '',
      date: '',
      start: '18:30',
      end: '',
      locationLabel: '',
      address: '',
      capacity: '',
      closeDate: '',
      closeTime: '',
      photoFileId: null,
      announce: true,
    };
  const zone = e.entity ? TIMEZONE_BY_ENTITY[e.entity] : DEFAULT_ZONE;
  const start = instantToZoned(new Date(e.startsAt), zone);
  const close = e.registrationClosesAt
    ? instantToZoned(new Date(e.registrationClosesAt), zone)
    : null;
  return {
    category: e.category,
    titleFr: e.titleFr,
    titleEn: e.titleEn ?? '',
    descriptionFr: e.descriptionFr ?? '',
    descriptionEn: e.descriptionEn ?? '',
    entity: e.entity ?? '',
    date: start.date,
    start: start.time,
    end: e.endsAt ? instantToZoned(new Date(e.endsAt), zone).time : '',
    locationLabel: e.locationLabel,
    address: e.address ?? '',
    capacity: e.capacity ? String(e.capacity) : '',
    closeDate: close?.date ?? '',
    closeTime: close?.time ?? '',
    photoFileId: e.photoFileId,
    announce: false,
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Step 3 · HR creates or edits an event. Times are typed in the entity's time zone. */
export function EventForm({
  event,
  onSubmit,
  submitLabel,
}: {
  event?: AdminEvent;
  onSubmit: (data: CreateEventInput) => Promise<void>;
  submitLabel: string;
}) {
  const t = useT();
  const [v, setV] = useState<Values>(() => initial(event));
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Values>(k: K, value: Values[K]) =>
    setV((old) => ({ ...old, [k]: value }));
  const zone = v.entity ? TIMEZONE_BY_ENTITY[v.entity] : DEFAULT_ZONE;

  function toInput(): unknown {
    const at = (date: string, time: string) =>
      DATE.test(date) && TIME.test(time)
        ? zonedTimeToInstant(date, time, zone).toISOString()
        : date || time
          ? 'invalid'
          : null;
    return {
      category: v.category,
      titleFr: v.titleFr,
      titleEn: v.titleEn.trim() || null,
      descriptionFr: v.descriptionFr.trim() || null,
      descriptionEn: v.descriptionEn.trim() || null,
      entity: v.entity || null,
      startsAt: at(v.date, v.start) ?? '',
      endsAt: v.end ? at(v.date, v.end) : null,
      locationLabel: v.locationLabel,
      address: v.address.trim() || null,
      capacity: v.capacity.trim() ? Number(v.capacity) : null,
      registrationClosesAt: at(v.closeDate, v.closeTime || '23:59'),
      photoFileId: v.photoFileId,
      announce: v.announce,
    };
  }

  function pickPhoto(file: File | undefined) {
    setErrors((e) => ({ ...e, photoFileId: '' }));
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES)
      return setErrors((e) => ({ ...e, photoFileId: t('feed.form.photoInvalid') }));
    setPhoto(file);
  }

  async function submit() {
    setFormError(null);
    const raw = toInput() as Record<string, unknown>;
    if (!v.closeDate) raw.registrationClosesAt = null;
    const parsed = createEventSchema.safeParse(raw);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) errs[String(i.path[0] ?? '')] ??= i.message;
      return setErrors(errs);
    }
    setErrors({});
    setBusy(true);
    try {
      const data = parsed.data;
      if (photo) data.photoFileId = await uploadFile(photo);
      await onSubmit(data);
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
          <Field label={t('ev.form.category')} error={errors.category} required>
            <Select
              value={v.category}
              onChange={(e) => set('category', e.target.value as EventCategory)}
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`ev.cat.${c}` as MessageKey)}
                </option>
              ))}
            </Select>
          </Field>
          {MULTI_ENTITY && (
            <Field label={t('ev.form.entity')} error={errors.entity} help={t('ev.form.entityHelp')}>
              <Select
                value={v.entity}
                onChange={(e) => set('entity', e.target.value as Entity | '')}
              >
                <option value="">{t('ev.entity.all')}</option>
                {ENTITIES.map((en) => (
                  <option key={en} value={en}>
                    {t(`entity.${en}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label={t('ev.form.titleFr')} error={errors.titleFr} required>
            <Input
              value={v.titleFr}
              maxLength={120}
              onChange={(e) => set('titleFr', e.target.value)}
            />
          </Field>
          <Field
            label={`${t('ev.form.titleEn')} (${t('common.optional')})`}
            error={errors.titleEn}
            help={t('ev.form.enHelp')}
          >
            <Input
              value={v.titleEn}
              maxLength={120}
              onChange={(e) => set('titleEn', e.target.value)}
            />
          </Field>
          <Field
            label={`${t('ev.form.descriptionFr')} (${t('common.optional')})`}
            error={errors.descriptionFr}
          >
            <Textarea
              rows={4}
              maxLength={2000}
              value={v.descriptionFr}
              onChange={(e) => set('descriptionFr', e.target.value)}
            />
          </Field>
          <Field
            label={`${t('ev.form.descriptionEn')} (${t('common.optional')})`}
            error={errors.descriptionEn}
          >
            <Textarea
              rows={4}
              maxLength={2000}
              value={v.descriptionEn}
              onChange={(e) => set('descriptionEn', e.target.value)}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-3 lg:col-span-2">
            <Field label={t('ev.form.date')} error={errors.startsAt} required>
              <Input type="date" value={v.date} onChange={(e) => set('date', e.target.value)} />
            </Field>
            <Field label={t('ev.form.start')} required help={t('ev.form.zone', { zone })}>
              <Input type="time" value={v.start} onChange={(e) => set('start', e.target.value)} />
            </Field>
            <Field label={`${t('ev.form.end')} (${t('common.optional')})`} error={errors.endsAt}>
              <Input type="time" value={v.end} onChange={(e) => set('end', e.target.value)} />
            </Field>
          </div>

          <Field label={t('ev.form.place')} error={errors.locationLabel} required>
            <Input
              value={v.locationLabel}
              maxLength={120}
              onChange={(e) => set('locationLabel', e.target.value)}
            />
          </Field>
          <Field label={`${t('ev.form.address')} (${t('common.optional')})`} error={errors.address}>
            <Input
              value={v.address}
              maxLength={300}
              onChange={(e) => set('address', e.target.value)}
            />
          </Field>

          <Field
            label={`${t('ev.form.capacity')} (${t('common.optional')})`}
            error={errors.capacity}
            help={t('ev.form.capacityHelp')}
          >
            <Input
              type="number"
              min={1}
              inputMode="numeric"
              value={v.capacity}
              onChange={(e) => set('capacity', e.target.value)}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={`${t('ev.form.closes')} (${t('common.optional')})`}
              error={errors.registrationClosesAt}
              help={t('ev.form.closesHelp')}
            >
              <Input
                type="date"
                value={v.closeDate}
                onChange={(e) => set('closeDate', e.target.value)}
              />
            </Field>
            <Field label={t('ev.form.closesTime')}>
              <Input
                type="time"
                value={v.closeTime}
                onChange={(e) => set('closeTime', e.target.value)}
              />
            </Field>
          </div>

          <Field label={t('feed.form.photo')} error={errors.photoFileId} className="lg:col-span-2">
            <Input
              type="file"
              accept="image/jpeg,image/png"
              className="py-2"
              onChange={(e) => pickPhoto(e.target.files?.[0])}
            />
          </Field>

          {!event && (
            <div className="lg:col-span-2">
              <Checkbox
                label={t('ev.form.announce')}
                checked={v.announce}
                onChange={(c) => set('announce', c)}
              />
            </div>
          )}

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
