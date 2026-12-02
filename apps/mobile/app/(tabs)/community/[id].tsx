import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Text, View } from 'react-native';
import { CLUB_ICONS } from '@/components/clubIcons';
import { CalendarDays, MapPin, Megaphone, Users } from '@/components/icons';
import { MatchPitch } from '@/components/MatchPitch';
import { MeetupAnswers } from '@/components/MeetupAnswers';
import { MeetupPoll } from '@/components/MeetupPoll';
import { PostCard } from '@/components/PostCard';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  colors,
  ErrorView,
  Field,
  Loading,
  NavyCard,
  Pill,
  Screen,
  type,
} from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useMe } from '@/lib/me';
import {
  answerMeetup,
  cancelMeetup,
  clubsKey,
  joinClub,
  leaveClub,
  meetupWhen,
  useClub,
  useClubNews,
  type Meetup,
} from '@/lib/clubs';
import { qaBug } from '@/lib/qa';

function MeetupCard({
  clubId,
  meetup,
  leader,
}: {
  clubId: string;
  meetup: Meetup;
  leader: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<'yes' | 'no' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const open = !meetup.cancelled && !meetup.past;
  const me = useMe();
  // The answer moves at once (like WhatsApp); the server's reply then replaces this local view.
  const [optimistic, setOptimistic] = useState<Meetup | null>(null);
  const shown = optimistic ?? meetup;

  const answer = async (a: 'yes' | 'no') => {
    const self = me.data?.person;
    if (self) {
      const voter = {
        personId: self.id,
        firstName: me.data!.firstName,
        name: `${me.data!.firstName} ${me.data!.lastName}`,
        photoUrl: self.photoUrl,
        answeredAt: new Date().toISOString(),
      };
      const going = meetup.going.filter((v) => v.personId !== self.id);
      const notGoing = meetup.notGoing.filter((v) => v.personId !== self.id);
      (a === 'yes' ? going : notGoing).push(voter);
      setOptimistic({
        ...meetup,
        myAnswer: a,
        going,
        notGoing,
        goingCount: going.length,
        notGoingCount: notGoing.length,
        noAnswer: meetup.noAnswer?.filter((v) => v.personId !== self.id) ?? null,
      });
    }
    // QA tricky T1: switching from « Je ne viens pas » to « Je viens » sends « non » (the answer flips back).
    const sent = qaBug('tricky') && meetup.myAnswer === 'no' && a === 'yes' ? 'no' : a;
    await run(a, () => answerMeetup(clubId, meetup.id, sent));
    setOptimistic(null);
  };

  const run = async (kind: 'yes' | 'no' | 'cancel', action: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
      await qc.invalidateQueries({ queryKey: clubsKey });
      setCancelling(false);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text style={[type.h3, { flex: 1 }]}>{meetup.title}</Text>
        {meetup.cancelled ? (
          <Pill tone="danger" label={t('community.cancelled')} />
        ) : meetup.past ? (
          <Pill tone="neutral" label={t('community.past')} />
        ) : meetup.full ? (
          <Pill tone="warning" label={t('community.full')} />
        ) : null}
      </View>
      {meetup.cancelled && meetup.cancelReason ? (
        <Text style={type.muted}>{meetup.cancelReason}</Text>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <CalendarDays size={18} color={colors.textMuted} />
        <Text style={type.body}>{meetupWhen(meetup.startsAt)}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <MapPin size={18} color={colors.textMuted} />
        <Text style={[type.body, { flex: 1 }]}>{meetup.place}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Users size={18} color={colors.textMuted} />
        <Text style={type.bodyStrong}>
          {meetup.capacity
            ? t('community.places', { going: shown.goingCount, capacity: meetup.capacity })
            : t('community.going', { count: shown.goingCount })}
        </Text>
      </View>
      {meetup.notes ? <Text style={type.muted}>{meetup.notes}</Text> : null}
      <Text style={type.small}>{t('community.proposedBy', { name: meetup.createdBy })}</Text>

      {meetup.mapUrl ? (
        <Button
          compact
          variant="outline"
          label={t('community.openMap')}
          accessibilityLabel={`${t('community.openMap')} · ${meetup.title}`}
          icon={<MapPin size={18} color={colors.text} />}
          onPress={() => void Linking.openURL(meetup.mapUrl!)}
        />
      ) : null}

      <MatchPitch meetup={shown} />
      <MeetupPoll
        meetup={shown}
        open={open}
        busy={busy !== null}
        onAnswer={(a) => void answer(a)}
      />
      <MeetupAnswers meetup={shown} />
      {error ? <Banner tone="danger">{error}</Banner> : null}

      {leader && open ? (
        cancelling ? (
          <View style={{ gap: 8 }}>
            <Field
              label={t('community.cancelReason')}
              hint={t('community.cancelReasonHint')}
              value={reason}
              onChangeText={setReason}
              maxLength={300}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                compact
                variant="danger"
                label={t('community.confirmCancel')}
                disabled={!reason.trim()}
                loading={busy === 'cancel'}
                onPress={() =>
                  void run('cancel', () => cancelMeetup(clubId, meetup.id, reason.trim()))
                }
                style={{ flex: 1 }}
              />
              <Button
                compact
                variant="outline"
                label={t('community.keep')}
                onPress={() => setCancelling(false)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <Button
            compact
            variant="ghost"
            label={t('community.cancel')}
            accessibilityLabel={`${t('community.cancel')} · ${meetup.title}`}
            onPress={() => setCancelling(true)}
          />
        )
      ) : null}
    </Card>
  );
}

/** V1 intranet · screen 11 detail: one club, its matches and sessions, who is coming, and its news. */
export default function ClubDetail() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useClub(id);
  const news = useClubNews(3, id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorView onRetry={() => void q.refetch()} />;
  const club = q.data;
  const Icon = CLUB_ICONS[club.icon];

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      await (club.member ? leaveClub(club.id) : joinClub(club.id));
      await qc.invalidateQueries({ queryKey: clubsKey });
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <BackHeader
        title={t('community.clubs')}
        onBack={() => router.navigate('/community' as Href)}
      />
      <NavyCard style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon size={32} color={colors.accentOnDark} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.h2, { color: colors.textOnDark }]} accessibilityRole="header">
              {club.name}
            </Text>
            <Text style={[type.small, { color: colors.textOnDarkMuted }]}>
              {t('community.members', { count: club.memberCount })}
            </Text>
          </View>
          {club.leader ? <Pill tone="accent" label={t('community.leader')} /> : null}
        </View>
        {club.description ? (
          <Text style={[type.body, { color: colors.textOnDarkMuted }]}>{club.description}</Text>
        ) : null}
        {club.usualPlace ? (
          <Text style={[type.small, { color: colors.textOnDarkMuted }]}>
            {t('community.usualPlace', { place: club.usualPlace })}
          </Text>
        ) : null}
      </NavyCard>

      {error ? <Banner tone="danger">{error}</Banner> : null}

      {!club.member ? (
        <Card style={{ gap: 10 }}>
          <Text style={type.body}>{t('community.joinToSee')}</Text>
          <Button
            label={t('community.join')}
            accessibilityLabel={`${t('community.join')} · ${club.name}`}
            loading={busy}
            onPress={() => void toggle()}
          />
        </Card>
      ) : (
        <>
          {club.leader ? (
            <Card style={{ gap: 8 }}>
              <Text style={type.bodyStrong}>{t('community.leaderTools')}</Text>
              <Button
                label={t('community.propose')}
                icon={<CalendarDays size={18} color={colors.text} />}
                onPress={() => router.push(`/community/meetup?clubId=${club.id}` as Href)}
              />
              <Button
                variant="outline"
                label={t('community.postNews')}
                icon={<Megaphone size={18} color={colors.text} />}
                onPress={() => router.push(`/community/news?clubId=${club.id}` as Href)}
              />
            </Card>
          ) : null}

          <View style={{ gap: 10 }}>
            <Text style={type.h3}>{t('community.meetups')}</Text>
            {club.meetups.length ? (
              club.meetups.map((m) => (
                <MeetupCard key={m.id} clubId={club.id} meetup={m} leader={club.leader} />
              ))
            ) : (
              <Card>
                <Text style={type.muted}>{t('community.noMeetups')}</Text>
              </Card>
            )}
          </View>
        </>
      )}

      {news.data?.data.length ? (
        <View style={{ gap: 10 }}>
          <Text style={type.h3}>{t('community.clubNews')}</Text>
          {news.data.data.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </View>
      ) : null}

      {club.member ? (
        <Button
          variant="ghost"
          label={t('community.leave')}
          // QA tricky T8: the screen-reader name says « Rejoindre » on the « Quitter le club » button.
          accessibilityLabel={`${qaBug('tricky') ? t('community.join') : t('community.leave')} · ${club.name}`}
          loading={busy}
          onPress={() => void toggle()}
        />
      ) : null}
    </Screen>
  );
}
