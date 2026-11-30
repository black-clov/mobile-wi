'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff } from 'lucide-react';
import { useParams } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { FeedPost } from '@/components/feed-post';
import { DateText } from '@/components/format';
import { Empty, ErrorState, Loading } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { cn } from '@/components/ui/cn';
import { FormError } from '@/components/ui/field';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { initials } from '@/lib/format';

/** One post with its comments; HR can hide or restore the post and each comment. */
export default function FeedPostPage() {
  const t = useT();
  const can = useCan();
  const qc = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const q = useQuery({
    queryKey: ['feed', 'post', id],
    queryFn: () => unwrap(client.GET('/api/v1/feed/{id}', { params: { path: { id } } })),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['feed'] });
  const togglePost = useMutation({
    mutationFn: (hidden: boolean) =>
      unwrap(
        client.PATCH('/api/v1/admin/posts/{id}', { params: { path: { id } }, body: { hidden } }),
      ),
    onSuccess: refresh,
  });
  const toggleComment = useMutation({
    mutationFn: (p: { id: string; hidden: boolean }) =>
      unwrap(
        client.PATCH('/api/v1/admin/comments/{id}', {
          params: { path: { id: p.id } },
          body: { hidden: p.hidden },
        }),
      ),
    onSuccess: refresh,
  });
  const moderator = can('feed.manage');
  const error = togglePost.error ?? toggleComment.error;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/feed" label={t('feed.title')} />
      {q.isLoading && <Loading />}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      <FormError message={error ? errorMessage(error, t('common.error')) : null} />
      {q.data && (
        <>
          <FeedPost
            post={q.data}
            link={false}
            canModerate={moderator}
            toggling={togglePost.isPending}
            onToggleHidden={() => togglePost.mutate(!q.data.hidden)}
          />
          <Card>
            <CardHeader title={t('feed.commentsTitle')} />
            {q.data.comments.length === 0 ? (
              <Empty>{t('feed.noComments')}</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {q.data.comments.map((c) => (
                  <li
                    key={c.id}
                    className={cn(
                      'flex flex-wrap items-start gap-3 px-5 py-4',
                      c.hidden && 'opacity-60',
                    )}
                  >
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-info-soft text-sm font-bold text-navy"
                      aria-hidden
                    >
                      {initials(c.author.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">
                        <span className="font-semibold">{c.author.name}</span>
                        {c.author.subtitle && (
                          <span className="text-muted"> · {c.author.subtitle}</span>
                        )}
                        <span className="text-muted">
                          {' '}
                          · <DateText value={c.createdAt} withTime />
                        </span>
                        {c.hidden && (
                          <Badge tone="danger" className="ml-2">
                            {t('feed.hidden')}
                          </Badge>
                        )}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-sm">{c.body}</p>
                    </div>
                    {moderator && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={toggleComment.isPending && toggleComment.variables?.id === c.id}
                        onClick={() => toggleComment.mutate({ id: c.id, hidden: !c.hidden })}
                      >
                        {c.hidden ? (
                          <Eye className="size-4" aria-hidden />
                        ) : (
                          <EyeOff className="size-4" aria-hidden />
                        )}
                        {c.hidden ? t('feed.unhide') : t('feed.hide')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
