import { useQueryClient } from '@tanstack/react-query';
import { KUDOS_EMOJI, KUDOS_KINDS, type KudosKind } from '@wirky/shared';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { Check } from '@/components/icons';
import {
  BackHeader,
  Banner,
  Button,
  Card,
  Chip,
  colors,
  Field,
  Screen,
  type,
} from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { feedKey } from '@/lib/community';
import { sendKudos, useColleagues, type Colleague } from '@/lib/fan';

/** V1 intranet · screen 11: send kudos to a colleague (pick them, the kind of thanks, a message). */
export default function SendKudos() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [colleague, setColleague] = useState<Colleague | null>(null);
  const [kind, setKind] = useState<KudosKind>('thanks');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const results = useColleagues(search);

  const send = async () => {
    if (!colleague) return setError(t('community.pickColleague'));
    if (!body.trim()) return setError(t('community.writeMessage'));
    setBusy(true);
    setError(null);
    try {
      const post = await sendKudos({ colleagueId: colleague.id, kind, body: body.trim() });
      await qc.invalidateQueries({ queryKey: feedKey });
      // The screen stays mounted in the tabs: start from an empty form next time.
      setSearch('');
      setColleague(null);
      setKind('thanks');
      setBody('');
      router.replace(`/feed/${post.id}` as Href);
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={<Button label={t('community.send')} loading={busy} onPress={() => void send()} />}
    >
      <BackHeader title={t('community.sendKudos')} />

      <View style={{ gap: 10 }}>
        <Field
          label={t('community.colleague')}
          placeholder={t('community.searchPlaceholder')}
          value={search}
          autoCorrect={false}
          onChangeText={(v) => {
            setSearch(v);
            setColleague(null);
          }}
          hint={t('community.searchHint')}
        />
        {colleague ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Check size={20} color={colors.success} />
            <Text style={[type.bodyStrong, { flex: 1 }]}>{colleague.name}</Text>
          </Card>
        ) : results.data?.length ? (
          <Card style={{ padding: 0 }}>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('community.colleague')}>
              {results.data.map((c, i) => (
                <Pressable
                  key={c.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: false }}
                  onPress={() => {
                    setColleague(c);
                    setSearch(c.name);
                  }}
                  style={({ pressed }) => ({
                    padding: 14,
                    minHeight: 48,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.border,
                    backgroundColor: pressed ? colors.neutralSoft : 'transparent',
                  })}
                >
                  <Text style={type.bodyStrong}>{c.name}</Text>
                  {c.subtitle ? <Text style={type.small}>{c.subtitle}</Text> : null}
                </Pressable>
              ))}
            </View>
          </Card>
        ) : search.trim().length >= 2 && results.data ? (
          <Text style={type.small}>{t('community.noColleague')}</Text>
        ) : null}
      </View>

      <View style={{ gap: 10 }}>
        <Text style={type.bodyStrong}>{t('community.kind')}</Text>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          accessibilityRole="radiogroup"
          accessibilityLabel={t('community.kind')}
        >
          {KUDOS_KINDS.map((k) => (
            <Chip
              key={k}
              label={`${KUDOS_EMOJI[k]} ${t(`community.kudosKinds.${k}`)}`}
              accessibilityLabel={t(`community.kudosKinds.${k}`)}
              selected={kind === k}
              onPress={() => setKind(k)}
            />
          ))}
        </View>
      </View>

      <Field
        label={t('community.message')}
        placeholder={t('community.messagePlaceholder')}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={500}
        numberOfLines={4}
        hint={t('community.publicHint')}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </Screen>
  );
}
