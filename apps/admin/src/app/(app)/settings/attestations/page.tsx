'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ACTIVE_ENTITIES, attestationSettingsSchema, type Entity } from '@wirky/shared';
import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { client, errorMessage, fieldErrors, unwrap } from '@/lib/api';

type Settings = Awaited<ReturnType<typeof loadSettings>>[number];
const FIELDS = [
  'legalName',
  'address',
  'city',
  'registration',
  'signatoryName',
  'signatoryTitle',
] as const;
type FieldName = (typeof FIELDS)[number];

function loadSettings() {
  return unwrap(client.GET('/api/v1/admin/attestation-settings'));
}

/** V1 step 2 · legal details printed on attestations, per WIRKY entity. */
export default function AttestationsPage() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: ['attestation-settings'], queryFn: loadSettings });
  return (
    <div>
      <PageHeader title={t('att.title')} subtitle={t('att.subtitle')} />
      <div
        role="note"
        className="mb-6 flex max-w-3xl gap-3 rounded-xl border border-accent bg-accent-soft p-4 text-sm"
      >
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-text" aria-hidden />
        <p>{t('att.warning')}</p>
      </div>
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {q.data && (
        <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
          {ACTIVE_ENTITIES.map((entity) => (
            <EntityForm
              key={entity}
              entity={entity}
              initial={q.data.find((s) => s.entity === entity) ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function EntityForm({ entity, initial }: { entity: Entity; initial: Settings | null }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<FieldName, string>>(
    () =>
      Object.fromEntries(FIELDS.map((f) => [f, initial?.[f] ?? ''])) as Record<FieldName, string>,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const labels: Record<FieldName, string> = {
    legalName: t('att.legalName'),
    address: t('att.address'),
    city: t('att.city'),
    registration: t('att.registration'),
    signatoryName: t('att.signatoryName'),
    signatoryTitle: t('att.signatoryTitle'),
  };

  async function save() {
    setSaved(false);
    setError(null);
    const parsed = attestationSettingsSchema.safeParse({
      ...values,
      registration: values.registration.trim() || null,
    });
    if (!parsed.success) {
      const out: Record<string, string> = {};
      for (const i of parsed.error.issues) out[String(i.path[0])] ??= t('common.required');
      return setErrors(out);
    }
    setErrors({});
    setSaving(true);
    try {
      await unwrap(
        client.PUT('/api/v1/admin/attestation-settings/{entity}', {
          params: { path: { entity } },
          body: parsed.data,
        }),
      );
      await qc.invalidateQueries({ queryKey: ['attestation-settings'] });
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
      setErrors(fieldErrors(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={t(`entity.${entity}` as never)}
        subtitle={initial ? undefined : t('att.notSet')}
      />
      <CardBody>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {FIELDS.map((f) => (
            <Field key={f} label={labels[f]} error={errors[f]} required={f !== 'registration'}>
              <Input
                value={values[f]}
                maxLength={f === 'address' ? 300 : 200}
                onChange={(e) => setValues((v) => ({ ...v, [f]: e.target.value }))}
              />
            </Field>
          ))}
          <FormError message={error} />
          <FormSuccess message={saved ? t('att.saved') : null} />
          <div>
            <Button type="submit" loading={saving}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
