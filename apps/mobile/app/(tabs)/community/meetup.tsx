import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { BackHeader, Banner, Button, Field, Screen, type } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { clubsKey, createMeetup, meetupBody, type MeetupForm } from '@/lib/clubs';

const EMPTY: MeetupForm = {
  title: '',
  date: '',
  time: '',
  place: '',
  mapUrl: '',
  playersPerTeam: '',
  capacity: '',
  notes: '',
};

/** V1 intranet · screen 11: a club leader proposes a match or a session (place, map link, places). */
export default function NewMeetup() {
  const { t } = useTranslation();
  const { clubId } = useLocalSearchParams<{ clubId: string }>();
  const qc = useQueryClient();
  const [f, setF] = useState<MeetupForm>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof MeetupForm) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const back = () => router.navigate(`/community/${clubId}` as Href);

  const publish = async () => {
    const body = meetupBody(f);
    if (!body) return setError(t('community.form.badDate'));
    const badTeam =
      body.playersPerTeam !== null &&
      (!Number.isInteger(body.playersPerTeam) ||
        body.playersPerTeam < 1 ||
        body.playersPerTeam > 11);
    if ((body.capacity !== null && !Number.isInteger(body.capacity)) || badTeam)
      return setError(t('community.form.badNumber'));
    setBusy(true);
    setError(null);
    try {
      await createMeetup(clubId, body);
      await qc.invalidateQueries({ queryKey: clubsKey });
      // The screen stays mounted in the tabs: start from an empty form next time.
      setF(EMPTY);
      back();
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          label={t('community.form.publish')}
          loading={busy}
          disabled={!f.title.trim() || !f.place.trim()}
          onPress={() => void publish()}
        />
      }
    >
      <BackHeader title={t('community.propose')} onBack={back} />
      <Field
        label={t('community.form.title')}
        placeholder={t('community.form.titlePlaceholder')}
        value={f.title}
        onChangeText={set('title')}
        maxLength={80}
      />
      <Field
        label={t('community.form.date')}
        placeholder="Ex. 2026-12-10"
        value={f.date}
        onChangeText={set('date')}
        inputMode="numeric"
        autoCorrect={false}
      />
      <Field
        label={t('community.form.time')}
        placeholder="Ex. 20:00"
        hint={t('community.form.timeHint')}
        value={f.time}
        onChangeText={set('time')}
        inputMode="numeric"
        autoCorrect={false}
      />
      <Field
        label={t('community.form.place')}
        value={f.place}
        onChangeText={set('place')}
        maxLength={120}
      />
      <Field
        label={t('community.form.mapUrl')}
        hint={t('community.form.mapUrlHint')}
        placeholder="Ex. https://maps.google.com/…"
        value={f.mapUrl}
        onChangeText={set('mapUrl')}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={500}
      />
      <Field
        label={t('community.form.playersPerTeam')}
        hint={t('community.form.playersPerTeamHint')}
        placeholder="Ex. 5"
        value={f.playersPerTeam}
        onChangeText={set('playersPerTeam')}
        inputMode="numeric"
      />
      {/* With teams, the places are the two teams: no separate number of places. */}
      {f.playersPerTeam.trim() ? null : (
        <Field
          label={t('community.form.capacity')}
          placeholder="Ex. 10"
          value={f.capacity}
          onChangeText={set('capacity')}
          inputMode="numeric"
        />
      )}
      <Field
        label={t('community.form.notes')}
        placeholder={t('community.form.notesPlaceholder')}
        value={f.notes}
        onChangeText={set('notes')}
        multiline
        numberOfLines={3}
        maxLength={500}
      />
      <Text style={type.small}>{t('community.form.membersTold')}</Text>
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </Screen>
  );
}
