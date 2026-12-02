/**
 * Small UI kit built on the design tokens, matching the App Screens mock-ups.
 * Accessibility (NF-06): every control has a role and label, touch targets are ≥ 44 px,
 * text scales with the system font size, and layout uses start/end (RTL-ready).
 */
import { colors, fonts, radii, touchTarget } from '@wirky/design-tokens';
import { router } from 'expo-router';
import { Check, ChevronLeft } from './icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export { colors };

export const type = StyleSheet.create({
  h1: {
    fontFamily: fonts.heading,
    fontSize: 30,
    lineHeight: 36,
    color: colors.text,
    letterSpacing: -0.3,
  },
  h2: { fontFamily: fonts.heading, fontSize: 22, lineHeight: 28, color: colors.text },
  h3: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 24, color: colors.text },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.text },
  bodyStrong: { fontFamily: fonts.bodySemiBold, fontSize: 16, lineHeight: 22, color: colors.text },
  muted: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.textMuted },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
});

export function Screen({
  children,
  scroll = true,
  footer,
  padded = true,
  outsideTabs = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  padded?: boolean;
  /**
   * Screens without the tab bar (privacy notice…): keep clear of Android's navigation bar, which the app draws
   * under (edge to edge). Inside the tabs, the tab bar already does it.
   */
  outsideTabs?: boolean;
}) {
  const content = <View style={[styles.content, padded && styles.padded]}>{children}</View>;
  return (
    <SafeAreaView style={styles.screen} edges={outsideTabs ? ['top', 'bottom'] : ['top']}>
      <View style={styles.frame}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </SafeAreaView>
  );
}

export function BackHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.backHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={styles.roundButton}
      >
        <ChevronLeft size={22} color={colors.text} />
      </Pressable>
      <Text style={[type.bodyStrong, { fontSize: 18 }]} accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function NavyCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.navyCard, style]}>{children}</View>;
}

export function SoftCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.softCard, style]}>{children}</View>;
}

export function Divider({ dark }: { dark?: boolean }) {
  return (
    <View
      style={{
        height: 1,
        backgroundColor: dark ? colors.navyLine : colors.border,
        marginVertical: 12,
      }}
    />
  );
}

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
  compact,
  accessibilityHint,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  accessibilityHint?: string;
  /** When several buttons share a label, name what each acts on ("Rejoindre · Club running"). */
  accessibilityLabel?: string;
}) {
  const v = buttonVariants[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        v.container,
        pressed && !off && v.pressed,
        off && styles.buttonDisabled,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={v.text.color as string} /> : icon}
      <Text style={[styles.buttonText, compact && { fontSize: 16 }, v.text]}>{label}</Text>
    </Pressable>
  );
}

const buttonVariants: Record<
  ButtonVariant,
  { container: ViewStyle; pressed: ViewStyle; text: TextStyle }
> = {
  primary: {
    container: { backgroundColor: colors.accent },
    pressed: { backgroundColor: colors.accentPressed },
    text: { color: colors.accentText },
  },
  outline: {
    container: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.accent },
    pressed: { backgroundColor: colors.accentSoft },
    text: { color: colors.accentText },
  },
  ghost: {
    container: { backgroundColor: 'transparent' },
    pressed: { backgroundColor: colors.neutralSoft },
    text: { color: colors.accentText },
  },
  danger: {
    container: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.danger },
    pressed: { backgroundColor: colors.dangerSoft },
    text: { color: colors.danger },
  },
};

type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent';
const pillTones: Record<PillTone, { bg: string; fg: string }> = {
  success: { bg: colors.successSoft, fg: colors.successText },
  warning: { bg: colors.accentSoft, fg: colors.accentText },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.text },
  neutral: { bg: colors.neutralSoft, fg: colors.textMuted },
  accent: { bg: colors.accentOnDark, fg: colors.navy },
};

export function Pill({ label, tone = 'info' }: { label: string; tone?: PillTone }) {
  const c = pillTones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: c.bg }]}>
      <Text style={[styles.pillText, { color: c.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Choice chip (e.g. Full / Half / Off, On site / Remote). */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** Status circle from the mock-ups: green check (done), orange ring (next/to do), grey ring (later). */
export function StatusDot({
  state,
  size = 30,
}: {
  state: 'done' | 'next' | 'later' | 'error';
  size?: number;
}) {
  if (state === 'done') {
    return (
      <View style={[styles.dot, { width: size, height: size, backgroundColor: colors.success }]}>
        <Check size={size * 0.55} color="#fff" strokeWidth={3} />
      </View>
    );
  }
  const ring =
    state === 'next' ? colors.accent : state === 'error' ? colors.danger : colors.borderStrong;
  const fill =
    state === 'next' ? colors.accentSoft : state === 'error' ? colors.dangerSoft : 'transparent';
  return (
    <View
      style={[
        styles.dot,
        { width: size, height: size, borderWidth: 3, borderColor: ring, backgroundColor: fill },
      ]}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  ...props
}: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={type.bodyStrong} nativeID={`label-${label}`}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityLabelledBy={`label-${label}`}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error ? { borderColor: colors.danger } : null]}
        {...props}
      />
      {error ? (
        <Text style={[type.small, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={type.small}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Banner({
  tone,
  title,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info';
  title?: string;
  children?: ReactNode;
}) {
  const c = {
    success: [colors.successSoft, colors.successText],
    warning: [colors.accentSoft, colors.accentText],
    danger: [colors.dangerSoft, colors.danger],
    info: [colors.infoSoft, colors.text],
  }[tone];
  return (
    <View style={[styles.banner, { backgroundColor: c[0] }]} accessibilityRole="alert">
      {title ? <Text style={[type.bodyStrong, { color: c[1] }]}>{title}</Text> : null}
      {typeof children === 'string' ? (
        <Text style={[type.body, { color: c[1] }]}>{children}</Text>
      ) : (
        children
      )}
    </View>
  );
}

export function Avatar({ text, dark }: { text: string; dark?: boolean }) {
  return (
    <View
      style={[
        styles.avatar,
        dark
          ? { backgroundColor: colors.navySoft }
          : { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
      ]}
    >
      <Text
        style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: dark ? '#fff' : colors.text }}
      >
        {text}
      </Text>
    </View>
  );
}

/** `label` is the accessible name read by screen readers (e.g. "Avant votre premier jour"). */
export function ProgressBar({
  value,
  dark,
  label,
}: {
  value: number;
  dark?: boolean;
  label: string;
}) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={[
        styles.progressTrack,
        { backgroundColor: dark ? colors.navyLine : colors.neutralSoft },
      ]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      aria-label={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View
        style={[
          styles.progressFill,
          { width: `${pct * 100}%`, backgroundColor: dark ? colors.accentOnDark : colors.accent },
        ]}
      />
    </View>
  );
}

export function Loading() {
  const { t } = useTranslation();
  return (
    <View style={[styles.center, { gap: 12 }]} accessibilityLabel={t('common.loading')}>
      <ActivityIndicator color={colors.accent} size="large" />
      <Text style={type.muted}>{t('common.loading')}</Text>
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.center, { gap: 12 }]}>
      <Text style={[type.body, { textAlign: 'center' }]}>{message ?? t('common.error')}</Text>
      {onRetry ? (
        <Button label={t('common.retry')} variant="outline" onPress={onRetry} compact />
      ) : null}
    </View>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: touchTarget }}
    >
      <View
        style={[
          styles.checkbox,
          checked && { backgroundColor: colors.accent, borderColor: colors.accent },
        ]}
      >
        {checked ? <Check size={16} color={colors.accentText} strokeWidth={3} /> : null}
      </View>
      <Text style={[type.body, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  frame: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  content: { flex: 1, gap: 16 },
  padded: { paddingHorizontal: 20, paddingTop: 16 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    backgroundColor: colors.background,
  },
  backHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 4 },
  roundButton: {
    width: touchTarget + 4,
    height: touchTarget + 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  navyCard: { backgroundColor: colors.navy, borderRadius: radii.lg, padding: 20 },
  softCard: { backgroundColor: colors.accentSoft, borderRadius: radii.lg, padding: 18 },
  button: {
    minHeight: 56,
    borderRadius: radii.md + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  buttonCompact: { minHeight: touchTarget, paddingHorizontal: 16, borderRadius: radii.md },
  buttonText: { fontFamily: fonts.bodyBold, fontSize: 18 },
  buttonDisabled: { opacity: 0.5 },
  pill: {
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: 'flex-start',
  },
  pillText: { fontFamily: fonts.bodySemiBold, fontSize: 14 },
  chip: {
    minHeight: touchTarget,
    minWidth: 56,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  chipText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.text },
  chipTextSelected: { fontFamily: fonts.bodyBold, color: colors.accentText },
  dot: { borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  input: {
    minHeight: 52,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.text,
  },
  banner: { borderRadius: radii.md, padding: 14, gap: 4 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: { height: 12, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, minHeight: 200 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/**
 * On/off switch in the WIRKY brand (yellow track when on, white knob). Replaces the platform Switch,
 * whose web version paints the knob teal-green.
 */
export function Toggle({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      aria-checked={value}
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      style={{
        width: 50,
        height: 30,
        borderRadius: 999,
        padding: 3,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
        backgroundColor: value ? colors.accent : colors.borderStrong,
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 999,
          backgroundColor: colors.surface,
          boxShadow: '0 1px 2px rgba(23,23,23,0.25)',
        }}
      />
    </Pressable>
  );
}
