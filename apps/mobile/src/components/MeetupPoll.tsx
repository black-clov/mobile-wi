import { colors, fonts } from '@wirky/design-tokens';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, Text, View } from 'react-native';
import { Check } from '@/components/icons';
import { PersonAvatar } from '@/components/PersonAvatar';
import { type } from '@/components/ui';
import type { Meetup } from '@/lib/clubs';

type Voter = Meetup['going'][number];

/** One option of the poll, WhatsApp style: tick, label, count, a bar that slides, and who chose it. */
function PollOption({
  label,
  accessibleName,
  voters,
  total,
  selected,
  disabled,
  note,
  onPress,
}: {
  label: string;
  /** Unique on the screen ("Je viens · Match à cinq"), for screen readers and test agents. */
  accessibleName: string;
  voters: Voter[];
  total: number;
  selected: boolean;
  disabled: boolean;
  note?: string;
  onPress: () => void;
}) {
  const share = total ? voters.length / total : 0;
  const width = useRef(new Animated.Value(share)).current;
  useEffect(() => {
    Animated.timing(width, { toValue: share, duration: 350, useNativeDriver: false }).start();
  }, [share, width]);

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={accessibleName}
        accessibilityState={{ checked: selected, disabled }}
        aria-checked={selected}
        accessibilityHint={note}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({ gap: 8, opacity: pressed ? 0.7 : 1, minHeight: 44 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: selected ? colors.navy : colors.border,
              backgroundColor: selected ? colors.navy : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {selected ? <Check size={14} color={colors.accentOnDark} strokeWidth={3} /> : null}
          </View>
          <Text style={[type.bodyStrong, { flex: 1 }, disabled && { color: colors.textMuted }]}>
            {label}
          </Text>
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text }}>
            {voters.length}
          </Text>
        </View>
        <View
          style={{
            height: 8,
            borderRadius: 4,
            marginStart: 34,
            backgroundColor: colors.neutralSoft,
            overflow: 'hidden',
          }}
        >
          <Animated.View
            style={{
              height: 8,
              borderRadius: 4,
              backgroundColor: colors.accent,
              width: width.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
            }}
          />
        </View>
      </Pressable>
      {note ? <Text style={[type.small, { marginStart: 34 }]}>{note}</Text> : null}
      {voters.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginStart: 34 }}>
          {voters.map((v) => (
            <View key={v.personId} style={{ alignItems: 'center', gap: 2, width: 52 }}>
              <PersonAvatar firstName={v.firstName} photoUrl={v.photoUrl} size={36} />
              <Text style={[type.small, { textAlign: 'center' }]} numberOfLines={1}>
                {v.firstName}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** « Je viens » / « Je ne viens pas », like a WhatsApp poll: the bars move as people answer. */
export function MeetupPoll({
  meetup,
  open,
  busy,
  onAnswer,
}: {
  meetup: Meetup;
  open: boolean;
  busy: boolean;
  onAnswer: (answer: 'yes' | 'no') => void;
}) {
  const { t } = useTranslation();
  const total = meetup.going.length + meetup.notGoing.length;
  const fullForMe = meetup.full && meetup.myAnswer !== 'yes';
  return (
    <View
      style={{ gap: 14 }}
      accessibilityRole="radiogroup"
      accessibilityLabel={`${t('community.yourAnswer')} · ${meetup.title}`}
    >
      <PollOption
        label={t('community.yes')}
        accessibleName={`${t('community.yes')} · ${meetup.title}`}
        voters={meetup.going}
        total={total}
        selected={meetup.myAnswer === 'yes'}
        disabled={!open || busy || fullForMe}
        note={open && fullForMe ? t('community.full') : undefined}
        onPress={() => meetup.myAnswer !== 'yes' && onAnswer('yes')}
      />
      <PollOption
        label={t('community.no')}
        accessibleName={`${t('community.no')} · ${meetup.title}`}
        voters={meetup.notGoing}
        total={total}
        selected={meetup.myAnswer === 'no'}
        disabled={!open || busy}
        onPress={() => meetup.myAnswer !== 'no' && onAnswer('no')}
      />
    </View>
  );
}
