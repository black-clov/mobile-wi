import { colors, fonts } from '@wirky/design-tokens';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Text, View } from 'react-native';
import { PersonAvatar } from '@/components/PersonAvatar';
import type { Meetup } from '@/lib/clubs';

type Voter = Meetup['going'][number];

/** Splits the players who are coming into two teams, in answer order: 1st → A, 2nd → B, 3rd → A… */
export function splitTeams(going: Voter[], perTeam: number): [Voter[], Voter[]] {
  const a: Voter[] = [];
  const b: Voter[] = [];
  going.forEach((v, i) => (i % 2 === 0 ? a : b).push(v));
  return [a.slice(0, perTeam), b.slice(0, perTeam)];
}

/** One place on the pitch: a dashed circle while free, the player (photo or initial) popping in once taken. */
function Slot({ player }: { player: Voter | undefined }) {
  const scale = useRef(new Animated.Value(player ? 1 : 0)).current;
  const id = player?.personId;
  useEffect(() => {
    if (!id) {
      scale.setValue(0);
      return;
    }
    scale.setValue(0.3);
    Animated.spring(scale, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }).start();
  }, [id, scale]);

  return (
    <View style={{ width: 56, alignItems: 'center', gap: 2 }}>
      <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <View
          style={{
            position: 'absolute',
            width: 40,
            height: 40,
            borderRadius: 20,
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: colors.textOnDarkMuted,
          }}
        />
        {player ? (
          <Animated.View style={{ transform: [{ scale }] }}>
            <PersonAvatar firstName={player.firstName} photoUrl={player.photoUrl} size={40} />
          </Animated.View>
        ) : null}
      </View>
      <Text
        numberOfLines={1}
        style={{
          fontFamily: fonts.bodyMedium,
          fontSize: 11,
          color: player ? colors.textOnDark : colors.textOnDarkMuted,
        }}
      >
        {player ? player.firstName : '·'}
      </Text>
    </View>
  );
}

function Half({ label, players, perTeam }: { label: string; players: Voter[]; perTeam: number }) {
  return (
    <View style={{ gap: 8, paddingVertical: 12 }}>
      <Text
        style={{
          fontFamily: fonts.bodyBold,
          fontSize: 13,
          color: colors.accentOnDark,
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 8 }}>
        {Array.from({ length: perTeam }, (_, i) => (
          <Slot key={i} player={players[i]} />
        ))}
      </View>
    </View>
  );
}

/**
 * A match with teams (club leaders set the players per team): the pitch fills as members answer
 * « Je viens ». Team A and Team B show "2/5"-style counts; the extra answers wait on the bench.
 */
export function MatchPitch({ meetup }: { meetup: Meetup }) {
  const { t } = useTranslation();
  const perTeam = meetup.playersPerTeam ?? 0;
  if (!perTeam) return null;
  const [a, b] = splitTeams(meetup.going, perTeam);
  const teamA = t('community.teamA', { count: a.length, total: perTeam });
  const teamB = t('community.teamB', { count: b.length, total: perTeam });
  return (
    <View
      accessible
      accessibilityLabel={`${t('community.pitch')} · ${teamA} · ${teamB}`}
      style={{
        borderRadius: 18,
        overflow: 'hidden',
        backgroundColor: colors.navy,
        borderWidth: 3,
        borderColor: colors.textOnDarkMuted,
      }}
    >
      <Half label={teamA} players={a} perTeam={perTeam} />
      <View
        style={{ height: 2, backgroundColor: colors.textOnDarkMuted, justifyContent: 'center' }}
      >
        <View
          style={{
            alignSelf: 'center',
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.textOnDarkMuted,
          }}
        />
      </View>
      <Half label={teamB} players={b} perTeam={perTeam} />
    </View>
  );
}
