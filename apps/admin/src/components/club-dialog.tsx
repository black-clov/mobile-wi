'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CLUB_ICONS, clubInputSchema, ENTITIES, type ClubIcon, type Entity } from '@wirky/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useT, type MessageKey } from '@/i18n';
import { client, errorMessage, fieldErrors, unwrap } from '@/lib/api';
import { clubsKey, type AdminClub } from '@/lib/clubs';
import { MULTI_ENTITY } from '@/lib/entities';

/** Step 3 · HR creates or edits a club (name, icon, usual place, archived). */
export function ClubDialog({
  open,
  onClose,
  club,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  club?: AdminClub;
  onSaved?: (id: string) => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [v, setV] = useState({
    icon: (club?.icon ?? 'other') as ClubIcon,
    nameFr: club?.nameFr ?? '',
    nameEn: club?.nameEn ?? '',
    descriptionFr: club?.descriptionFr ?? '',
    descriptionEn: club?.descriptionEn ?? '',
    usualPlace: club?.usualPlace ?? '',
    entity: (club?.entity ?? '') as Entity | '',
    archived: club?.archived ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) =>
    setV((o) => ({ ...o, [k]: value }));

  async function save() {
    setFormError(null);
    const parsed = clubInputSchema.safeParse({
      ...v,
      nameEn: v.nameEn.trim() || null,
      descriptionFr: v.descriptionFr.trim() || null,
      descriptionEn: v.descriptionEn.trim() || null,
      usualPlace: v.usualPlace.trim() || null,
      entity: v.entity || null,
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const i of parsed.error.issues) errs[String(i.path[0] ?? '')] ??= i.message;
      return setErrors(errs);
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = club
        ? await unwrap(
            client.PUT('/api/v1/admin/clubs/{id}', {
              params: { path: { id: club.id } },
              body: parsed.data,
            }),
          )
        : await unwrap(client.POST('/api/v1/admin/clubs', { body: parsed.data }));
      await qc.invalidateQueries({ queryKey: clubsKey });
      onSaved?.(saved.id);
      onClose();
    } catch (e) {
      setFormError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={club ? t('cl.edit') : t('cl.new')}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label={t('cl.form.nameFr')} error={errors.nameFr} required>
          <Input value={v.nameFr} maxLength={80} onChange={(e) => set('nameFr', e.target.value)} />
        </Field>
        <Field
          label={`${t('cl.form.nameEn')} (${t('common.optional')})`}
          help={t('ev.form.enHelp')}
        >
          <Input value={v.nameEn} maxLength={80} onChange={(e) => set('nameEn', e.target.value)} />
        </Field>
        <Field label={t('cl.form.icon')}>
          <Select value={v.icon} onChange={(e) => set('icon', e.target.value as ClubIcon)}>
            {CLUB_ICONS.map((i) => (
              <option key={i} value={i}>
                {t(`cl.icon.${i}` as MessageKey)}
              </option>
            ))}
          </Select>
        </Field>
        {MULTI_ENTITY && (
          <Field label={t('ev.form.entity')} help={t('ev.form.entityHelp')}>
            <Select value={v.entity} onChange={(e) => set('entity', e.target.value as Entity | '')}>
              <option value="">{t('ev.entity.all')}</option>
              {ENTITIES.map((en) => (
                <option key={en} value={en}>
                  {t(`entity.${en}` as MessageKey)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={`${t('ev.form.descriptionFr')} (${t('common.optional')})`}>
          <Textarea
            rows={3}
            maxLength={500}
            value={v.descriptionFr}
            onChange={(e) => set('descriptionFr', e.target.value)}
          />
        </Field>
        <Field label={`${t('ev.form.descriptionEn')} (${t('common.optional')})`}>
          <Textarea
            rows={3}
            maxLength={500}
            value={v.descriptionEn}
            onChange={(e) => set('descriptionEn', e.target.value)}
          />
        </Field>
        <Field
          label={`${t('cl.form.usualPlace')} (${t('common.optional')})`}
          help={t('cl.form.usualPlaceHelp')}
        >
          <Input
            maxLength={120}
            value={v.usualPlace}
            onChange={(e) => set('usualPlace', e.target.value)}
          />
        </Field>
        {club && (
          <Checkbox
            label={t('cl.form.archived')}
            checked={v.archived}
            onChange={(c) => set('archived', c)}
          />
        )}
        <FormError message={formError} />
      </div>
    </Dialog>
  );
}
