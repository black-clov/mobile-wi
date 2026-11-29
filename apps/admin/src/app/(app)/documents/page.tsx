'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createColumnHelper } from '@tanstack/react-table';
import { Check, Paperclip, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DataTable } from '@/components/data-table';
import { DateText } from '@/components/format';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Tabs } from '@/components/ui/tabs';
import { useT } from '@/i18n';
import { client, errorMessage, openFile, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import type { DocumentView } from '@/lib/types';
import { useCursorList } from '@/lib/use-cursor-list';

type Tab = 'in_review' | 'rejected' | 'accepted' | 'pending';
const col = createColumnHelper<DocumentView>();

/** B7 / DO-04: HR review queue – accept (with expiry date when tracked) or reject with a reason. */
export default function DocumentsPage() {
  const t = useT();
  const can = useCan();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('in_review');
  const [review, setReview] = useState<{ doc: DocumentView; decision: 'accept' | 'reject' } | null>(
    null,
  );
  const [reason, setReason] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const list = useCursorList(['documents', tab], (cursor) =>
    unwrap(
      client.GET('/api/v1/admin/documents', {
        params: { query: { status: tab, cursor, limit: 50 } },
      }),
    ),
  );

  const decide = useMutation({
    mutationFn: () => {
      const { doc, decision } = review!;
      const body =
        decision === 'accept' ? { decision, expiresAt: expiresAt || null } : { decision, reason };
      return unwrap(
        client.POST('/api/v1/admin/documents/{id}/review', {
          params: { path: { id: doc.id } },
          body,
        }),
      );
    },
    onSuccess: () => {
      setNotice(review?.decision === 'accept' ? t('docs.accepted') : t('docs.rejected'));
      setReview(null);
      void qc.invalidateQueries({ queryKey: ['documents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  function open(doc: DocumentView, decision: 'accept' | 'reject') {
    decide.reset();
    setReason('');
    setExpiresAt(doc.expiresAt ?? '');
    setReview({ doc, decision });
  }

  const columns = [
    col.accessor('personName', {
      header: t('docs.person'),
      cell: (c) => (
        <Link href={`/people/${c.row.original.personId}`} className="font-semibold hover:underline">
          {c.getValue()}
        </Link>
      ),
    }),
    col.accessor('typeLabel', {
      header: t('docs.type'),
      cell: (c) => (
        <div>
          <p>{c.getValue()}</p>
          {c.row.original.rejectionReason && (
            <p className="text-xs text-danger">{c.row.original.rejectionReason}</p>
          )}
        </div>
      ),
    }),
    col.accessor('uploadedAt', {
      header: t('docs.uploadedAt'),
      cell: (c) => <DateText value={c.getValue()} withTime />,
    }),
    col.accessor('expiresAt', {
      header: t('docs.expiresAt'),
      cell: (c) => <DateText value={c.getValue()} />,
    }),
    col.accessor('scanStatus', {
      header: t('docs.scan'),
      cell: (c) => <StatusBadge kind="scan" value={c.getValue()} />,
    }),
    col.display({
      id: 'actions',
      header: () => <span className="sr-only">{t('common.actions')}</span>,
      cell: (c) => {
        const d = c.row.original;
        return (
          <div className="flex flex-wrap justify-end gap-1">
            {d.fileId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFileError(null);
                  openFile(d.fileId!).catch((e: unknown) =>
                    setFileError(errorMessage(e, t('common.error'))),
                  );
                }}
              >
                <Paperclip className="size-4" aria-hidden />
                {t('docs.openFile')}
              </Button>
            )}
            {tab === 'in_review' && can('documents.review') && (
              <>
                <Button size="sm" onClick={() => open(d, 'accept')}>
                  <Check className="size-4" aria-hidden />
                  {t('docs.accept')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => open(d, 'reject')}>
                  <X className="size-4" aria-hidden />
                  {t('docs.reject')}
                </Button>
              </>
            )}
          </div>
        );
      },
    }),
  ];

  return (
    <div>
      <PageHeader title={t('docs.title')} />
      <div className="mb-4">
        <Tabs
          label={t('common.status')}
          value={tab}
          onChange={setTab}
          items={(['in_review', 'rejected', 'accepted', 'pending'] as const).map((s) => ({
            value: s,
            label: t(`docStatus.${s}`),
          }))}
        />
      </div>
      <div className="mb-4 flex flex-col gap-2">
        <FormSuccess message={notice} />
        <FormError message={fileError} />
      </div>
      <Card>
        {list.isLoading ? (
          <Loading />
        ) : list.error ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : (
          <DataTable
            data={list.rows}
            columns={columns}
            getRowId={(r) => r.id}
            hasMore={list.hasMore}
            onLoadMore={list.loadMore}
            loadingMore={list.loadingMore}
          />
        )}
      </Card>

      <Dialog
        open={!!review}
        onClose={() => setReview(null)}
        closeLabel={t('common.close')}
        title={
          review
            ? `${review.decision === 'accept' ? t('docs.accept') : t('docs.reject')} · ${review.doc.typeLabel}`
            : ''
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setReview(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={review?.decision === 'reject' ? 'danger' : 'primary'}
              onClick={() => decide.mutate()}
              loading={decide.isPending}
              disabled={review?.decision === 'reject' && reason.trim().length < 3}
            >
              {review?.decision === 'accept' ? t('docs.accept') : t('docs.reject')}
            </Button>
          </>
        }
      >
        {review && (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              <strong>{review.doc.personName}</strong> · {review.doc.fileName}
            </p>
            {review.decision === 'reject' ? (
              <Field label={t('docs.rejectReason')} help={t('docs.rejectHelp')} required>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={1000}
                />
              </Field>
            ) : (
              review.doc.hasExpiry && (
                <Field label={t('docs.expiresAt')}>
                  <Input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                  />
                </Field>
              )
            )}
            <FormError
              message={decide.error ? errorMessage(decide.error, t('common.error')) : null}
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}
