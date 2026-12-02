import { useInfiniteQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, unwrap } from '@/lib/api';
import { feedKey } from '@/lib/community';
import { Bell } from './icons';
import { Logo } from './Logo';
import { PostCard } from './PostCard';
import { Button, Card, colors, ErrorView, Loading, ProgressBar, styles, type } from './ui';

/** V1 intranet · screen 3: the company feed, with the person's onboarding progress on top while unfinished. */
export function Feed({
  onboarding,
}: {
  onboarding: { done: number; total: number; completed: boolean } | null;
}) {
  const { t } = useTranslation();
  const feed = useInfiniteQuery({
    queryKey: feedKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/api/v1/feed', { params: { query: { cursor: pageParam, limit: 10 } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const unread = useUnreadCount();

  if (feed.isLoading) return <Loading />;
  if (feed.error) return <ErrorView onRetry={() => void feed.refetch()} />;
  const posts = feed.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        style={{ flex: 1 }}
        // Not styles.frame: its flex: 1 caps the content at the screen height, so the feed would not scroll
        // on Android (the browser lets it overflow, so the web app hid the bug).
        contentContainerStyle={{
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          flexGrow: 1,
          padding: 20,
          gap: 16,
          paddingBottom: 32,
        }}
        data={posts}
        keyExtractor={(p) => p.id}
        refreshControl={
          <RefreshControl
            refreshing={feed.isRefetching}
            onRefresh={() => void feed.refetch()}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 16 }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Logo height={24} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t('common.notifications')}${unread ? ` (${unread})` : ''}`}
                onPress={() => router.push('/notifications' as Href)}
                style={styles.roundButton}
              >
                <Bell size={24} color={colors.text} />
                {unread > 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 9,
                      end: 10,
                      width: 11,
                      height: 11,
                      borderRadius: 6,
                      backgroundColor: colors.accent,
                      borderWidth: 1.5,
                      borderColor: colors.surface,
                    }}
                  />
                ) : null}
              </Pressable>
            </View>
            {onboarding && !onboarding.completed ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/onboarding' as Href)}
              >
                <Card style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={type.bodyStrong}>{t('welcome.yourOnboarding')}</Text>
                    <Text style={type.muted}>
                      {t('welcome.progress', { done: onboarding.done, total: onboarding.total })}
                    </Text>
                  </View>
                  <ProgressBar
                    value={onboarding.total ? onboarding.done / onboarding.total : 0}
                    label={t('welcome.yourOnboarding')}
                  />
                </Card>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <Card>
            <Text style={type.muted}>{t('feed.empty')}</Text>
          </Card>
        }
        renderItem={({ item }) => <PostCard post={item} />}
        ListFooterComponent={
          feed.hasNextPage ? (
            <Button
              label={t('feed.loadMore')}
              variant="outline"
              compact
              loading={feed.isFetchingNextPage}
              onPress={() => void feed.fetchNextPage()}
            />
          ) : null
        }
      />
    </SafeAreaView>
  );
}

function useUnreadCount() {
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
  return q.data?.pages[0]?.unreadCount ?? 0;
}
