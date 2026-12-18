import React, {useEffect} from 'react';
import {ActivityIndicator, BackHandler, StatusBar, StyleSheet, View} from 'react-native';
import {Text} from '../components/AppText';
import {observer} from 'mobx-react-lite';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {ControlButton} from '../components/ControlButton';
import {P2PVideoView} from '../native/P2PVideoView';
import {callStore} from '../store/CallStore';
import {Check, PhoneOff, X} from 'lucide-react-native';
import {InCallView} from './call/InCallView';
import {Avatar} from '../components/Avatar';
import {callColors, fonts, radii, spacing} from '../theme/tokens';

const colors = {
  callBackground: callColors.background,
  callSurface: callColors.surface,
  primaryDark: callColors.border,
  primaryOnDark: callColors.accent,
  white: callColors.text,
  mint: callColors.mint,
};

/**
 * Full-screen call UI rendered above navigation whenever a call exists.
 * Dark call palette in the AstroKarma brand colours (#1A1625 / #792983).
 */
export const CallScreen = observer(function CallScreenImpl() {
  const {callState} = callStore;

  // Hardware back must not silently leave a call; it is handled by the on-screen buttons.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);

  return (
    <View style={styles.root} testID="call-screen">
      <StatusBar barStyle="light-content" />
      {callState === 'incoming' ? <IncomingView /> : callState === 'outgoing' ? <OutgoingView /> : <InCallView />}
    </View>
  );
});

const IncomingView = observer(function IncomingViewImpl() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.centerFill, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40}]}>
      <View style={styles.center}>
        <Text style={styles.kicker}>Incoming video call</Text>
        <View style={styles.avatarWrap}>
          <Avatar name={callStore.peerName ?? 'Client'} size={150} ringColor={colors.primaryDark} />
        </View>
        <Text style={styles.peerName}>{callStore.peerName ?? 'Client device'}</Text>
        <Text style={styles.peerSub}>{callStore.incomingFrom ?? ''}</Text>
      </View>
      <View style={styles.answerRow}>
        <ControlButton label="Decline" icon={X} tone="danger" size={68} onPress={callStore.rejectCall} testID="reject-call" />
        <ControlButton label="Accept" icon={Check} tone="accept" size={68} onPress={callStore.acceptCall} testID="accept-call" />
      </View>
    </View>
  );
});

const OutgoingView = observer(function OutgoingViewImpl() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.fill}>
      <P2PVideoView stream="local" mirror={callStore.media.local.frontCamera} style={StyleSheet.absoluteFill} />
      <View style={[styles.scrim, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40}]}>
        <View style={styles.center}>
          <Text style={styles.kicker}>Calling</Text>
          <View style={styles.avatarWrap}>
            <Avatar name={callStore.peerName ?? 'Host'} size={96} ringColor={colors.primaryDark} />
          </View>
          <Text style={styles.peerName}>{callStore.peerName ?? 'Host'}</Text>
          <View style={styles.row}>
            <ActivityIndicator color={colors.primaryOnDark} />
            <Text style={[styles.peerSub, styles.ml]}>Ringing…</Text>
          </View>
        </View>
        <View style={styles.answerRow}>
          <ControlButton label="Cancel" icon={PhoneOff} tone="danger" size={68} onPress={callStore.endCall} testID="cancel-call" />
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.callBackground, zIndex: 50, elevation: 50},
  fill: {flex: 1},
  centerFill: {flex: 1, justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.callSurface},
  center: {alignItems: 'center'},
  row: {flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm},
  ml: {marginLeft: spacing.sm},
  scrim: {flex: 1, justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(10,10,18,0.55)'},
  kicker: {fontFamily: fonts.regular, fontSize: 16, color: colors.primaryOnDark},
  avatarWrap: {marginVertical: spacing.xxl},
  peerName: {fontFamily: fonts.semiBold, fontSize: 24, color: colors.white},
  peerSub: {fontFamily: fonts.regular, fontSize: 14, color: 'rgba(255,255,255,0.75)', marginTop: 4},
  answerRow: {flexDirection: 'row', justifyContent: 'space-evenly', alignSelf: 'stretch'},
  cameraOff: {alignItems: 'center', justifyContent: 'center', backgroundColor: colors.callSurface},
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: spacing.xl,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  topTitle: {fontFamily: fonts.semiBold, fontSize: 15, color: colors.white},
  topSub: {fontFamily: fonts.regular, fontSize: 12, color: colors.primaryOnDark},
  tag: {backgroundColor: colors.primaryDark, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 16},
  tagText: {fontFamily: fonts.semiBold, fontSize: 12, color: colors.white},
  pip: {
    position: 'absolute',
    right: spacing.lg,
    width: 112,
    height: 168,
    borderRadius: radii.card,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    backgroundColor: colors.callSurface,
  },
  pipOff: {alignItems: 'center', justifyContent: 'center'},
  pipOffText: {fontFamily: fonts.medium, fontSize: 11, color: colors.primaryOnDark},
  statusCard: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    top: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.callSurface,
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    borderRadius: radii.sheet,
    padding: spacing.lg,
  },
  statusText: {flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.white},
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    backgroundColor: 'rgba(26,22,37,0.92)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});
