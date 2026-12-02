import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json for native (Android) builds, used for QA testing (the PWA ignores this).
 * - Plain HTTP is allowed only when the build points to an http:// API (a local stack reached from an
 *   emulator at 10.0.2.2). Builds for Railway staging use HTTPS and keep cleartext traffic blocked.
 * - Increase `android.versionCode` (app.json) and `version` for every APK sent to QA.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
  return {
    ...(config as ExpoConfig),
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-build-properties',
        { android: { usesCleartextTraffic: apiUrl.startsWith('http://') } },
      ],
    ],
  };
};
