import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  LayoutAnimation,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {observer} from 'mobx-react-lite';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  Bluetooth,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Smartphone,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  type LucideIcon,
} from 'lucide-react-native';
import {Text} from '../../components/AppText';
import {Avatar} from '../../components/Avatar';
import {P2PVideoView} from '../../native/P2PVideoView';
import type {AudioRouteId} from '../../native/P2PCall';
import {callStore} from '../../store/CallStore';
import {callColors, fonts, radii, spacing} from '../../theme/tokens';
import {AudioRouteSheet} from './AudioRouteSheet';

type Corner = 'tl' | 'tr' | 'bl' | 'br';

const AUTO_HIDE_MS = 5000;
const TILE_LARGE = {w: 128, h: 216};
const TILE_SMALL = {w: 92, h: 152};
const EDGE = 12;
const TAP_SLOP = 8;

export const ROUTE_ICONS: Record<AudioRouteId, LucideIcon> = {
  speaker: Volume2,
  earpiece: Smartphone,
  wired: Headphones,
  bluetooth: Bluetooth,
};

/**
 * In-call layout modelled on WhatsApp:
 * - tap the video to show/hide controls; they auto-hide after 5 s
 * - own tile is large (with flip / camera buttons) while controls show, small when hidden
 * - drag the tile to any corner; tap it to swap it with the main video
 * - bottom pill: audio output, camera, mic, end
 */
export const InCallView = observer(function InCallViewImpl() {
  const insets = useSafeAreaInsets();
  const {width, height} = useWindowDimensions();
  const {media, callState, audioInterrupted, audioRoutes} = callStore;
  const connecting = callState === 'connecting';
  const reconnecting = callState === 'reconnecting' || callStore.connectionState === 'reconnecting';
  const peerName = callStore.peerName ?? (callStore.role === 'host' ? 'Client' : 'Host');

  const [controls, setControls] = useState(true);
  const [swapped, setSwapped] = useState(false);
  const [corner, setCorner] = useState<Corner>('br');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [interaction, setInteraction] = useState(0);

  // ---- auto-hide
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(fade, {toValue: controls ? 1 : 0, duration: 200, useNativeDriver: true}).start();
  }, [controls, fade]);

  useEffect(() => {
    if (!controls || sheetOpen || callState !== 'active') {
      return;
    }
    const t = setTimeout(() => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setControls(false);
    }, AUTO_HIDE_MS);
    return () => clearTimeout(t);
  }, [controls, sheetOpen, callState, interaction]);

  const poke = useCallback(() => setInteraction(n => n + 1), []);
  const toggleControls = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setControls(c => !c);
    poke();
  };

  // ---- tile geometry
  const tile = controls ? TILE_LARGE : TILE_SMALL;
  const topLimit = insets.top + (controls ? 76 : EDGE);
  const bottomLimit = insets.bottom + (controls ? 112 : EDGE);
  const tilePos = useMemo(() => {
    const left = corner.endsWith('l') ? EDGE : width - tile.w - EDGE;
    const top = corner.startsWith('t') ? topLimit : height - bottomLimit - tile.h;
    return {left, top};
  }, [corner, width, height, tile.w, tile.h, topLimit, bottomLimit]);

  const pan = useRef(new Animated.ValueXY()).current;
  const geo = useRef({tilePos, tile, width, height});
  geo.current = {tilePos, tile, width, height};

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => poke(),
        onPanResponderMove: Animated.event([null, {dx: pan.x, dy: pan.y}], {useNativeDriver: false}),
        onPanResponderRelease: (_, g) => {
          const g0 = geo.current;
          if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
            pan.setValue({x: 0, y: 0});
            setSwapped(s => !s);
            poke();
            return;
          }
          const cx = g0.tilePos.left + g.dx + g0.tile.w / 2;
          const cy = g0.tilePos.top + g0.tile.h / 2 + g.dy;
          const next: Corner = `${cy < g0.height / 2 ? 't' : 'b'}${cx < g0.width / 2 ? 'l' : 'r'}` as Corner;
          pan.setValue({x: 0, y: 0});
          LayoutAnimation.configureNext(LayoutAnimation.create(220, 'easeInEaseOut', 'opacity'));
          setCorner(next);
          poke();
        },
        onPanResponderTerminate: () => pan.setValue({x: 0, y: 0}),
      }),
    [pan, poke],
  );

  // ---- what is shown where
  const mainStream = swapped ? 'local' : 'remote';
  const tileStream = swapped ? 'remote' : 'local';
  const localVideoOn = media.local.sendingVideo;
  const remoteVideoOn = media.remote.camera;
  const mainHasVideo = mainStream === 'remote' ? remoteVideoOn : localVideoOn;
  const tileHasVideo = tileStream === 'remote' ? remoteVideoOn : localVideoOn;
  const mirrorLocal = media.local.frontCamera;

  const flipCamera = () => {
    poke();
    callStore.switchCamera();
  };
  const toggleCamera = () => {
    poke();
    callStore.toggleCamera();
  };
  const toggleMic = () => {
    poke();
    callStore.toggleMic();
  };

  const RouteIcon = ROUTE_ICONS[audioRoutes.selected] ?? Volume2;
  const onRoutePress = () => {
    poke();
    const ids = audioRoutes.routes.map(r => r.id);
    // Only speaker/phone available → toggle directly (WhatsApp behaviour); otherwise pick.
    if (ids.every(id => id === 'speaker' || id === 'earpiece')) {
      callStore.setAudioRoute(audioRoutes.selected === 'speaker' && ids.includes('earpiece') ? 'earpiece' : 'speaker');
    } else {
      setSheetOpen(true);
    }
  };

  return (
    <View style={styles.fill}>
      {/* Main video */}
      <P2PVideoView
        stream={mainStream}
        mirror={mainStream === 'local' && mirrorLocal}
        style={StyleSheet.absoluteFill}
      />
      {!mainHasVideo && !connecting ? (
        <View style={[StyleSheet.absoluteFill, styles.cameraOff]}>
          <Avatar name={mainStream === 'remote' ? peerName : 'You'} size={120} ringColor={callColors.border} />
          <Text style={styles.cameraOffText}>{mainStream === 'remote' ? `${peerName}'s camera is off` : 'Your camera is off'}</Text>
        </View>
      ) : null}

      {/* Tap catcher (toggles controls) */}
      <Pressable style={StyleSheet.absoluteFill} onPress={toggleControls} testID="call-surface" />

      {/* Top bar */}
      <Animated.View
        pointerEvents={controls ? 'auto' : 'none'}
        style={[styles.topBar, {paddingTop: insets.top + 8, opacity: fade}]}>
        <Text style={styles.topTitle} numberOfLines={1}>
          {peerName}
        </Text>
        <CallTimer />
        {!media.remote.mic ? (
          <View style={styles.mutedTag}>
            <MicOff color={callColors.text} size={12} />
            <Text style={styles.mutedTagText}>Muted</Text>
          </View>
        ) : null}
      </Animated.View>

      {/* Own view controls when local video is the main view */}
      {swapped && controls ? (
        <View style={[styles.ownMainActions, {top: insets.top + 80}]}>
          <MiniButton icon={SwitchCamera} label="Flip camera" onPress={flipCamera} />
          <MiniButton
            icon={media.local.camera ? Video : VideoOff}
            label={media.local.camera ? 'Turn camera off' : 'Turn camera on'}
            onPress={toggleCamera}
          />
        </View>
      ) : null}

      {/* Floating tile */}
      <Animated.View
        {...responder.panHandlers}
        testID="pip-tile"
        style={[
          styles.tile,
          {
            left: tilePos.left,
            top: tilePos.top,
            width: tile.w,
            height: tile.h,
            transform: pan.getTranslateTransform(),
          },
        ]}>
        <P2PVideoView stream={tileStream} mirror={tileStream === 'local' && mirrorLocal} style={styles.fill} />
        {!tileHasVideo ? (
          <View style={[StyleSheet.absoluteFill, styles.tileOff]}>
            {tileStream === 'remote' ? (
              <Avatar name={peerName} size={44} />
            ) : (
              <VideoOff color={callColors.accent} size={22} />
            )}
          </View>
        ) : null}
        {tileStream === 'local' && !media.local.mic ? (
          <View style={styles.tileMute}>
            <MicOff color={callColors.text} size={12} />
          </View>
        ) : null}
        {tileStream === 'local' && controls ? (
          <View style={styles.tileActions}>
            <MiniButton icon={SwitchCamera} label="Flip camera" onPress={flipCamera} />
            <MiniButton
              icon={media.local.camera ? Video : VideoOff}
              label={media.local.camera ? 'Turn camera off' : 'Turn camera on'}
              onPress={toggleCamera}
            />
          </View>
        ) : null}
      </Animated.View>

      {/* Status */}
      {connecting || reconnecting || audioInterrupted ? (
        <View style={styles.statusCard} pointerEvents="none">
          <ActivityIndicator color={callColors.accent} />
          <Text style={styles.statusText}>
            {connecting
              ? 'Connecting media…'
              : reconnecting
                ? 'Reconnecting… keep both phones on the network'
                : 'Audio interrupted by another app'}
          </Text>
        </View>
      ) : null}

      {/* Bottom pill */}
      <Animated.View
        pointerEvents={controls ? 'auto' : 'none'}
        style={[
          styles.pillWrap,
          {
            paddingBottom: insets.bottom + 16,
            opacity: fade,
            transform: [{translateY: fade.interpolate({inputRange: [0, 1], outputRange: [40, 0]})}],
          },
        ]}>
        <View style={styles.pill}>
          <PillButton icon={RouteIcon} label={`Audio output: ${audioRoutes.selected}`} onPress={onRoutePress} testID="audio-route" />
          <PillButton
            icon={media.local.camera ? Video : VideoOff}
            label={media.local.camera ? 'Turn camera off' : 'Turn camera on'}
            off={!media.local.camera}
            onPress={toggleCamera}
            testID="toggle-camera"
          />
          <PillButton
            icon={media.local.mic ? Mic : MicOff}
            label={media.local.mic ? 'Mute' : 'Unmute'}
            off={!media.local.mic}
            danger={!media.local.mic}
            onPress={toggleMic}
            testID="toggle-mic"
          />
          <PillButton icon={PhoneOff} label="End call" end onPress={callStore.endCall} testID="end-call" />
        </View>
      </Animated.View>

      <AudioRouteSheet
        visible={sheetOpen}
        routes={audioRoutes}
        onSelect={id => {
          callStore.setAudioRoute(id);
          setSheetOpen(false);
          poke();
        }}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
});

function PillButton(props: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  off?: boolean;
  danger?: boolean;
  end?: boolean;
  testID?: string;
}) {
  const {icon: Icon, label, onPress, off, danger, end, testID} = props;
  const bg = end ? callColors.danger : off ? '#FFFFFF' : callColors.control;
  const fg = end ? '#FFFFFF' : off ? (danger ? callColors.danger : callColors.surface) : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({pressed}) => [styles.pillBtn, {backgroundColor: bg}, pressed && styles.pressed]}>
      <Icon color={fg} size={24} strokeWidth={2.2} />
    </Pressable>
  );
}

function MiniButton({icon: Icon, label, onPress}: {icon: LucideIcon; label: string; onPress: () => void}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({pressed}) => [styles.mini, pressed && styles.pressed]}>
      <Icon color="#FFFFFF" size={16} strokeWidth={2.2} />
    </Pressable>
  );
}

const CallTimer = observer(function CallTimerImpl() {
  const startedAt = callStore.callStartedAt;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!startedAt) {
      return;
    }
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  if (!startedAt) {
    return <Text style={styles.topSub}>{callStore.callState}</Text>;
  }
  const secs = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <Text style={styles.topSub}>
      {`${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`}
    </Text>
  );
});

const styles = StyleSheet.create({
  fill: {flex: 1},
  pressed: {opacity: 0.75},
  cameraOff: {alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: callColors.surface},
  cameraOffText: {fontFamily: fonts.regular, fontSize: 14, color: callColors.textMuted},
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    alignItems: 'center',
    paddingBottom: 14,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  topTitle: {fontFamily: fonts.semiBold, fontSize: 17, color: callColors.text, maxWidth: '80%'},
  topSub: {fontFamily: fonts.regular, fontSize: 13, color: callColors.accent, marginTop: 2},
  mutedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    backgroundColor: callColors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  mutedTagText: {fontFamily: fonts.semiBold, fontSize: 11, color: callColors.text},
  ownMainActions: {position: 'absolute', right: EDGE, gap: 10},
  tile: {
    position: 'absolute',
    borderRadius: radii.card,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: callColors.border,
    backgroundColor: callColors.surface,
    elevation: 10,
  },
  tileOff: {alignItems: 'center', justifyContent: 'center', backgroundColor: callColors.surface},
  tileMute: {
    position: 'absolute',
    left: 8,
    top: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileActions: {position: 'absolute', right: 8, top: 8, gap: 8},
  mini: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusCard: {
    position: 'absolute',
    left: spacing.xl,
    right: spacing.xl,
    top: '42%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: callColors.surface,
    borderWidth: 1.5,
    borderColor: callColors.border,
    borderRadius: radii.sheet,
    padding: spacing.lg,
  },
  statusText: {flex: 1, fontFamily: fonts.medium, fontSize: 13, color: callColors.text},
  pillWrap: {position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center'},
  pill: {
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(26,22,37,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(121,41,131,0.6)',
  },
  pillBtn: {width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center'},
});
