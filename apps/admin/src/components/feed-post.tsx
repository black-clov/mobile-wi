'use client';

import type { operations } from '@wirky/api-client';
import { Eye, EyeOff, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useI18n, type MessageKey } from '@/i18n';
import { DateText } from './format';
import { Badge, type Tone } from './ui/badge';
import { Button } from './ui/button';
import { cn } from './ui/cn';

export type PostView =
  operations['Feed_list']['responses'][200]['content']['application/json']['data'][number];

const KIND_TONE: Record<PostView['kind'], Tone> = {
  new_joiner: 'warning',
  announcement: 'info',
  general: 'neutral',
};

/** One post as staff see it in the back-office feed (with moderation). */
export function FeedPost({
  post,
  onToggleHidden,
  toggling,
  link = true,
  canModerate,
}: {
  post: PostView;
  onToggleHidden?: () => void;
  toggling?: boolean;
  link?: boolean;
  canModerate: boolean;
}) {
  const { t } = useI18n();
  const title = post.title ?? (post.subject ? t('feed.about', { name: post.subject.name }) : null);
  return (
    <article
      className={cn(
        'flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 sm:flex-row',
        post.hidden && 'opacity-60',
      )}
    >
      {post.photoUrl && (
        <img
          src={post.photoUrl}
          alt={t('feed.photo')}
          className="h-32 w-full shrink-0 rounded-xl object-cover sm:w-44"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={KIND_TONE[post.kind]}>{t(`feed.kind.${post.kind}` as MessageKey)}</Badge>
          {post.hidden && <Badge tone="danger">{t('feed.hidden')}</Badge>}
          <span className="text-xs text-muted">
            <DateText value={post.publishedAt} withTime /> ·{' '}
            {t('feed.by', { name: post.author.name })}
          </span>
        </div>
        {title &&
          (link ? (
            <Link
              href={`/feed/${post.id}`}
              className="font-heading text-lg font-bold hover:underline"
            >
              {title}
            </Link>
          ) : (
            <h2 className="font-heading text-lg font-bold">{title}</h2>
          ))}
        <p className="whitespace-pre-line text-sm">{post.body}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <span>
            {t('feed.reaction.congrats')} {post.reactions.congrats} · {t('feed.reaction.welcome')}{' '}
            {post.reactions.welcome} · {t('feed.reaction.clap')} {post.reactions.clap}
          </span>
          {link ? (
            <Link
              href={`/feed/${post.id}`}
              className="inline-flex items-center gap-1 hover:underline"
            >
              <MessageSquare className="size-4" aria-hidden />
              {t('feed.comments', { count: post.commentCount })}
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="size-4" aria-hidden />
              {t('feed.comments', { count: post.commentCount })}
            </span>
          )}
          {canModerate && onToggleHidden && (
            <Button
              variant="secondary"
              size="sm"
              className="ml-auto"
              loading={toggling}
              onClick={onToggleHidden}
            >
              {post.hidden ? (
                <Eye className="size-4" aria-hidden />
              ) : (
                <EyeOff className="size-4" aria-hidden />
              )}
              {post.hidden ? t('feed.unhide') : t('feed.hide')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
