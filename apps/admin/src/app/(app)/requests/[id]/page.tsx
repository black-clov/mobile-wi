'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Download, Paperclip, Send } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { BackLink } from '@/components/back-link';
import { ErrorState, Loading, PageHeader } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { Dialog } from '@/components/ui/dialog';
import { Field, FormError, FormSuccess } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { useI18n, type MessageKey } from '@/i18n';
import { client, errorMessage, unwrap, uploadFile } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { REQUEST_STATUS_TONE, requestKey, requestsKey } from '@/lib/requests';

type Detail = Awaited<ReturnType<typeof loadRequest>>;

function loadRequest(id: string) {
  return unwrap(client.GET('/api/v1/admin/requests/{id}', { params: { path: { id } } }));
}

/** V1 step 2 · one request: step tracker, history and the actions of the person handling it. */
export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useI18n();
  const q = useQuery({ queryKey: requestKey(id), queryFn: () => loadRequest(id) });

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const r = q.data;

  return (
    <div>
      <PageHeader
        back={<BackLink href="/requests" label={t('req.back')} />}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {r.type.label}
            <Badge tone={REQUEST_STATUS_TONE[r.status]}>{t(`req.status.${r.status}`)}</Badge>
          </span>
        }
        subtitle={
          <>
            {r.reference} · {t(`req.cat.${r.type.category}`)} ·{' '}
            <Link
              href={`/people/${r.person.id}`}
              className="font-semibold text-ink underline underline-offset-2"
            >
              {r.person.name}
            </Link>
            {r.closedAt && <> · {t('req.closedOn', { date: fmtDate(r.closedAt, locale) })}</>}
          </>
        }
        actions={r.hasDocument ? <DownloadButton id={r.id} /> : null}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title={t('req.tracking')} />
            <CardBody>
              <StepTracker steps={r.steps} step={r.step} status={r.status} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t('req.info')} />
            <CardBody>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                {r.date && <Info label={t('req.date')}>{fmtDate(r.date, locale)}</Info>}
                <Info label={t('req.docLocale')}>{t(`req.lang.${r.docLocale}`)}</Info>
                <Info label={t('req.col.assignee')}>
                  {r.assignee?.name ?? <span className="text-muted">{t('req.unassigned')}</span>}
                </Info>
                <Info label={t('req.col.created')}>{fmtDateTime(r.createdAt, locale)}</Info>
                {r.details && (
                  <Info label={t('req.details')} className="sm:col-span-2">
                    <span className="whitespace-pre-wrap">{r.details}</span>
                  </Info>
                )}
              </dl>
            </CardBody>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          {r.status === 'open' && <Actions r={r} />}
          <Card>
            <CardHeader title={t('req.timeline')} />
            <CardBody>
              <Timeline r={r} />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Info({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}

/** Vertical tracker: done steps (navy check), the current step (yellow), later steps (grey). */
function StepTracker({
  steps,
  step,
  status,
}: {
  steps: string[];
  step: number;
  status: Detail['status'];
}) {
  const { t } = useI18n();
  const closedOther = status === 'rejected' || status === 'cancelled';
  return (
    <ol className="flex flex-col">
      {steps.map((label, i) => {
        const done = status === 'done' ? true : i < step;
        const current = status === 'open' && i === step;
        const last = i === steps.length - 1;
        return (
          <li key={i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-full border-2 text-xs font-bold',
                  done && 'border-navy bg-navy text-white',
                  current && 'border-accent bg-accent text-ink',
                  !done && !current && 'border-line bg-surface text-muted',
                )}
                aria-hidden
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              {!last && <span className={cn('my-1 w-0.5 flex-1', done ? 'bg-navy' : 'bg-line')} />}
            </div>
            <div className={cn('pb-5 pt-1 text-sm', last && 'pb-0')}>
              <span className={cn(current || done ? 'font-semibold text-ink' : 'text-muted')}>
                {label}
              </span>
              <span className="sr-only">
                {' '}
                ({done ? t('req.status.done') : current ? t('req.status.open') : '—'})
              </span>
            </div>
          </li>
        );
      })}
      {closedOther && (
        <li className="mt-2">
          <Badge tone={REQUEST_STATUS_TONE[status]}>{t(`req.status.${status}`)}</Badge>
        </li>
      )}
    </ol>
  );
}

function Timeline({ r }: { r: Detail }) {
  const { t, locale } = useI18n();
  const events = [...r.events].reverse();
  return (
    <ol className="flex flex-col gap-4">
      {events.map((e) => {
        const name = e.actor?.name ?? t('req.system');
        const isMissing = !e.actor && e.kind === 'comment';
        const text = isMissing
          ? t('req.missingNote', { note: e.note ?? '' })
          : t(`req.ev.${e.kind}` as MessageKey, {
              name,
              step: e.step != null ? (r.steps[e.step] ?? '') : '',
              note: e.note ?? '',
            });
        const showNote = !isMissing && e.note && e.kind !== 'assigned';
        return (
          <li key={e.id} className="border-l-2 border-line pl-4">
            <p className="text-sm">
              <span className="font-medium">{text}</span>
              <span className="ml-2 text-xs text-muted">{fmtDateTime(e.createdAt, locale)}</span>
            </p>
            {showNote && (
              <p className="mt-1 whitespace-pre-wrap rounded-xl bg-bg px-3 py-2 text-sm">
                {e.note}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function DownloadButton({ id }: { id: string }) {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setError(null);
    // Open synchronously (popup blockers), then point the tab at the short-lived URL.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const { url } = await unwrap(
        client.GET('/api/v1/admin/requests/{id}/document', { params: { path: { id } } }),
      );
      if (win) win.location.href = url;
      else window.location.assign(url);
    } catch (e) {
      win?.close();
      setError(errorMessage(e, t('common.error')));
    }
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" onClick={() => void open()}>
        <Download className="size-4" aria-hidden />
        {t('req.download')}
      </Button>
      <FormError message={error} />
    </div>
  );
}

function Actions({ r }: { r: Detail }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { user } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [comment, setComment] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const next = r.steps[r.step + 1];
  const isLast = r.step + 1 >= r.steps.length - 1;

  async function run(key: string, fn: () => Promise<Detail>, ok?: string) {
    setBusy(key);
    setError(null);
    setSuccess(null);
    try {
      const updated = await fn();
      qc.setQueryData(requestKey(r.id), updated);
      await qc.invalidateQueries({ queryKey: requestsKey });
      if (ok) setSuccess(ok);
      return true;
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
      return false;
    } finally {
      setBusy(null);
    }
  }
  const path = { params: { path: { id: r.id } } };

  return (
    <Card>
      <CardHeader title={t('req.actions')} />
      <CardBody className="flex flex-col gap-5">
        {r.attestationGaps.length > 0 && (
          <div
            role="status"
            className="flex gap-3 rounded-xl border border-accent bg-accent-soft p-4 text-sm"
          >
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent-text" aria-hidden />
            <div>
              <p className="font-semibold">{t('req.gapsTitle')}</p>
              <ul className="mt-1 list-disc pl-5">
                {r.attestationGaps.map((g) => (
                  <li key={g}>{t(`req.gap.${g}` as MessageKey)}</li>
                ))}
              </ul>
              <Link
                href={`/people/${r.person.id}`}
                className="mt-2 inline-block font-semibold underline underline-offset-2"
              >
                {t('req.openPerson')}
              </Link>
            </div>
          </div>
        )}

        {next && (
          <div className="flex flex-col gap-3">
            <Field label={`${t('req.note')} (${t('common.optional')})`}>
              <Input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                loading={busy === 'advance'}
                onClick={() =>
                  void run('advance', () =>
                    unwrap(
                      client.POST('/api/v1/admin/requests/{id}/advance', {
                        ...path,
                        body: note.trim() ? { note: note.trim() } : {},
                      }),
                    ),
                  ).then((ok) => ok && setNote(''))
                }
              >
                {isLast ? t('req.finish', { step: next }) : t('req.next', { step: next })}
              </Button>
              {r.assignee?.userId !== user?.id && (
                <Button
                  variant="secondary"
                  loading={busy === 'assign'}
                  onClick={() =>
                    void run('assign', () =>
                      unwrap(
                        client.POST('/api/v1/admin/requests/{id}/assign', {
                          ...path,
                          body: { assigneeId: user?.id ?? null },
                        }),
                      ),
                    )
                  }
                >
                  {t('req.assignMe')}
                </Button>
              )}
              <Button variant="ghost" onClick={() => setRejecting(true)}>
                {t('req.reject')}
              </Button>
            </div>
          </div>
        )}

        <GenerateButton r={r} busy={busy} run={run} />

        <div className="flex flex-col gap-2">
          <Field label={t('req.attach')} help={t('req.attachHelp')}>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="text-sm file:mr-3 file:min-h-10 file:rounded-lg file:border-0 file:bg-neutral-soft file:px-3 file:font-semibold"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                void run(
                  'attach',
                  async () => {
                    const fileId = await uploadFile(f);
                    return unwrap(
                      client.POST('/api/v1/admin/requests/{id}/document', {
                        ...path,
                        body: { fileId },
                      }),
                    );
                  },
                  t('req.attached'),
                ).then(() => {
                  if (fileRef.current) fileRef.current.value = '';
                });
              }}
            />
          </Field>
          {busy === 'attach' && (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Paperclip className="size-4" aria-hidden />
              {t('common.loading')}
            </p>
          )}
        </div>

        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const body = comment.trim();
            if (!body) return;
            void run('comment', () =>
              unwrap(
                client.POST('/api/v1/admin/requests/{id}/comments', { ...path, body: { body } }),
              ),
            ).then((ok) => ok && setComment(''));
          }}
        >
          <Field label={t('req.comment')}>
            <Textarea
              rows={3}
              value={comment}
              maxLength={2000}
              placeholder={t('req.commentPlaceholder')}
              onChange={(e) => setComment(e.target.value)}
            />
          </Field>
          <div>
            <Button
              type="submit"
              variant="navy"
              loading={busy === 'comment'}
              disabled={!comment.trim()}
            >
              <Send className="size-4" aria-hidden />
              {t('req.send')}
            </Button>
          </div>
        </form>

        <FormError message={error} />
        <FormSuccess message={success} />
      </CardBody>

      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title={t('req.rejectTitle')}
        closeLabel={t('common.close')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              disabled={!reason.trim()}
              loading={busy === 'reject'}
              onClick={() =>
                void run('reject', () =>
                  unwrap(
                    client.POST('/api/v1/admin/requests/{id}/reject', {
                      ...path,
                      body: { reason: reason.trim() },
                    }),
                  ),
                ).then((ok) => {
                  if (ok) {
                    setRejecting(false);
                    setReason('');
                  }
                })
              }
            >
              {t('req.reject')}
            </Button>
          </>
        }
      >
        <Field label={t('req.reason')} required>
          <Textarea
            rows={4}
            value={reason}
            maxLength={2000}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </Dialog>
    </Card>
  );
}

/** For instant-document types (attestation de travail): issue the PDF once the record is complete. */
function GenerateButton({
  r,
  busy,
  run,
}: {
  r: Detail;
  busy: string | null;
  run: (key: string, fn: () => Promise<Detail>) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const types = useQuery({
    queryKey: ['request-types'],
    queryFn: () => unwrap(client.GET('/api/v1/admin/request-types')),
    staleTime: 60_000,
  });
  const instant = types.data?.find((x) => x.id === r.type.id)?.instantDocument;
  if (!instant) return null;
  return (
    <div>
      <Button
        variant="navy"
        loading={busy === 'generate'}
        disabled={r.attestationGaps.length > 0}
        onClick={() =>
          void run('generate', () =>
            unwrap(
              client.POST('/api/v1/admin/requests/{id}/generate', {
                params: { path: { id: r.id } },
              }),
            ),
          )
        }
      >
        {t('req.generate')}
      </Button>
    </div>
  );
}
