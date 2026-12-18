import React from 'react';
import {ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import type {LucideIcon} from 'lucide-react-native';
import {Text} from './AppText';
import {useTheme} from '../theme/ThemeContext';

type Variant = 'primary' | 'accent' | 'outline' | 'danger' | 'ghost';

interface Props {
  title: string;
  onPress: () => void;
  variant?: Variant;
  icon?: LucideIcon;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Button({title, onPress, variant = 'primary', icon: Icon, disabled, loading, compact, style, testID}: Props) {
  const {colors, fonts, radii} = useTheme();
  const v = {
    primary: {bg: colors.primaryFill, border: colors.primaryFill, fg: colors.primaryText},
    accent: {bg: colors.accent, border: colors.accentBorder, fg: colors.accentText},
    outline: {bg: 'transparent', border: colors.primary, fg: colors.primary},
    danger: {bg: 'transparent', border: colors.danger, fg: colors.danger},
    ghost: {bg: 'transparent', border: 'transparent', fg: colors.primary},
  }[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={disabled || loading}
      style={({pressed}) => [
        styles.base,
        {
          height: compact ? 36 : 48,
          paddingHorizontal: compact ? 14 : 22,
          borderRadius: radii.button,
          backgroundColor: v.bg,
          borderColor: v.border,
        },
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {Icon ? <Icon color={v.fg} size={compact ? 16 : 18} strokeWidth={2.2} /> : null}
          <Text style={{color: v.fg, fontFamily: fonts.medium, fontSize: compact ? 13 : 15}}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {borderWidth: 1, alignItems: 'center', justifyContent: 'center'},
  row: {flexDirection: 'row', alignItems: 'center', gap: 8},
  disabled: {opacity: 0.5},
  pressed: {opacity: 0.8},
});
