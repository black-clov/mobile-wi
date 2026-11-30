'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BackLink } from '@/components/back-link';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { FormError } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { fmtMessageTime } from '@/lib/format';
import { inboxQueryKey } from '@/lib/messages';

const MAX = 2000;

/** HR messaging · one private thread between a person and HR. Opening it marks it read. */
export default function ThreadPage() {
  const { t, locale } = useI18n();
  const { personId } = useParams<{ personId: string }>();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLElement>(null);

  const q = useQuery({
    queryKey: ['conversation', personId],
    queryFn: () =>
      unwrap(
        client.GET('/api/v1/admin/conversations/{personId}', { params: { path: { personId } } }),
      ),
    refetchInterval: 5_000,
  });

  // On open and on each new message: scroll down, and refresh the inbox and the navigation
  // badge (reading the thread marks it read).
  const count = q.data?.messages.length;
  useEffect(() => {
    if (count === undefined) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    void qc.invalidateQueries({ queryKey: inboxQueryKey });
  }, [count, qc]);

  const send = useMutation({
    mutationFn: (body: string) =>
      unwrap(
        client.POST('/api/v1/admin/conversations/{personId}/messages', {
          params: { path: { personId } },
          body: { body },
        }),
      ),
    onSuccess: () => {
      setText('');
      void qc.invalidateQueries({ queryKey: ['conversation', personId] });
      void qc.invalidateQueries({ queryKey: inboxQueryKey });
    },
  });

  const submit = () => {
    const body = text.trim();
    if (!body || send.isPending) return;
    send.mutate(body);
  };

  const back = <BackLink href="/messages" label={t('msg.back')} />;
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data)
    return (
      <div>
        {back}
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      </div>
    );

  const { person, contact, messages } = q.data;
  return (
    <div className="max-w-3xl">
      <PageHeader
        back={back}
        title={person.name}
        subtitle={[
          person.jobTitle,
          contact ? t('msg.contact', { name: contact.name }) : t('msg.noContact'),
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <Link
            href={`/people/${person.id}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-accent bg-surface px-4 text-sm font-semibold text-accent-text hover:bg-accent-soft"
          >
            <UserRound className="size-4" aria-hidden />
            {t('msg.viewPerson')}
          </Link>
        }
      />
      <Card>
        <CardBody className="flex flex-col gap-4">
          <section
            ref={listRef}
            aria-label={t('msg.list')}
            aria-live="polite"
            className="flex max-h-[60vh] min-h-48 flex-col gap-3 overflow-y-auto pr-1"
          >
            {messages.length === 0 && <Empty>{t('msg.threadEmpty')}</Empty>}
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  'flex max-w-[80%] flex-col gap-1',
                  m.fromStaff ? 'self-end items-end' : 'self-start items-start',
                )}
              >
                <p className="text-xs text-muted">
                  <span className="font-semibold text-ink">{m.author.name}</span> ·{' '}
                  <time dateTime={m.createdAt}>{fmtMessageTime(m.createdAt, locale)}</time>
                </p>
                <p
                  className={cn(
                    'whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm',
                    m.fromStaff
                      ? 'rounded-ee-sm bg-navy text-white'
                      : 'rounded-es-sm border border-line bg-bg text-ink',
                  )}
                >
                  {m.body}
                </p>
              </div>
            ))}
          </section>
          <form
            noValidate
            className="flex flex-col gap-2 border-t border-line pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor="message" className="sr-only">
              {t('msg.label')}
            </label>
            <Textarea
              id="message"
              rows={3}
              maxLength={MAX}
              value={text}
              placeholder={t('msg.placeholder')}
              aria-describedby="message-hint"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id="message-hint" className="text-xs text-muted">
                {t('msg.hint')}
              </p>
              <Button type="submit" loading={send.isPending} disabled={!text.trim()}>
                <Send className="size-4" aria-hidden />
                {t('msg.send')}
              </Button>
            </div>
            <FormError message={send.error ? errorMessage(send.error, t('common.error')) : null} />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
