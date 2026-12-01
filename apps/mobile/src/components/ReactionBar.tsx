import { REACTION_EMOJI, REACTION_KINDS, type ReactionKind } from '@wirky/shared';
import { colors, fonts } from '@wirky/design-tokens';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Platform, Pressable, Text, View } from 'react-native';

const useNativeDriver = Platform.OS !== 'web';

/**
 * Reactions like on social media: one emoji per reaction with its count. Tapping adds the reaction with a
 * "pop"; tapping it again removes it with a small shrink. The word (Bravo, Bienvenue…) is the accessible label.
 */
export function ReactionBar({
  counts,
  mine,
  onToggle,
}: {
  counts: Record<ReactionKind, number>;
  mine: ReactionKind[];
  onToggle: (kind: ReactionKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
      accessibilityRole="toolbar"
      accessibilityLabel={t('feed.reactLabel')}
    >
      {REACTION_KINDS.map((k) => (
        <ReactionButton
          key={k}
          kind={k}
          label={t(`feed.reactions.${k}`)}
          count={counts[k]}
          selected={mine.includes(k)}
          onToggle={() => onToggle(k)}
        />
      ))}
    </View>
  );
}

function ReactionButton({
  kind,
  label,
  count,
  selected,
  onToggle,
}: {
  kind: ReactionKind;
  label: string;
  count: number;
  selected: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const scale = useRef(new Animated.Value(1)).current;

  const press = () => {
    const adding = !selected;
    scale.stopAnimation();
    Animated.sequence([
      Animated.timing(scale, {
        toValue: adding ? 1.45 : 0.75,
        duration: adding ? 140 : 110,
        useNativeDriver,
      }),
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver }),
    ]).start();
    onToggle();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('feed.reactionCount', { label, count })}
      accessibilityHint={selected ? t('feed.removeReaction') : undefined}
      aria-pressed={selected}
      onPress={press}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 14,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: selected
          ? colors.accentSoft
          : pressed
            ? colors.neutralSoft
            : colors.surface,
      })}
    >
      <Animated.Text
        style={{ fontSize: 22, lineHeight: 28, transform: [{ scale }] }}
        importantForAccessibility="no"
        aria-hidden
      >
        {REACTION_EMOJI[kind]}
      </Animated.Text>
      <Text
        style={{
          fontFamily: selected ? fonts.bodyBold : fonts.bodyMedium,
          fontSize: 15,
          color: colors.text,
          minWidth: 12,
        }}
        importantForAccessibility="no"
        aria-hidden
      >
        {count}
      </Text>
    </Pressable>
  );
}

/** "🎉👋 12": the emojis that have reactions, then the total (feed cards). */
export function ReactionSummary({
  counts,
  total,
}: {
  counts: Record<ReactionKind, number>;
  total: number;
}) {
  const used = REACTION_KINDS.filter((k) => counts[k] > 0);
  if (!total) return null;
  return (
    <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.textMuted }}>
      {used.map((k) => REACTION_EMOJI[k]).join('')} {total}
    </Text>
  );
}
