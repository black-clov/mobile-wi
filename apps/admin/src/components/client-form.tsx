'use client';

import { clientSchema } from '@wirky/shared';
import { useT } from '@/i18n';
import { orNull, useZodForm } from '@/lib/use-form';
import { Button } from './ui/button';
import { Field, FormError } from './ui/field';
import { Input, Textarea } from './ui/input';

type ClientInput = {
  name: string;
  legalName: string | null;
  country: string;
  billingEmail: string | null;
  notes: string | null;
};

export function ClientForm({
  initial,
  onSave,
  onCancel,
  submitLabel,
}: {
  initial?: Partial<ClientInput>;
  onSave: (data: unknown) => Promise<void>;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const t = useT();
  const form = useZodForm(clientSchema, {
    name: initial?.name ?? '',
    legalName: initial?.legalName ?? '',
    country: initial?.country ?? 'MA',
    billingEmail: initial?.billingEmail ?? '',
    notes: initial?.notes ?? '',
  });
  const v = form.values;
  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        void form.submit(onSave, t('common.error'), (x) => ({
          ...x,
          legalName: orNull(x.legalName),
          billingEmail: orNull(x.billingEmail),
          notes: orNull(x.notes),
        }));
      }}
    >
      <Field label={t('common.name')} error={form.errors.name} required>
        <Input value={v.name} onChange={(e) => form.set('name', e.target.value)} />
      </Field>
      <Field label={t('clients.legalName')} error={form.errors.legalName}>
        <Input value={v.legalName} onChange={(e) => form.set('legalName', e.target.value)} />
      </Field>
      <Field
        label={t('common.country')}
        help={t('clients.countryHelp')}
        error={form.errors.country}
        required
      >
        <Input
          value={v.country}
          maxLength={2}
          onChange={(e) => form.set('country', e.target.value.toUpperCase())}
        />
      </Field>
      <Field label={t('clients.billingEmail')} error={form.errors.billingEmail}>
        <Input
          type="email"
          value={v.billingEmail}
          onChange={(e) => form.set('billingEmail', e.target.value)}
        />
      </Field>
      <Field label={t('common.notes')} error={form.errors.notes} className="sm:col-span-2">
        <Textarea value={v.notes} onChange={(e) => form.set('notes', e.target.value)} />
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
