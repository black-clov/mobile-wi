import { colors, fonts } from '@wirky/design-tokens';
import { router, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUnreadMessages, type Welcome } from '@/lib/community';
import { formatFullDate, initials } from '@/lib/format';
import { Megaphone } from './icons';
import { Logo } from './Logo';
import { Button, ProgressBar, styles, type } from './ui';

/**
 * V1 intranet · screen 1 "Bienvenue chez WIRKY": before day one, the new joiner sees their start date,
 * job, their HR contact (with a personal note) and what is left in their onboarding file.
 */
export function WelcomeScreen({ data }: { data: Welcome }) {
  const { t, i18n } = useTranslation();
  const contact = data.hrContact;
  const ob = data.onboarding;
  const contactFirstName = contact?.name.split(' ')[0] ?? '';
  const unread = useUnreadMessages().data?.unread ?? 0;
  const messageLabel =
    t('welcome.message', { name: contactFirstName }) +
    (unread > 0 ? ' · ' + t('messages.unread', { count: unread }) : '');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }} edges={['top']}>
      <View style={[styles.frame, { flex: 1 }]}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 24 }}>
          <Logo />
          <View style={{ gap: 8, marginTop: 6 }}>
            <Text style={[type.label, { color: colors.accentOnDark }]}>{t('welcome.kicker')}</Text>
            <Text
              style={[type.h1, { color: colors.textOnDark, fontSize: 34, lineHeight: 40 }]}
              accessibilityRole="header"
            >
              {t('welcome.title', { name: data.firstName })}
            </Text>
            <Text
              style={[type.body, { color: colors.textOnDarkMuted, fontSize: 17, lineHeight: 25 }]}
            >
              {data.arrival === 'today'
                ? t(data.jobTitle ? 'welcome.firstDayToday' : 'welcome.firstDayTodayNoJob', {
                    job: data.jobTitle,
                  })
                : data.startDate
                  ? t(data.jobTitle ? 'welcome.startsOn' : 'welcome.startsOnNoJob', {
                      date: formatFullDate(data.startDate),
                      job: data.jobTitle,
                    })
                  : t('welcome.noDate')}
            </Text>
          </View>

          {contact ? (
            <View
              style={{ backgroundColor: colors.navySoft, borderRadius: 18, padding: 18, gap: 14 }}
            >
              <Text style={[type.label, { color: colors.textOnDarkMuted }]}>
                {t('welcome.hrContact')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 999,
                    backgroundColor: colors.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{ fontFamily: fonts.bodyBold, fontSize: 18, color: colors.accentText }}
                  >
                    {initials(contact.name)}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.bodyStrong, { color: colors.textOnDark, fontSize: 18 }]}>
                    {contact.name}
                  </Text>
                  {contact.jobTitle ? (
                    <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
                      {contact.jobTitle}
                    </Text>
                  ) : null}
                </View>
              </View>
              {contact.welcomeNote ? (
                <Text
                  style={[
                    type.body,
                    { color: colors.textOnDarkMuted, fontSize: 16, lineHeight: 24 },
                  ]}
                >
                  {i18n.language === 'fr'
                    ? '« ' + contact.welcomeNote + ' »'
                    : '“' + contact.welcomeNote + '”'}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={messageLabel}
                onPress={() => router.push('/messages' as Href)}
                style={({ pressed }) => ({
                  minHeight: 52,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderColor: colors.accentOnDark,
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: pressed ? colors.navy : 'transparent',
                })}
              >
                <Text
                  style={{ fontFamily: fonts.bodyBold, fontSize: 17, color: colors.accentOnDark }}
                >
                  {t('welcome.message', { name: contactFirstName })}
                </Text>
                {unread > 0 ? (
                  <View
                    style={{
                      minWidth: 24,
                      height: 24,
                      paddingHorizontal: 6,
                      borderRadius: 999,
                      backgroundColor: colors.accent,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{ fontFamily: fonts.bodyBold, fontSize: 13, color: colors.accentText }}
                    >
                      {unread}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
          ) : null}

          {ob ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t('welcome.beforeFirstDay')}, ${t('welcome.progress', { done: ob.done, total: ob.total })}`}
              onPress={() => router.push('/onboarding' as Href)}
              style={{ backgroundColor: colors.navySoft, borderRadius: 18, padding: 18, gap: 12 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[type.bodyStrong, { color: colors.textOnDark, fontSize: 17 }]}>
                  {t('welcome.beforeFirstDay')}
                </Text>
                <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
                  {t('welcome.progress', { done: ob.done, total: ob.total })}
                </Text>
              </View>
              <ProgressBar
                value={ob.total ? ob.done / ob.total : 0}
                dark
                label={t('welcome.beforeFirstDay')}
              />
              <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
                {ob.remaining.length
                  ? t('welcome.leftToDo', { items: ob.remaining.join(', ').toLowerCase() })
                  : t('welcome.allDone')}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('welcome.feedTitle')}. ${t('welcome.feedHelp')}`}
            onPress={() => router.push('/feed' as Href)}
            style={{
              backgroundColor: colors.navySoft,
              borderRadius: 18,
              padding: 18,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <Megaphone size={24} color={colors.accentOnDark} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[type.bodyStrong, { color: colors.textOnDark, fontSize: 17 }]}>
                {t('welcome.feedTitle')}
              </Text>
              <Text style={[type.body, { color: colors.textOnDarkMuted }]}>
                {t('welcome.feedHelp')}
              </Text>
            </View>
          </Pressable>
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingBottom: 16, paddingTop: 8 }}>
          {data.hasFirstDayPlan ? (
            <Button
              label={t('welcome.seeFirstDay')}
              onPress={() => router.push('/first-day' as Href)}
            />
          ) : (
            <Button
              label={t('welcome.completeFile')}
              onPress={() => router.push('/onboarding' as Href)}
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}
