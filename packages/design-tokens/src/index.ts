/**
 * WIRKY Connect design tokens: the WIRKY Group brand identity (wirkygroup.com).
 * Brand palette: yellow #FDBB30 (hover #E5A820), near-black #171717 / #212121, cream #FDF1E1,
 * light grey #F5F5F5 / #F4F4F4, white, secondary text #5F5270 / #6B7280. Font: Poppins.
 * Yellow is used as a fill (with near-black text) or on dark backgrounds, never as text on light
 * backgrounds (WCAG AA contrast, NF-06). Green/red are kept only to signal success and errors.
 * Used by the Expo app (React Native styles) and the back-office (Tailwind theme).
 */

export const colors = {
  // Dark brand surfaces (hero cards, tab bar)
  navy: '#171717',
  navySoft: '#212121',
  navyLine: 'rgba(255,255,255,0.14)',
  // Light surfaces
  background: '#F5F5F5',
  surface: '#FFFFFF',
  border: 'rgba(23,23,23,0.10)',
  borderStrong: 'rgba(23,23,23,0.28)',
  // Text
  text: '#171717',
  textMuted: '#5F5270',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: 'rgba(255,255,255,0.72)',
  // Brand accent
  accent: '#FDBB30',
  accentPressed: '#E5A820',
  accentOnDark: '#FDBB30',
  accentSoft: '#FDF1E1',
  /** Text and icons placed on the accent or on accentSoft. */
  accentText: '#171717',
  // Status (functional only)
  success: '#1E7A55',
  successSoft: '#E1F2EA',
  successText: '#17603F',
  danger: '#B42318',
  dangerSoft: '#FDE8E7',
  info: '#212121',
  infoSoft: '#F4F4F4',
  neutralSoft: '#F4F4F4',
} as const;

export const fonts = {
  heading: 'Poppins_700Bold',
  headingMedium: 'Poppins_600SemiBold',
  body: 'Poppins_400Regular',
  bodyMedium: 'Poppins_500Medium',
  bodySemiBold: 'Poppins_600SemiBold',
  bodyBold: 'Poppins_700Bold',
  /** CSS font stacks for the web back-office. */
  webHeading: "'Poppins', system-ui, sans-serif",
  webBody: "'Poppins', system-ui, sans-serif",
} as const;

export const fontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  '2xl': 28,
  '3xl': 34,
} as const;

export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

/** Minimum touch target (NF-06). */
export const touchTarget = 44;

export const tokens = { colors, fonts, fontSizes, spacing, radii, touchTarget } as const;
export type Tokens = typeof tokens;
export default tokens;
