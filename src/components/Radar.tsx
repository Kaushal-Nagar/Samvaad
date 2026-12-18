import React, {useEffect, useMemo, useRef} from 'react';
import {Animated, Easing, Pressable, StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, Path, Stop} from 'react-native-svg';
import {Text} from './AppText';
import {Avatar} from './Avatar';
import {angleSeed} from '../identity/names';
import {useTheme} from '../theme/ThemeContext';

export interface RadarPeer {
  key: string;
  name: string;
}

interface Props {
  size: number;
  selfName: string;
  peers: RadarPeer[];
  scanning: boolean;
  onPick?: (key: string) => void;
}

function sectorPath(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  const x = r + r * Math.sin(a);
  const y = r - r * Math.cos(a);
  return `M ${r} ${r} L ${r} 0 A ${r} ${r} 0 0 1 ${x} ${y} Z`;
}

/** Radar with rotating sweep; discovered peers appear on the rings at a stable angle. */
export function Radar({size, selfName, peers, scanning, onPick}: Props) {
  const {colors, fonts} = useTheme();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!scanning) {
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {toValue: 1, duration: 3000, easing: Easing.linear, useNativeDriver: true}),
    );
    loop.start();
    return () => loop.stop();
  }, [scanning, spin]);

  const r = size / 2;
  const rotate = spin.interpolate({inputRange: [0, 1], outputRange: ['0deg', '360deg']});

  return (
    <View style={{width: size, height: size}}>
      {[1, 0.66, 0.33].map(f => (
        <View
          key={f}
          style={[
            styles.ring,
            {
              width: size * f,
              height: size * f,
              borderRadius: (size * f) / 2,
              left: r - (size * f) / 2,
              top: r - (size * f) / 2,
              borderColor: colors.radarRing,
            },
          ]}
        />
      ))}
      {scanning ? (
        <Animated.View style={[StyleSheet.absoluteFill, {transform: [{rotate}]}]} pointerEvents="none">
          <Svg width={size} height={size}>
            <Defs>
              <LinearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={colors.radarSweep} stopOpacity="0" />
                <Stop offset="1" stopColor={colors.radarSweep} stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Path d={sectorPath(r, 70)} fill="url(#sweep)" />
          </Svg>
        </Animated.View>
      ) : null}

      <View style={[styles.center, {left: r - 26, top: r - 26}]}>
        <Avatar name={selfName} size={52} ringColor={colors.background} />
      </View>

      {peers.map((p, i) => (
        <PeerNode key={p.key} peer={p} index={i} r={r} onPick={onPick} fontFamily={fonts.medium} textColor={colors.text} />
      ))}
    </View>
  );
}

function PeerNode(props: {
  peer: RadarPeer;
  index: number;
  r: number;
  onPick?: (key: string) => void;
  fontFamily: string;
  textColor: string;
}) {
  const {peer, index, r, onPick, fontFamily, textColor} = props;
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(appear, {toValue: 1, friction: 6, useNativeDriver: true}).start();
  }, [appear]);
  const pos = useMemo(() => {
    const angle = angleSeed(peer.name) * Math.PI * 2;
    const ring = index % 2 === 0 ? 0.66 : 0.95;
    const radius = r * ring - 6;
    return {x: r + radius * Math.sin(angle), y: r - radius * Math.cos(angle)};
  }, [peer.name, index, r]);
  const NODE = 40;
  return (
    <Animated.View
      style={[
        styles.node,
        {left: pos.x - 45, top: pos.y - NODE / 2, opacity: appear, transform: [{scale: appear}]},
      ]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Join ${peer.name}`} onPress={() => onPick?.(peer.key)} style={styles.nodeInner}>
        <Avatar name={peer.name} size={NODE} />
        <Text numberOfLines={1} style={{fontFamily, fontSize: 11, color: textColor, marginTop: 2, maxWidth: 90}}>
          {peer.name}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: {position: 'absolute', borderWidth: 1},
  center: {position: 'absolute'},
  node: {position: 'absolute', width: 90, alignItems: 'center'},
  nodeInner: {alignItems: 'center'},
});
