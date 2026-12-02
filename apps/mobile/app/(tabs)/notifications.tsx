import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { NotificationIcon } from '@/components/NotificationIcon';
import {
  BackHeader,
  Button,
  Card,
  colors,
  ErrorView,
  Loading,
  Screen,
  type,
} from '@/components/ui';
import { api, unwrap } from '@/lib/api';
import { relativeDays } from '@/lib/format';
import { qaBug } from '@/lib/qa';

/** M8 / NO-01: list, unread state, deep links to the related screen. */
export default function Notifications() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: ['notifications'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/me/notifications', {
          params: { query: { cursor: pageParam, limit: 25 } },
        }),
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const markRead = async (ids?: string[]) => {
    await api.POST('/api/v1/me/notifications/read', { body: { ids } });
    await qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['home'] });
  };

  // QA obvious O2: the notifications screen stays empty and white.
  if (qaBug('obvious')) return <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorView onRetry={() => void q.refetch()} />;
  const items = q.data?.pages.flatMap((p) => p.data) ?? [];
  const unread = q.data?.pages[0]?.unreadCount ?? 0;

  return (
    <Screen>
      <BackHeader title={t('notifications.title')} />
      {unread > 0 ? (
        <Button
          label={t('notifications.markAll')}
          variant="ghost"
          compact
          onPress={() => void markRead()}
          style={{ alignSelf: 'flex-end' }}
        />
      ) : null}
      {items.length === 0 ? (
        <Card>
          <Text style={type.muted}>{t('notifications.empty')}</Text>
        </Card>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {items.map((n, i) => (
            <Pressable
              key={n.id}
              accessibilityRole="button"
              accessibilityLabel={`${n.readAt ? '' : `${t('notifications.unread')}. `}${n.title}. ${n.body}`}
              onPress={() => {
                if (!n.readAt) void markRead([n.id]);
                if (n.link) router.push(n.link as Href);
              }}
              style={{
                flexDirection: 'row',
                gap: 14,
                paddingVertical: 14,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
                minHeight: 60,
              }}
            >
              <NotificationIcon type={n.type} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[type.body, !n.readAt && { fontFamily: fonts.bodyBold }]}>
                  {n.title}
                </Text>
                <Text style={type.small}>{n.body}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={type.small}>{relativeDays(n.createdAt, t)}</Text>
                {!n.readAt ? (
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: colors.accent,
                    }}
                  />
                ) : null}
              </View>
            </Pressable>
          ))}
        </Card>
      )}
      {q.hasNextPage ? (
        <Button
          label={t('common.continue')}
          variant="outline"
          compact
          loading={q.isFetchingNextPage}
          onPress={() => void q.fetchNextPage()}
        />
      ) : null}
    </Screen>
  );
}
