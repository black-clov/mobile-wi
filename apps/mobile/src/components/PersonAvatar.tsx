import { colors, fonts } from '@wirky/design-tokens';
import { Image, Text, View } from 'react-native';

/** A colleague's profile photo, or the first letter of their first name on a dark circle. */
export function PersonAvatar({
  firstName,
  photoUrl,
  size = 32,
}: {
  firstName: string;
  photoUrl?: string | null;
  size?: number;
}) {
  const ring = { width: size, height: size, borderRadius: size / 2 };
  if (photoUrl)
    return (
      <Image
        source={{ uri: photoUrl }}
        accessibilityIgnoresInvertColors
        style={[ring, { backgroundColor: colors.neutralSoft }]}
      />
    );
  return (
    <View
      style={[
        ring,
        { backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Text
        style={{ fontFamily: fonts.bodyBold, fontSize: size * 0.42, color: colors.accentOnDark }}
      >
        {firstName.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}
