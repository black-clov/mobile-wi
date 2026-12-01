import { useQueryClient } from '@tanstack/react-query';
import { colors, fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import {
  BookOpen,
  Footprints,
  Gamepad,
  Goal,
  HeartHandshake,
  Music,
  Users,
  type LucideIcon,
} from '@/components/icons';
import { PostCard } from '@/components/PostCard';
import { Banner, Button, Card, ErrorView, Loading, NavyCard, Screen, type } from '@/components/ui';
import { currentLocale } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { clubsKey, joinClub, leaveClub, useClubs, useWall, type Club } from '@/lib/fan';

const CLUB_ICONS: Record<Club['icon'], LucideIcon> = {
  football: Goal,
  gaming: Gamepad,
  running: Footprints,
  music: Music,
  reading: BookOpen,
  other: Users,
};

function ClubCard({ club }: { club: Club }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = CLUB_ICONS[club.icon];
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await (club.member ? leaveClub(club.id) : joinClub(club.id));
      qc.setQueryData<Club[]>([...clubsKey, currentLocale()], (list) =>
        list?.map((c) => (c.id === updated.id ? updated : c)),
      );
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: club.member ? colors.navy : colors.accentSoft,
          }}
        >
          <Icon size={24} color={club.member ? colors.accentOnDark : colors.text} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={type.bodyStrong}>{club.name}</Text>
          <Text style={type.small}>{t('community.members', { count: club.memberCount })}</Text>
        </View>
      </View>
      {club.description ? <Text style={type.muted}>{club.description}</Text> : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button
        compact
        variant={club.member ? 'outline' : 'primary'}
        label={club.member ? t('community.leave') : t('community.join')}
        accessibilityLabel={`${club.member ? t('community.leave') : t('community.join')} · ${club.name}`}
        loading={busy}
        onPress={() => void toggle()}
      />
    </Card>
  );
}

/** V1 intranet · screen 11: the WIRKY fan space – kudos between colleagues, club news and clubs. */
export default function Community() {
  const { t } = useTranslation();
  const kudos = useWall('kudos', 5);
  const news = useWall('club', 3);
  const clubs = useClubs();

  if (kudos.isLoading || clubs.isLoading || news.isLoading) return <Loading />;
  if (kudos.error || clubs.error || news.error)
    return (
      <ErrorView
        onRetry={() => {
          void kudos.refetch();
          void clubs.refetch();
          void news.refetch();
        }}
      />
    );

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Text style={type.h1} accessibilityRole="header">
          {t('community.title')}
        </Text>
        <Text style={type.muted}>{t('community.subtitle')}</Text>
      </View>

      <NavyCard style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <HeartHandshake size={28} color={colors.accentOnDark} />
          <Text style={[type.h3, { color: colors.textOnDark, flex: 1 }]}>
            {t('community.kudosCta')}
          </Text>
        </View>
        <Text style={{ fontFamily: fonts.body, fontSize: 15, color: colors.textOnDarkMuted }}>
          {t('community.kudosCtaHelp')}
        </Text>
        <Button
          label={t('community.sendKudos')}
          onPress={() => router.push('/community/kudos' as Href)}
        />
      </NavyCard>

      <View style={{ gap: 10 }}>
        <Text style={type.h3}>{t('community.kudosTitle')}</Text>
        {kudos.data?.data.length ? (
          kudos.data.data.map((p) => <PostCard key={p.id} post={p} />)
        ) : (
          <Card>
            <Text style={type.muted}>{t('community.noKudos')}</Text>
          </Card>
        )}
      </View>

      {news.data?.data.length ? (
        <View style={{ gap: 10 }}>
          <Text style={type.h3}>{t('community.clubNews')}</Text>
          {news.data.data.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <Text style={type.h3}>{t('community.clubs')}</Text>
        {clubs.data?.length ? (
          clubs.data.map((c) => <ClubCard key={c.id} club={c} />)
        ) : (
          <Card>
            <Text style={type.muted}>{t('community.noClubs')}</Text>
          </Card>
        )}
        <Text style={type.small}>{t('community.clubsPrivacy')}</Text>
      </View>
    </Screen>
  );
}
