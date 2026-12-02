import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors, fonts } from '@wirky/design-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Send, Trash2 } from '@/components/icons';
import { PostBody, PostMedia } from '@/components/PostCard';
import { ReactionBar } from '@/components/ReactionBar';
import { Avatar, BackHeader, Banner, ErrorView, Loading, styles, type } from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { feedKey, postKey, type ReactionKind } from '@/lib/community';
import { formatPostTime, initials } from '@/lib/format';
import { qaBug } from '@/lib/qa';

/** V1 intranet · screen 4: a post with reactions and colleagues' messages. */
export default function PostDetail() {
  const { id, compose } = useLocalSearchParams<{ id: string; compose?: string }>();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const post = useQuery({
    queryKey: postKey(id),
    queryFn: () => unwrap(api.GET('/api/v1/feed/{id}', { params: { path: { id } } })),
  });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (post.isLoading) return <Loading />;
  if (post.error || !post.data)
    return (
      <ErrorView
        message={post.error ? errorMessage(post.error, t('common.error')) : undefined}
        onRetry={() => void post.refetch()}
      />
    );
  const p = post.data;
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: postKey(id) }),
      qc.invalidateQueries({ queryKey: feedKey }),
    ]);

  const react = async (kind: ReactionKind) => {
    setError(null);
    // Show the change at once; the server answer (or an error) settles it.
    const had = p.myReactions.includes(kind);
    qc.setQueryData(postKey(id), {
      ...p,
      myReactions: had ? p.myReactions.filter((k) => k !== kind) : [...p.myReactions, kind],
      reactions: { ...p.reactions, [kind]: p.reactions[kind] + (had ? -1 : 1) },
      reactionTotal: p.reactionTotal + (had ? -1 : 1),
    });
    try {
      const updated = await unwrap(
        api.POST('/api/v1/feed/{id}/reactions', { params: { path: { id } }, body: { kind } }),
      );
      qc.setQueryData(postKey(id), { ...p, ...updated });
      void qc.invalidateQueries({ queryKey: feedKey });
    } catch (e) {
      qc.setQueryData(postKey(id), p);
      setError(errorMessage(e, t('common.error')));
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        api.POST('/api/v1/feed/{id}/comments', { params: { path: { id } }, body: { body } }),
      );
      setText('');
      await refresh();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (commentId: string) => {
    try {
      await unwrap(
        api.DELETE('/api/v1/feed/comments/{commentId}', { params: { path: { commentId } } }),
      );
      await refresh();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    }
  };

  const title =
    p.subject && p.kind === 'new_joiner'
      ? t('feed.welcomeTitle', { name: p.subject.firstName })
      : (p.title ?? t('feed.post'));
  /** Step 3: club leaders delete their own club news. */
  const removePost = async () => {
    setError(null);
    try {
      // QA tricky T5: « Supprimer mon actu » goes back to the clubs but the post is not deleted.
      if (!qaBug('tricky'))
        await unwrap(api.DELETE('/api/v1/feed/{id}', { params: { path: { id } } }));
      await qc.invalidateQueries({ queryKey: feedKey });
      router.navigate('/community');
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    }
  };
  const placeholder = p.kind === 'new_joiner' ? t('feed.writeWelcome') : t('feed.writeComment');

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView
        style={[styles.frame, { flex: 1 }]}
        // Android too: with edge-to-edge (Expo 54) the window no longer resizes for the keyboard.
        behavior="padding"
      >
        <ScrollView
          contentContainerStyle={{ padding: 20, gap: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          <BackHeader title={title} />
          <View
            style={{
              borderRadius: 18,
              overflow: 'hidden',
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <PostMedia post={p} height={170} />
            <View style={{ padding: 16, gap: 6 }}>
              <Text style={type.small}>
                {p.author.name} · {formatPostTime(p.publishedAt, t)}
              </Text>
              <PostBody post={p} />
              {p.kind === 'club' && p.mine ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void removePost()}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 44,
                    alignSelf: 'flex-start',
                  }}
                >
                  <Trash2 size={18} color={colors.danger} />
                  <Text style={[type.bodyStrong, { color: colors.danger }]}>
                    {t('community.deletePost')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <ReactionBar counts={p.reactions} mine={p.myReactions} onToggle={(k) => void react(k)} />
          {error ? <Banner tone="danger">{error}</Banner> : null}

          <Text style={type.label}>{t('feed.comments', { count: p.comments.length })}</Text>
          {p.comments.map((c) => (
            <View key={c.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <Avatar text={initials(c.author.name)} />
              <View
                style={{
                  flex: 1,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 16,
                  padding: 14,
                  gap: 4,
                }}
              >
                <Text style={type.body}>
                  <Text style={{ fontFamily: fonts.bodySemiBold }}>{c.author.name}</Text>
                  {c.author.subtitle ? (
                    <Text style={type.muted}> · {c.author.subtitle}</Text>
                  ) : null}
                </Text>
                <Text style={type.body}>{c.body}</Text>
                {c.mine ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t('feed.delete')} · ${c.body.slice(0, 40)}`}
                    onPress={() => void remove(c.id)}
                    style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
                  >
                    <Text style={[type.small, { textDecorationLine: 'underline' }]}>
                      {t('feed.delete')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </ScrollView>

        <View
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <TextInput
            accessibilityLabel={placeholder}
            placeholder={placeholder}
            placeholderTextColor={colors.textMuted}
            value={text}
            onChangeText={setText}
            autoFocus={compose === '1'}
            maxLength={1000}
            multiline
            onSubmitEditing={() => void send()}
            style={[
              styles.input,
              {
                flex: 1,
                borderRadius: 999,
                minHeight: 50,
                paddingTop: 14,
                fontSize: 15,
                backgroundColor: colors.background,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('feed.send')}
            accessibilityState={{ disabled: busy || !text.trim() }}
            disabled={busy || !text.trim()}
            onPress={() => void send()}
            style={({ pressed }) => ({
              width: 52,
              height: 52,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.accentPressed : colors.accent,
              opacity: busy || !text.trim() ? 0.5 : 1,
            })}
          >
            <Send size={22} color={colors.accentText} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
