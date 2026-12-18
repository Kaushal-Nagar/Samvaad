import React from 'react';
import {Modal, Pressable, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Bluetooth, Check, Headphones, Smartphone, Volume2, type LucideIcon} from 'lucide-react-native';
import {Text} from '../../components/AppText';
import type {AudioRouteId, AudioRoutes} from '../../native/P2PCall';
import {callColors, fonts, radii, spacing} from '../../theme/tokens';

const ICONS: Record<AudioRouteId, LucideIcon> = {
  speaker: Volume2,
  earpiece: Smartphone,
  wired: Headphones,
  bluetooth: Bluetooth,
};

interface Props {
  visible: boolean;
  routes: AudioRoutes;
  onSelect: (id: AudioRouteId) => void;
  onClose: () => void;
}

/** Bottom sheet listing available audio outputs (speaker / phone / headphones / Bluetooth). */
export function AudioRouteSheet({visible, routes, onSelect, onClose}: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close audio output" />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + spacing.lg}]}>
        <View style={styles.handle} />
        <Text style={styles.title}>Audio output</Text>
        {routes.routes.map(r => {
          const Icon = ICONS[r.id] ?? Volume2;
          const on = r.id === routes.selected;
          return (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityState={{selected: on}}
              onPress={() => onSelect(r.id)}
              testID={`route-${r.id}`}
              style={({pressed}) => [styles.row, on && styles.rowOn, pressed && {opacity: 0.75}]}>
              <Icon color={on ? callColors.accent : callColors.text} size={22} />
              <Text style={[styles.label, on && {color: callColors.accent}]}>{r.label}</Text>
              {on ? <Check color={callColors.accent} size={20} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.45)'},
  sheet: {
    backgroundColor: callColors.surface,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderColor: callColors.border,
  },
  handle: {alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.25)', marginBottom: spacing.md},
  title: {fontFamily: fonts.semiBold, fontSize: 16, color: callColors.text, marginBottom: spacing.sm},
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 14, paddingHorizontal: spacing.md, borderRadius: radii.button},
  rowOn: {backgroundColor: callColors.surfaceAlt},
  label: {flex: 1, fontFamily: fonts.medium, fontSize: 15, color: callColors.text},
});
