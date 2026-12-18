import React, {type PropsWithChildren} from 'react';
import {View, type StyleProp, type ViewStyle} from 'react-native';
import {useTheme} from '../theme/ThemeContext';

export function Card({children, style}: PropsWithChildren<{style?: StyleProp<ViewStyle>}>) {
  const {colors, radii, spacing} = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder,
          borderWidth: 1,
          borderRadius: radii.card,
          padding: spacing.lg,
        },
        style,
      ]}>
      {children}
    </View>
  );
}
