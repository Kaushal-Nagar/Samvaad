import React, {useCallback, useState} from 'react';
import {AppState, Pressable, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {BatteryCharging, BellRing, Check, ChevronRight, ShieldCheck, type LucideIcon} from 'lucide-react-native';
import {Text} from './AppText';
import {P2PCall, type CallAlertStatus} from '../native/P2PCall';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';

/**
 * Checklist so incoming calls can ring when the app is in the background / screen locked:
 * full-screen call alerts (Android 14+), battery-optimisation exemption, OEM background manager.
 * `compact` hides itself once everything is granted (used on the Hosting screen).
 */
export function CallAlertsCard({compact = false}: {compact?: boolean}) {
  const styles = useStyles(makeStyles);
  const [status, setStatus] = useState<CallAlertStatus | null>(null);
  const refresh = useCallback(() => setStatus(P2PCall.getCallAlertStatus()), []);

  useFocusEffect(
    useCallback(() => {
      refresh();
      const sub = AppState.addEventListener('change', s => s === 'active' && refresh());
      return () => sub.remove();
    }, [refresh]),
  );

  if (!status) {
    return null;
  }
  const allGood = status.fullScreenAllowed && status.batteryUnrestricted;
  if (compact && allGood && !status.oemBackgroundManager) {
    return null;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Ring when the app is closed</Text>
      <Text style={styles.body}>Allow these so incoming calls show a full call screen in the background or on the lock screen.</Text>
      <Row
        icon={BellRing}
        label="Full-screen call alerts"
        done={status.fullScreenAllowed}
        onPress={() => P2PCall.openCallAlertSettings('fullScreen')}
      />
      <Row
        icon={BatteryCharging}
        label="Unrestricted battery"
        done={status.batteryUnrestricted}
        onPress={() => P2PCall.openCallAlertSettings('battery')}
      />
      {status.oemBackgroundManager ? (
        <Row
          icon={ShieldCheck}
          label={`Allow background in ${status.oemBackgroundManager}`}
          hint="This phone pauses background apps. Allow auto-launch and background running."
          onPress={() => P2PCall.openCallAlertSettings('oemBackground')}
        />
      ) : null}
    </View>
  );
}

function Row(props: {icon: LucideIcon; label: string; hint?: string; done?: boolean; onPress: () => void}) {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const {icon: Icon, label, hint, done, onPress} = props;
  return (
    <Pressable
      onPress={onPress}
      disabled={done}
      accessibilityRole="button"
      style={({pressed}) => [styles.row, pressed && {opacity: 0.7}]}>
      <Icon color={done ? colors.success : colors.warning} size={18} />
      <View style={styles.flex}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {done ? <Check color={colors.success} size={18} /> : <ChevronRight color={colors.textMuted} size={18} />}
    </Pressable>
  );
}

const makeStyles = ({colors, fonts, radii, spacing}: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderColor: colors.cardBorder,
      borderWidth: 1,
      borderRadius: radii.card,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    title: {fontFamily: fonts.semiBold, fontSize: 14, color: colors.text},
    body: {fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.textMuted},
    row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm},
    flex: {flex: 1},
    label: {fontFamily: fonts.medium, fontSize: 14, color: colors.text},
    hint: {fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted, marginTop: 2},
  });
