import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type Res } from './api';

export type Welcome = Res<'Welcome_getWelcome'>;
export type FirstDayPlan = NonNullable<Res<'Welcome_firstDay'>['plan']>;
export type PostView = Res<'Feed_list'>['data'][number];
export type PostDetail = Res<'Feed_get'>;
export type ReactionKind = PostView['myReactions'][number];

export const welcomeKey = ['welcome'] as const;
export const firstDayKey = ['first-day'] as const;
export const feedKey = ['feed'] as const;
export const postKey = (id: string) => ['feed', id] as const;
export const conversationKey = ['conversation'] as const;
export const unreadMessagesKey = ['conversation', 'unread'] as const;

/** GET /me/welcome (start date, job, HR contact, onboarding progress). */
export function useWelcome(enabled = true) {
  return useQuery({
    queryKey: welcomeKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/welcome')),
    enabled,
  });
}

/** Number of HR messages the person has not read yet (polled while visible). */
export function useUnreadMessages(enabled = true) {
  return useQuery({
    queryKey: unreadMessagesKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/conversation/unread')),
    refetchInterval: 30_000,
    enabled,
  });
}
