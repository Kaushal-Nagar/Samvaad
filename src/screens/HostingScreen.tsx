import React, {useEffect} from 'react';
import {Alert, ScrollView, StyleSheet, View} from 'react-native';
import {observer} from 'mobx-react-lite';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Network, RefreshCw, Square} from 'lucide-react-native';
import {Text} from '../components/AppText';
import {Avatar} from '../components/Avatar';
import {StatusDot} from '../components/Badge';
import {Button} from '../components/Button';
import {Card} from '../components/Card';
import {PulseRings} from '../components/PulseRings';
import {CallAlertsCard} from '../components/CallAlertsCard';
import {callStore} from '../store/CallStore';
import {identityStore} from '../store/IdentityStore';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';
import {useConfirmLeave} from '../hooks/useBackBehaviour';
import type {RootStackParamList} from '../navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'Hosting'>;

export const HostingScreen = observer(function HostingScreenImpl({navigation}: Props) {
  const store = callStore;
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const insets = useSafeAreaInsets();

  // Opening this screen starts the room (unless this phone is a client in someone else's room).
  useEffect(() => {
    if (callStore.role === 'client') {
      Alert.alert('Already in a room', 'Leave the current room before hosting.');
      navigation.goBack();
      return;
    }
    if (!callStore.server) {
      callStore.startHost();
    }
  }, [navigation]);

  useConfirmLeave(navigation, {
    shouldConfirm: () => callStore.server != null,
    title: 'Stop hosting?',
    message: 'The room closes and the connected device is disconnected.',
    confirmText: 'Stop hosting',
    onConfirm: () => callStore.stopHost(),
  });

  const status =
    store.connectionState === 'connected'
      ? {color: colors.success, text: `${store.peerName ?? 'A device'} joined`}
      : store.connectionState === 'reconnecting'
        ? {color: colors.warning, text: `${store.peerName ?? 'Device'} reconnecting…`}
        : {color: colors.warning, text: 'Waiting for someone to join…'};
  const someoneIn = store.connectionState === 'connected';

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 24}]}>
      <View style={styles.hero}>
        <PulseRings size={220} color={someoneIn ? colors.success : colors.primary} active={store.server != null}>
          <Avatar name={identityStore.name} size={84} ringColor={colors.background} />
        </PulseRings>
        <Text style={styles.name}>{identityStore.name}</Text>
        <Text style={styles.sub}>
          {store.server ? 'Visible to devices on this Wi-Fi' : 'Starting room…'}
        </Text>
      </View>

      <Card style={styles.status}>
        <StatusDot color={status.color} />
        <Text style={styles.statusText}>{status.text}</Text>
      </Card>

      {store.server ? (
        <Card style={styles.gap}>
          <Text style={styles.label}>ROOM CODE</Text>
          <Text style={styles.code} selectable testID="room-id">
            {store.server.roomId}
          </Text>
          <View style={styles.divider} />
          <View style={styles.rowBetween}>
            <View style={styles.row}>
              <Network color={colors.textMuted} size={16} />
              <Text style={styles.label}>CONNECTION</Text>
            </View>
            <Button title="Refresh" icon={RefreshCw} variant="ghost" compact onPress={store.refreshIps} />
          </View>
          {store.server.ips.length === 0 ? (
            <Text style={[styles.sub, {color: colors.danger}]}>No LAN address. Join Wi-Fi or enable hotspot.</Text>
          ) : (
            store.server.ips.map(ip => (
              <View key={ip.interface + ip.ip} style={styles.rowBetween}>
                <Text style={styles.ip} selectable>
                  {ip.ip}:{store.server!.port}
                </Text>
                <Text style={styles.sub}>{ip.interface}</Text>
              </View>
            ))
          )}
        </Card>
      ) : null}

      <CallAlertsCard compact />

      <Button
        title="Stop hosting"
        icon={Square}
        variant="danger"
        onPress={() => navigation.goBack()}
        testID="stop-server"
      />
    </ScrollView>
  );
});

const makeStyles = ({colors, fonts, spacing}: Theme) =>
  StyleSheet.create({
    root: {flex: 1, backgroundColor: colors.background},
    content: {padding: spacing.lg, gap: spacing.md},
    hero: {alignItems: 'center', marginBottom: spacing.sm},
    name: {fontFamily: fonts.semiBold, fontSize: 22, color: colors.text, marginTop: spacing.sm},
    sub: {fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted},
    status: {flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md},
    statusText: {fontFamily: fonts.medium, fontSize: 14, color: colors.text},
    gap: {gap: spacing.sm},
    label: {fontFamily: fonts.semiBold, fontSize: 11, letterSpacing: 1, color: colors.textMuted},
    code: {fontFamily: fonts.bold, fontSize: 38, letterSpacing: 8, color: colors.primary, textAlign: 'center'},
    divider: {height: 1, backgroundColor: colors.divider, marginVertical: spacing.xs},
    row: {flexDirection: 'row', alignItems: 'center', gap: 6},
    rowBetween: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
    ip: {fontFamily: fonts.medium, fontSize: 17, color: colors.text},
  });
