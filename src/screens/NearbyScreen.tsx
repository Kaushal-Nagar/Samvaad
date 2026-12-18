import React, {useCallback} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {observer} from 'mobx-react-lite';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Keyboard, LogOut, RadioTower, Video, Wifi, WifiOff} from 'lucide-react-native';
import {Text} from '../components/AppText';
import {Avatar} from '../components/Avatar';
import {Button} from '../components/Button';
import {Card} from '../components/Card';
import {Radar} from '../components/Radar';
import {callStore} from '../store/CallStore';
import {identityStore} from '../store/IdentityStore';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';
import {useDoubleBackToExit} from '../hooks/useBackBehaviour';
import type {RootStackParamList} from '../navigation';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export const NearbyScreen = observer(function NearbyScreenImpl() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  useDoubleBackToExit();

  const store = callStore;
  const inRoom =
    store.role === 'client' && (store.connectionState === 'connected' || store.connectionState === 'reconnecting');
  const connecting = store.connectionState === 'connecting';

  // Scan only while this tab is visible and we are not already in a room.
  useFocusEffect(
    useCallback(() => {
      if (!inRoom) {
        callStore.startDiscovery();
      }
      return () => callStore.stopDiscovery();
    }, [inRoom]),
  );

  const join = (serviceName: string) => {
    const h = store.discovered.find(d => d.serviceName === serviceName);
    if (h) {
      store.connect(h.ip, h.port, h.roomId);
    }
  };

  const hostRoom = () => navigation.navigate('Hosting');

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, {paddingTop: insets.top + 12, paddingBottom: 120}]}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.kicker}>You are</Text>
            <Text style={styles.myName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} testID="my-name">
              {identityStore.name}
            </Text>
            <Text style={styles.nameHint}>Auto-generated so nearby devices can find you easily</Text>
          </View>
          <View style={styles.chip}>
            {store.wifiAvailable ? (
              <Wifi color={colors.primaryOnSoft} size={14} />
            ) : (
              <WifiOff color={colors.danger} size={14} />
            )}
            <Text style={styles.chipText}>{store.wifiAvailable ? 'Wi-Fi' : 'No Wi-Fi'}</Text>
          </View>
        </View>

        <View style={styles.radarWrap}>
          <Radar
            size={280}
            selfName={identityStore.name}
            scanning={!inRoom}
            peers={
              inRoom
                ? [{key: 'peer', name: store.peerName ?? 'Host'}]
                : store.discovered.map(h => ({key: h.serviceName, name: h.name}))
            }
            onPick={key => (inRoom ? undefined : join(key))}
          />
          <Text style={styles.hint}>
            {inRoom
              ? `In room with ${store.peerName ?? 'Host'}`
              : store.discovered.length
                ? 'Tap a device to join its room'
                : 'Scanning this network…'}
          </Text>
        </View>

        {inRoom ? (
          <InRoomCard />
        ) : (
          <>
            {store.discovered.map(h => (
              <Card key={h.serviceName} style={styles.hostRow}>
                <Avatar name={h.name} size={44} />
                <View style={styles.flex}>
                  <Text style={styles.hostName}>{h.name}</Text>
                  <Text style={styles.meta}>
                    Room {h.roomId} · {h.ip}
                  </Text>
                </View>
                <Button
                  title="Join"
                  variant="accent"
                  compact
                  loading={connecting}
                  onPress={() => join(h.serviceName)}
                  testID={`join-${h.roomId}`}
                />
              </Card>
            ))}
            <Pressable
              onPress={() => navigation.navigate('ManualConnect')}
              style={styles.manual}
              accessibilityRole="button"
              testID="manual-connect">
              <Keyboard color={colors.primary} size={16} />
              <Text style={styles.manualText}>Enter IP address manually</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      {!inRoom ? (
        <Pressable
          onPress={hostRoom}
          accessibilityRole="button"
          accessibilityLabel="Host a room"
          testID="host-fab"
          style={({pressed}) => [styles.fab, pressed && {opacity: 0.85}]}>
          <RadioTower color={colors.primaryText} size={18} />
          <Text style={styles.fabText}>Host a room</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const InRoomCard = observer(function InRoomCardImpl() {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const store = callStore;
  const reconnecting = store.connectionState === 'reconnecting';
  return (
    <Card style={styles.roomCard}>
      <View style={styles.hostRowInner}>
        <Avatar name={store.peerName ?? 'Host'} size={48} />
        <View style={styles.flex}>
          <Text style={styles.hostName}>{store.peerName ?? 'Host'}</Text>
          <Text style={styles.meta}>
            Room {store.roomId ?? ''} · {store.peer ?? ''}
          </Text>
        </View>
      </View>
      {reconnecting ? (
        <View style={styles.reconnect}>
          <ActivityIndicator color={colors.warning} />
          <Text style={styles.meta}>Connection lost. Retrying (attempt {store.reconnectAttempt})…</Text>
        </View>
      ) : null}
      <Button
        title="Start video call"
        icon={Video}
        onPress={store.startCall}
        disabled={reconnecting}
        loading={store.busy}
        testID="start-call"
      />
      <Button title="Leave room" icon={LogOut} variant="danger" onPress={store.disconnect} />
    </Card>
  );
});

const makeStyles = ({colors, fonts, radii, spacing}: Theme) =>
  StyleSheet.create({
    root: {flex: 1, backgroundColor: colors.background},
    content: {paddingHorizontal: spacing.lg, gap: spacing.md},
    header: {flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8},
    kicker: {fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted},
    myName: {fontFamily: fonts.semiBold, fontSize: 22, color: colors.text},
    nameHint: {fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted, marginTop: 2},
    headerText: {flex: 1, minWidth: 0},
    chip: {
      flexShrink: 0,
      marginTop: 4,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primarySoft,
      borderRadius: radii.pill,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    chipText: {fontFamily: fonts.semiBold, fontSize: 12, color: colors.primaryOnSoft},
    radarWrap: {alignItems: 'center', marginVertical: spacing.sm},
    hint: {fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted, marginTop: spacing.sm},
    hostRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md},
    hostRowInner: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
    flex: {flex: 1},
    hostName: {fontFamily: fonts.semiBold, fontSize: 15, color: colors.text},
    meta: {fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted},
    manual: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: spacing.md},
    manualText: {fontFamily: fonts.medium, fontSize: 14, color: colors.primary},
    roomCard: {gap: spacing.md},
    reconnect: {flexDirection: 'row', alignItems: 'center', gap: spacing.sm},
    fab: {
      position: 'absolute',
      alignSelf: 'center',
      bottom: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.primaryFill,
      borderRadius: radii.pill,
      paddingHorizontal: 22,
      paddingVertical: 14,
      elevation: 8,
      shadowColor: colors.shadow,
      shadowOpacity: 0.25,
      shadowRadius: 10,
      shadowOffset: {width: 0, height: 4},
    },
    fabText: {fontFamily: fonts.semiBold, fontSize: 15, color: colors.primaryText},
  });
