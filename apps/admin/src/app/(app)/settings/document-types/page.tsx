'use client';

import { useQueryClient } from '@tanstack/react-query';
import { documentTypeSchema, FILE_FORMATS, UPLOADERS } from '@wirky/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, FormError } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useT } from '@/i18n';
import { http } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useDocumentTypes } from '@/lib/lookups';
import type { DocumentType } from '@/lib/types';
import { useZodForm } from '@/lib/use-form';

function TypeDialog({ type, onClose }: { type: DocumentType | 'new'; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const existing = type === 'new' ? null : type;
  const form = useZodForm(documentTypeSchema, {
    code: existing?.code ?? '',
    labelFr: existing?.labelFr ?? '',
    labelEn: existing?.labelEn ?? '',
    required: existing?.required ?? true,
    uploader: existing?.uploader ?? ('person' as (typeof UPLOADERS)[number]),
    formats: existing?.formats ?? (['jpg', 'png', 'pdf'] as (typeof FILE_FORMATS)[number][]),
    hasExpiry: existing?.hasExpiry ?? false,
    isContract: existing?.isContract ?? false,
  });
  const v = form.values;
  const save = () =>
    form.submit(async (data) => {
      if (existing) await http('PATCH', `/admin/document-types/${existing.id}`, { body: data });
      else await http('POST', '/admin/document-types', { body: data });
      await qc.invalidateQueries({ queryKey: ['document-types'] });
      onClose();
    }, t('common.error'));
  return (
    <Dialog
      open
      onClose={onClose}
      closeLabel={t('common.close')}
      title={existing ? t('common.edit') : t('dt.new')}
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
        <Field label={t('dt.code')} error={form.errors.code} help="a-z, 0-9, _" required>
          <Input
            value={v.code}
            onChange={(e) => form.set('code', e.target.value)}
            disabled={!!existing}
          />
        </Field>
        <Field label={t('dt.labelFr')} error={form.errors.labelFr} required>
          <Input value={v.labelFr} onChange={(e) => form.set('labelFr', e.target.value)} />
        </Field>
        <Field label={t('dt.labelEn')} error={form.errors.labelEn} required>
          <Input value={v.labelEn} onChange={(e) => form.set('labelEn', e.target.value)} />
        </Field>
        <Field label={t('dt.uploader')}>
          <Select
            value={v.uploader}
            onChange={(e) => form.set('uploader', e.target.value as typeof v.uploader)}
          >
            {UPLOADERS.map((u) => (
              <option key={u} value={u}>
                {t(`uploader.${u}`)}
              </option>
            ))}
          </Select>
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">{t('dt.formats')}</legend>
          <div className="flex gap-4">
            {FILE_FORMATS.map((f) => (
              <Checkbox
                key={f}
                label={f.toUpperCase()}
                checked={v.formats.includes(f)}
                onChange={(on) =>
                  form.set('formats', on ? [...v.formats, f] : v.formats.filter((x) => x !== f))
                }
              />
            ))}
          </div>
          {form.errors.formats && (
            <p className="text-xs font-medium text-danger">{form.errors.formats}</p>
          )}
        </fieldset>
        <Checkbox
          label={t('dt.required')}
          checked={v.required}
          onChange={(c) => form.set('required', c)}
        />
        <Checkbox
          label={t('dt.hasExpiry')}
          checked={v.hasExpiry}
          onChange={(c) => form.set('hasExpiry', c)}
        />
        <Checkbox
          label={t('dt.isContract')}
          checked={v.isContract}
          onChange={(c) => form.set('isContract', c)}
        />
        <FormError message={form.formError} />
      </div>
    </Dialog>
  );
}

/** DO-01 / B7: document type settings. */
export default function DocumentTypesPage() {
  const t = useT();
  const can = useCan();
  const q = useDocumentTypes();
  const [editing, setEditing] = useState<DocumentType | 'new' | null>(null);
  const edit = can('documentTypes.edit');
  return (
    <div>
      <PageHeader
        title={t('dt.title')}
        actions={
          edit && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden />
              {t('dt.new')}
            </Button>
          )
        }
      />
      <Card>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <Table>
            <thead>
              <Tr>
                <Th>{t('dt.code')}</Th>
                <Th>{t('common.name')}</Th>
                <Th>{t('dt.uploader')}</Th>
                <Th>{t('dt.formats')}</Th>
                <Th>{t('common.details')}</Th>
                {edit && (
                  <Th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </Th>
                )}
              </Tr>
            </thead>
            <tbody>
              {q.data?.map((d) => (
                <Tr key={d.id}>
                  <Td className="font-mono text-xs">{d.code}</Td>
                  <Td>
                    <p className="font-medium">{d.labelFr}</p>
                    <p className="text-xs text-muted">{d.labelEn}</p>
                  </Td>
                  <Td>{t(`uploader.${d.uploader}`)}</Td>
                  <Td>{d.formats.join(', ').toUpperCase()}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {d.required && <Badge tone="warning">{t('dt.required')}</Badge>}
                      {d.hasExpiry && <Badge tone="info">{t('docs.expiresAt')}</Badge>}
                      {d.isContract && <Badge tone="success">{t('dt.isContract')}</Badge>}
                    </div>
                  </Td>
                  {edit && (
                    <Td className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditing(d)}
                        aria-label={`${t('common.edit')} ${d.labelEn}`}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                    </Td>
                  )}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <TypeDialog type={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
