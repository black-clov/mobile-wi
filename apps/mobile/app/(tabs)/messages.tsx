import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CalendarDays, FileText, Send } from '@/components/icons';
import {
  Avatar,
  BackHeader,
  Banner,
  Button,
  ErrorView,
  Loading,
  styles,
  type,
} from '@/components/ui';
import { api, errorMessage, unwrap } from '@/lib/api';
import { conversationKey } from '@/lib/community';
import { formatDate, formatPostTime, initials } from '@/lib/format';

/** Messages refresh every few seconds while the screen is open. */
const POLL_MS = 5000;

/** V1 intranet · "Écrire à mon contact RH": private in-app thread with HR. */
export default function Messages() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const scroll = useRef<ScrollView>(null);
  const thread = useQuery({
    queryKey: conversationKey,
    queryFn: () => unwrap(api.GET('/api/v1/me/conversation')),
    refetchInterval: POLL_MS,
  });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (thread.isLoading) return <Loading />;
  if (thread.error || !thread.data)
    return (
      <ErrorView
        message={thread.error ? errorMessage(thread.error, t('common.error')) : undefined}
        onRetry={() => void thread.refetch()}
      />
    );
  const { contact, messages } = thread.data;
  const contactName = contact?.name ?? t('messages.hrTeam');

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const m = await unwrap(api.POST('/api/v1/me/conversation/messages', { body: { body } }));
      qc.setQueryData(conversationKey, { ...thread.data, messages: [...messages, m] });
      setText('');
    } catch (e) {
      setError(errorMessage(e, t('common.error')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        // Android too: with edge-to-edge (Expo 54) the window no longer resizes for the keyboard.
        behavior="padding"
      >
        <BackHeader title={t('messages.title')} />
        <View
          style={{
            gap: 12,
            paddingHorizontal: 20,
            paddingBottom: 12,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar text={initials(contactName)} />
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>{contactName}</Text>
              {contact?.jobTitle ? <Text style={type.small}>{contact.jobTitle}</Text> : null}
              {contact?.backup && !contact.awayUntil ? (
                <Text style={type.small}>
                  {t('messages.backup', { name: contact.backup.name })}
                </Text>
              ) : null}
            </View>
          </View>
          {contact?.awayUntil && contact.backup ? (
            <Banner tone="info">
              {t('messages.away', {
                name: contactName.split(' ')[0],
                date: formatDate(contact.awayUntil),
                backup: contact.backup.name,
              })}
            </Banner>
          ) : null}
          {/* Screen 8 shortcuts: request a document, book a call (both are tracked requests). */}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button
                label={t('messages.askDocument')}
                variant="outline"
                compact
                icon={<FileText size={18} color={colors.text} />}
                onPress={() => router.push('/requests/new?category=hr' as Href)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={t('messages.bookCall')}
                variant="outline"
                compact
                icon={<CalendarDays size={18} color={colors.text} />}
                onPress={() => router.push('/requests/new?code=hr_call' as Href)}
              />
            </View>
          </View>
        </View>

        <ScrollView
          ref={scroll}
          contentContainerStyle={{ padding: 20, gap: 12, flexGrow: 1 }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          accessibilityLiveRegion="polite"
          aria-live="polite"
        >
          <Text style={[type.small, { textAlign: 'center' }]}>{t('messages.privacy')}</Text>
          {messages.length === 0 ? (
            <Text style={[type.muted, { textAlign: 'center', marginTop: 24 }]}>
              {t('messages.empty', { name: contactName.split(' ')[0] })}
            </Text>
          ) : null}
          {messages.map((m) => (
            <View
              key={m.id}
              style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 4 }}
            >
              <View
                style={{
                  backgroundColor: m.mine ? colors.navy : colors.surface,
                  borderWidth: m.mine ? 0 : 1,
                  borderColor: colors.border,
                  borderRadius: 18,
                  borderBottomEndRadius: m.mine ? 4 : 18,
                  borderBottomStartRadius: m.mine ? 18 : 4,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={[type.body, { color: m.mine ? colors.textOnDark : colors.text }]}
                  selectable
                >
                  {m.body}
                </Text>
              </View>
              <Text style={[type.small, { alignSelf: m.mine ? 'flex-end' : 'flex-start' }]}>
                {m.mine ? t('messages.you') : m.author.name} · {formatPostTime(m.createdAt, t)}
              </Text>
            </View>
          ))}
        </ScrollView>
        {error ? (
          <View style={{ paddingHorizontal: 16 }}>
            <Banner tone="danger">{error}</Banner>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <TextInput
            accessibilityLabel={t('messages.placeholder')}
            placeholder={t('messages.placeholder')}
            placeholderTextColor={colors.textMuted}
            value={text}
            onChangeText={setText}
            maxLength={2000}
            multiline
            style={[
              styles.input,
              {
                flex: 1,
                borderRadius: 24,
                minHeight: 50,
                maxHeight: 140,
                paddingTop: 14,
                fontSize: 15,
                backgroundColor: colors.background,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('messages.send')}
            accessibilityState={{ disabled: busy || !text.trim() }}
            disabled={busy || !text.trim()}
            onPress={() => void send()}
            style={({ pressed }) => ({
              width: 52,
              height: 52,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.accentPressed : colors.accent,
              opacity: busy || !text.trim() ? 0.5 : 1,
            })}
          >
            <Send size={22} color={colors.accentText} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
