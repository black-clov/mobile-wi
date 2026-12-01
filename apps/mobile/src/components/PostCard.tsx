import { colors, fonts } from '@wirky/design-tokens';
import { KUDOS_EMOJI } from '@wirky/shared';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, Text, View } from 'react-native';
import type { PostView } from '@/lib/community';
import { formatPostTime, initials } from '@/lib/format';
import { Cake, Megaphone } from './icons';
import { ReactionSummary } from './ReactionBar';
import { Card, styles, type } from './ui';

/** Renders the body with the welcomed person's name in bold, as in the mock-up. */
export function PostBody({ post }: { post: Pick<PostView, 'body' | 'subject'> }) {
  const name = post.subject?.name;
  const at = name ? post.body.indexOf(name) : -1;
  if (!name || at < 0)
    return <Text style={[type.body, { fontSize: 17, lineHeight: 25 }]}>{post.body}</Text>;
  return (
    <Text style={[type.body, { fontSize: 17, lineHeight: 25 }]}>
      {post.body.slice(0, at)}
      <Text style={{ fontFamily: fonts.bodyBold }}>{name}</Text>
      {post.body.slice(at + name.length)}
    </Text>
  );
}

/** Photo of the post, or for a welcome post without photo, a cake illustration. */
export function PostMedia({
  post,
  height = 190,
}: {
  post: Pick<PostView, 'photoUrl' | 'kind'>;
  height?: number;
}) {
  const { t } = useTranslation();
  if (post.photoUrl) {
    return (
      <Image
        source={{ uri: post.photoUrl }}
        accessibilityLabel={t('feed.photo')}
        style={{ width: '100%', height, backgroundColor: colors.neutralSoft }}
        resizeMode="cover"
      />
    );
  }
  if (post.kind !== 'new_joiner') return null;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={t('feed.cake')}
      style={{
        height,
        backgroundColor: colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Cake size={56} color={colors.accentText} />
    </View>
  );
}

/** V1 intranet · screen 3: one post of the company feed. */
export function PostCard({ post }: { post: PostView }) {
  const { t } = useTranslation();
  const open = () => router.push(`/feed/${post.id}` as Href);

  if (post.kind === 'announcement') {
    return (
      <Card style={{ gap: 6 }}>
        <Pressable accessibilityRole="button" onPress={open} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Megaphone size={18} color={colors.text} />
            <Text style={type.label}>{t('feed.announcement')}</Text>
          </View>
          {post.title ? <Text style={type.h3}>{post.title}</Text> : null}
          <Text style={type.muted}>{post.body}</Text>
        </Pressable>
        {/* Sibling of the post button, not inside it (no nested controls, NF-06). */}
        {post.tombolaId ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push('/tombola' as Href)}
            style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
          >
            <Text style={[type.bodyStrong, { textDecorationLine: 'underline' }]}>
              {t('tombola.open')}
            </Text>
          </Pressable>
        ) : null}
        {post.eventId ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push(`/events/${post.eventId}` as Href)}
            style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
          >
            <Text style={[type.bodyStrong, { textDecorationLine: 'underline' }]}>
              {t('events.open')}
            </Text>
          </Pressable>
        ) : null}
      </Card>
    );
  }

  const author = post.author;
  const kindLabel =
    post.kind === 'new_joiner'
      ? t('feed.newJoiner')
      : post.kind === 'kudos' && post.kudosKind
        ? `${KUDOS_EMOJI[post.kudosKind]} ${t(`community.kudosKinds.${post.kudosKind}`)}`
        : post.kind === 'club' && post.club
          ? post.club.name
          : t('feed.post');
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Pressable accessibilityRole="button" onPress={open} style={{ padding: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 999,
              backgroundColor: colors.navy,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.accentOnDark }}>
              {initials(author.name)}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>{author.name}</Text>
            <Text style={type.small}>
              {formatPostTime(post.publishedAt, t)} · {kindLabel}
            </Text>
          </View>
        </View>
        {post.kind === 'kudos' && post.subject ? (
          <Text style={type.h3}>{t('community.kudosTo', { name: post.subject.name })}</Text>
        ) : null}
        {post.title ? <Text style={type.h3}>{post.title}</Text> : null}
        <PostBody post={post} />
      </Pressable>
      <PostMedia post={post} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <ReactionSummary counts={post.reactions} total={post.reactionTotal} />
          <Text style={type.small}>{t('feed.comments', { count: post.commentCount })}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.kind === 'new_joiner' ? t('feed.sayWelcome') : t('feed.comment')}
          onPress={() => router.push(`/feed/${post.id}?compose=1` as Href)}
          style={({ pressed }) => [
            styles.buttonCompact,
            {
              borderRadius: 999,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.accentPressed : colors.accent,
            },
          ]}
        >
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: colors.accentText }}>
            {post.kind === 'new_joiner' ? t('feed.sayWelcome') : t('feed.comment')}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}
