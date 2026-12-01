'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { REQUEST_CATEGORIES } from '@wirky/shared';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useI18n } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';

type RequestTypeRow = Awaited<ReturnType<typeof loadTypes>>[number];
type Flag = 'active' | 'popular' | 'instantDocument';

function loadTypes() {
  return unwrap(client.GET('/api/v1/admin/request-types'));
}

/** V1 step 2 · what collaborators can ask for, by area (HR and super admins). */
export default function RequestTypesPage() {
  const { t } = useI18n();
  const can = useCan();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['request-types'], queryFn: loadTypes });
  const [editing, setEditing] = useState<RequestTypeRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = can('requests.settings');

  async function toggle(row: RequestTypeRow, flag: Flag) {
    setError(null);
    try {
      await unwrap(
        client.PATCH('/api/v1/admin/request-types/{id}', {
          params: { path: { id: row.id } },
          body: { [flag]: !row[flag] },
        }),
      );
      await qc.invalidateQueries({ queryKey: ['request-types'] });
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    }
  }

  return (
    <div>
      <PageHeader title={t('rt.title')} subtitle={t('rt.subtitle')} />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      <FormError message={error} />
      {q.data && (
        <div className="flex flex-col gap-6">
          {REQUEST_CATEGORIES.map((cat) => {
            const rows = q.data.filter((r) => r.category === cat);
            if (rows.length === 0) return null;
            return (
              <Card key={cat} className="overflow-x-auto">
                <CardHeader title={t(`req.cat.${cat}`)} />
                <Table>
                  <thead>
                    <Tr>
                      <Th>{t('req.col.request')}</Th>
                      <Th>{t('rt.steps')}</Th>
                      <Th>{t('rt.handler')}</Th>
                      <Th className="text-center">{t('rt.active')}</Th>
                      <Th className="text-center">{t('rt.popular')}</Th>
                      <Th className="text-center">{t('rt.instant')}</Th>
                      {editable && <Th className="sr-only">{t('common.actions')}</Th>}
                    </Tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <Tr key={r.id} className={r.active ? undefined : 'opacity-60'}>
                        <Td>
                          <span className="block font-semibold">{r.labelFr}</span>
                          <span className="block text-xs text-muted">{r.labelEn}</span>
                          {r.description && (
                            <span className="mt-1 block text-xs text-muted">{r.description}</span>
                          )}
                        </Td>
                        <Td className="text-xs text-muted">{r.steps.join(' → ')}</Td>
                        <Td className="text-sm">{t(`role.${r.handlerRole}` as never)}</Td>
                        {(['active', 'popular', 'instantDocument'] as const).map((flag) => (
                          <Td key={flag} className="text-center">
                            <input
                              type="checkbox"
                              className="size-4 accent-[#fdbb30]"
                              checked={r[flag]}
                              disabled={!editable}
                              aria-label={`${t(
                                flag === 'active'
                                  ? 'rt.active'
                                  : flag === 'popular'
                                    ? 'rt.popular'
                                    : 'rt.instant',
                              )} · ${r.labelFr}`}
                              onChange={() => void toggle(r, flag)}
                            />
                          </Td>
                        ))}
                        {editable && (
                          <Td className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditing(r)}
                              aria-label={t('rt.editTitle', { label: r.labelFr })}
                            >
                              <Pencil className="size-4" aria-hidden />
                              {t('common.edit')}
                            </Button>
                          </Td>
                        )}
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </Card>
            );
          })}
        </div>
      )}
      {editing && <EditDialog row={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditDialog({ row, onClose }: { row: RequestTypeRow; onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [labelFr, setLabelFr] = useState(row.labelFr);
  const [labelEn, setLabelEn] = useState(row.labelEn);
  const [descFr, setDescFr] = useState(row.descriptionFr ?? '');
  const [descEn, setDescEn] = useState(row.descriptionEn ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await unwrap(
        client.PATCH('/api/v1/admin/request-types/{id}', {
          params: { path: { id: row.id } },
          body: {
            labelFr: labelFr.trim(),
            labelEn: labelEn.trim(),
            descriptionFr: descFr.trim() || null,
            descriptionEn: descEn.trim() || null,
          },
        }),
      );
      await qc.invalidateQueries({ queryKey: ['request-types'] });
      onClose();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('rt.editTitle', { label: row.labelFr })}
      closeLabel={t('common.close')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={saving}
            disabled={!labelFr.trim() || !labelEn.trim()}
            onClick={() => void save()}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('rt.labelFr')} required>
          <Input value={labelFr} maxLength={120} onChange={(e) => setLabelFr(e.target.value)} />
        </Field>
        <Field label={t('rt.labelEn')} required>
          <Input value={labelEn} maxLength={120} onChange={(e) => setLabelEn(e.target.value)} />
        </Field>
        <Field label={t('rt.descFr')}>
          <Textarea
            rows={2}
            value={descFr}
            maxLength={300}
            onChange={(e) => setDescFr(e.target.value)}
          />
        </Field>
        <Field label={t('rt.descEn')}>
          <Textarea
            rows={2}
            value={descEn}
            maxLength={300}
            onChange={(e) => setDescEn(e.target.value)}
          />
        </Field>
        <FormError message={error} />
      </div>
    </Dialog>
  );
}
