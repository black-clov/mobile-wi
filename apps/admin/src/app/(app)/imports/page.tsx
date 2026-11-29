'use client';

import { Download, FileCheck2, Upload } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { Tabs } from '@/components/ui/tabs';
import { useT } from '@/i18n';
import { errorMessage, http, saveBlob } from '@/lib/api';
import type { ImportReport } from '@/lib/types';

type Kind = 'people' | 'clients' | 'assignments';

/** B9 / BO-02: CSV imports with a downloadable template and a row-level error report. */
export default function ImportsPage() {
  const t = useT();
  const [kind, setKind] = useState<Kind>('people');
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState<'check' | 'run' | 'template' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function template() {
    setBusy('template');
    setError(null);
    try {
      const text = await http<string>('GET', `/admin/imports/${kind}/template`);
      saveBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), `wirky-${kind}-template.csv`);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  }

  async function run(dryRun: boolean) {
    if (!csv) return;
    setBusy(dryRun ? 'check' : 'run');
    setError(null);
    try {
      setReport(
        await http<ImportReport>('POST', `/admin/imports/${kind}`, { body: { csv, dryRun } }),
      );
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('imp.title')} subtitle={t('imp.subtitle')} />
      <Card>
        <CardBody className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-sm font-medium">{t('imp.kind')}</p>
            <Tabs
              label={t('imp.kind')}
              value={kind}
              onChange={(k) => {
                setKind(k);
                setReport(null);
              }}
              items={(['people', 'clients', 'assignments'] as const).map((k) => ({
                value: k,
                label: t(`imp.kind.${k}`),
              }))}
            />
          </div>
          <div>
            <Button
              variant="secondary"
              onClick={() => void template()}
              loading={busy === 'template'}
            >
              <Download className="size-4" aria-hidden />
              {t('imp.template')}
            </Button>
          </div>
          <Field label={t('imp.file')} help={fileName || undefined}>
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setReport(null);
                setFileName(f?.name ?? '');
                setCsv(f ? await f.text() : null);
              }}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => void run(true)}
              loading={busy === 'check'}
              disabled={!csv}
            >
              <FileCheck2 className="size-4" aria-hidden />
              {t('imp.check')}
            </Button>
            <Button onClick={() => void run(false)} loading={busy === 'run'} disabled={!csv}>
              <Upload className="size-4" aria-hidden />
              {t('imp.run')}
            </Button>
          </div>
          <FormError message={error} />
        </CardBody>
      </Card>

      {report && (
        <Card>
          <CardHeader
            title={t('imp.report')}
            subtitle={`${t('imp.rows')}: ${report.totalRows} · ${t('imp.created')}: ${report.created} · ${t('imp.errors')}: ${report.errors.length}`}
          />
          <CardBody>
            {report.errors.length === 0 ? (
              <FormSuccess
                message={
                  report.dryRun
                    ? t('imp.dryRunOk', { rows: report.totalRows })
                    : t('imp.done', { created: report.created })
                }
              />
            ) : (
              <Table>
                <thead>
                  <Tr>
                    <Th>{t('imp.row')}</Th>
                    <Th>{t('imp.field')}</Th>
                    <Th>{t('imp.message')}</Th>
                  </Tr>
                </thead>
                <tbody>
                  {report.errors.map((e, i) => (
                    <Tr key={i}>
                      <Td className="tabular-nums">{e.row}</Td>
                      <Td className="font-mono text-xs">{e.field}</Td>
                      <Td className="text-danger">{e.message}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
