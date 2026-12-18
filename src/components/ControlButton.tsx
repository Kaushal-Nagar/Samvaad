import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import type {LucideIcon} from 'lucide-react-native';
import {Text} from './AppText';
import {callColors, fonts} from '../theme/tokens';

interface Props {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  /** false renders the "off" style (white disc, dark icon). */
  active?: boolean;
  tone?: 'default' | 'danger' | 'accept';
  size?: number;
  testID?: string;
}

/** Round in-call control; the call layer is always dark, so it uses callColors. */
export function ControlButton({label, icon: Icon, onPress, active = true, tone = 'default', size = 60, testID}: Props) {
  const bg =
    tone === 'danger' ? callColors.danger : tone === 'accept' ? callColors.success : active ? callColors.control : '#FFFFFF';
  const fg = tone === 'default' && !active ? callColors.surface : '#FFFFFF';
  return (
    <View style={styles.wrap}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({pressed}) => [
          styles.circle,
          {width: size, height: size, borderRadius: size / 2, backgroundColor: bg},
          pressed && styles.pressed,
        ]}>
        <Icon color={fg} size={Math.round(size * 0.42)} strokeWidth={2.2} />
      </Pressable>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {alignItems: 'center', width: 78},
  circle: {alignItems: 'center', justifyContent: 'center'},
  pressed: {opacity: 0.75},
  label: {marginTop: 6, color: callColors.text, fontFamily: fonts.regular, fontSize: 11},
});
