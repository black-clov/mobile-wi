'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { FeedPost } from '@/components/feed-post';
import { Empty, ErrorState, Loading, PageHeader } from '@/components/states';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/field';
import { useT } from '@/i18n';
import { client, errorMessage, unwrap } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useCursorList } from '@/lib/use-cursor-list';

/** V1 step 1 · the company feed as HR sees it: every post, hidden ones included, with moderation. */
export default function FeedPage() {
  const t = useT();
  const can = useCan();
  const qc = useQueryClient();
  const list = useCursorList(['feed', 'admin'], (cursor) =>
    unwrap(
      client.GET('/api/v1/feed', { params: { query: { includeHidden: true, cursor, limit: 20 } } }),
    ),
  );
  const toggle = useMutation({
    mutationFn: (p: { id: string; hidden: boolean }) =>
      unwrap(
        client.PATCH('/api/v1/admin/posts/{id}', {
          params: { path: { id: p.id } },
          body: { hidden: p.hidden },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed'] }),
  });

  return (
    <div>
      <PageHeader
        title={t('feed.title')}
        subtitle={t('feed.subtitle')}
        actions={
          can('feed.manage') && (
            <Link
              href="/feed/new"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-ink hover:bg-accent-pressed"
            >
              <Plus className="size-4" aria-hidden />
              {t('feed.new')}
            </Link>
          )
        }
      />
      <FormError message={toggle.error ? errorMessage(toggle.error, t('common.error')) : null} />
      {list.isLoading && <Loading />}
      {list.error && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
      {!list.isLoading && !list.error && list.rows.length === 0 && <Empty>{t('feed.empty')}</Empty>}
      <div className="flex flex-col gap-4">
        {list.rows.map((post) => (
          <FeedPost
            key={post.id}
            post={post}
            canModerate={can('feed.manage')}
            toggling={toggle.isPending && toggle.variables?.id === post.id}
            onToggleHidden={() => toggle.mutate({ id: post.id, hidden: !post.hidden })}
          />
        ))}
      </div>
      {list.hasMore && (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" onClick={list.loadMore} loading={list.loadingMore}>
            {t('common.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
