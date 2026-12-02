import { useQueryClient } from '@tanstack/react-query';
import { colors } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { CLUB_ICONS } from '@/components/clubIcons';
import { CalendarDays, MapPin } from '@/components/icons';
import { PostCard } from '@/components/PostCard';
import { Banner, Button, Card, ErrorView, Loading, Pill, Screen, type } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { clubsKey, joinClub, meetupWhen, useClubNews, useClubs, type Club } from '@/lib/clubs';
import { qaBug } from '@/lib/qa';

function ClubCard({ club, target }: { club: Club; target: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = CLUB_ICONS[club.icon];
  const open = () => router.push(`/community/${target}` as Href);
  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      await joinClub(club.id);
      await qc.invalidateQueries({ queryKey: clubsKey });
      open();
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
        {club.leader ? <Pill tone="accent" label={t('community.leader')} /> : null}
      </View>
      {club.description ? <Text style={type.muted}>{club.description}</Text> : null}
      {club.usualPlace ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <MapPin size={16} color={colors.textMuted} />
          <Text style={[type.small, { flex: 1 }]}>
            {t('community.usualPlace', { place: club.usualPlace })}
          </Text>
        </View>
      ) : null}
      {club.member ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <CalendarDays size={16} color={colors.textMuted} />
          <Text style={[type.small, { flex: 1 }]}>
            {club.nextMeetup
              ? t('community.next', {
                  title: club.nextMeetup.title,
                  when: meetupWhen(club.nextMeetup.startsAt),
                })
              : t('community.noNext')}
          </Text>
        </View>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {club.member ? (
        <Button
          compact
          label={t('community.open')}
          accessibilityLabel={`${t('community.open')} · ${club.name}`}
          onPress={open}
        />
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            compact
            label={t('community.join')}
            accessibilityLabel={`${t('community.join')} · ${club.name}`}
            loading={busy}
            onPress={() => void join()}
            style={{ flex: 1 }}
          />
          <Button
            compact
            variant="outline"
            label={t('community.open')}
            accessibilityLabel={`${t('community.open')} · ${club.name}`}
            onPress={open}
            style={{ flex: 1 }}
          />
        </View>
      )}
    </Card>
  );
}

/** V1 intranet · screen 11: WIRKY clubs (football, gaming…), their next match or session and club news. */
export default function Clubs() {
  const { t } = useTranslation();
  const news = useClubNews(3);
  const clubs = useClubs();

  if (clubs.isLoading || news.isLoading) return <Loading />;
  if (clubs.error || news.error)
    return (
      <ErrorView
        onRetry={() => {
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

      <View style={{ gap: 10 }}>
        <Text style={type.h3}>{t('community.clubs')}</Text>
        {clubs.data?.length ? (
          clubs.data.map((c) => (
            // QA obvious O4: « Voir le club » on any club opens the first club.
            <ClubCard key={c.id} club={c} target={qaBug('obvious') ? clubs.data![0]!.id : c.id} />
          ))
        ) : (
          <Card>
            <Text style={type.muted}>{t('community.noClubs')}</Text>
          </Card>
        )}
        <Text style={type.small}>{t('community.clubsPrivacy')}</Text>
      </View>

      {news.data?.data.length ? (
        <View style={{ gap: 10 }}>
          <Text style={type.h3}>{t('community.clubNews')}</Text>
          {news.data.data.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
