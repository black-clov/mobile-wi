import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Pill, colors, type } from '@/components/ui';
import { meetupWhen, type Meetup } from '@/lib/clubs';

type Voter = Meetup['going'][number];

function Row({ v, status }: { v: Voter; status: 'yes' | 'no' | 'none' }) {
  const { t } = useTranslation();
  const label =
    status === 'yes'
      ? t('community.yes')
      : status === 'no'
        ? t('community.no')
        : t('community.noAnswer');
  return (
    <View
      accessible
      accessibilityLabel={`${v.name}, ${label}${v.answeredAt ? `, ${meetupWhen(v.answeredAt)}` : ''}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <PersonAvatar firstName={v.firstName} photoUrl={v.photoUrl} size={32} />
      <View style={{ flex: 1 }}>
        <Text style={type.bodyStrong}>{v.name}</Text>
        {v.answeredAt ? <Text style={type.small}>{meetupWhen(v.answeredAt)}</Text> : null}
      </View>
      <Pill
        label={label}
        tone={status === 'yes' ? 'success' : status === 'no' ? 'neutral' : 'warning'}
      />
    </View>
  );
}

/** Organizers only (club leaders): every member's answer, including those who have not answered yet. */
export function MeetupAnswers({ meetup }: { meetup: Meetup }) {
  const { t } = useTranslation();
  if (!meetup.noAnswer) return null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={type.bodyStrong}>{t('community.answersTitle')}</Text>
      <Text style={type.small}>
        {t('community.answersSummary', {
          yes: meetup.going.length,
          no: meetup.notGoing.length,
          none: meetup.noAnswer.length,
        })}
      </Text>
      <View style={{ marginTop: 4 }}>
        {meetup.going.map((v) => (
          <Row key={v.personId} v={v} status="yes" />
        ))}
        {meetup.notGoing.map((v) => (
          <Row key={v.personId} v={v} status="no" />
        ))}
        {meetup.noAnswer.map((v) => (
          <Row key={v.personId} v={v} status="none" />
        ))}
      </View>
    </View>
  );
}
