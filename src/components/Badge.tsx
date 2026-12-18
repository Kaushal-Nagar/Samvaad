import React from 'react';
import {StyleSheet, View} from 'react-native';
import {Text} from './AppText';
import {useTheme} from '../theme/ThemeContext';

export type BadgeTone = 'primary' | 'warning' | 'success' | 'danger' | 'neutral';

/** Small pill, e.g. room status. Colours come from the active theme. */
export function Badge({label, tone = 'primary'}: {label: string; tone?: BadgeTone}) {
  const {colors, fonts} = useTheme();
  const map = {
    primary: {bg: colors.primarySoft, fg: colors.primaryOnSoft},
    warning: {bg: colors.warning, fg: '#FFFFFF'},
    success: {bg: colors.success, fg: '#FFFFFF'},
    danger: {bg: colors.danger, fg: '#FFFFFF'},
    neutral: {bg: colors.surfaceAlt, fg: colors.textSecondary},
  }[tone];
  return (
    <View style={[styles.badge, {backgroundColor: map.bg}]}>
      <Text style={{color: map.fg, fontFamily: fonts.semiBold, fontSize: 11}}>{label}</Text>
    </View>
  );
}

export function StatusDot({color}: {color: string}) {
  return <View style={[styles.dot, {backgroundColor: color}]} />;
}

const styles = StyleSheet.create({
  badge: {alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999},
  dot: {width: 8, height: 8, borderRadius: 4, marginRight: 6},
});
