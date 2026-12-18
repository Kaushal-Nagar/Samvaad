import React, {useEffect, useMemo} from 'react';
import {Animated, Easing, StyleSheet, View} from 'react-native';

interface Props {
  size: number;
  color: string;
  active?: boolean;
  children?: React.ReactNode;
}

/** Concentric rings expanding outward ("broadcasting"). Native-driver animation. */
export function PulseRings({size, color, active = true, children}: Props) {
  const rings = useMemo(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)], []);

  useEffect(() => {
    if (!active) {
      rings.forEach(r => r.setValue(0));
      return;
    }
    const loops = rings.map((r, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 700),
          Animated.timing(r, {toValue: 1, duration: 2100, easing: Easing.out(Easing.quad), useNativeDriver: true}),
          Animated.timing(r, {toValue: 0, duration: 0, useNativeDriver: true}),
        ]),
      ),
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [active, rings]);

  return (
    <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'center'}}>
      {rings.map((r, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: size / 2,
              borderWidth: 2,
              borderColor: color,
              opacity: r.interpolate({inputRange: [0, 0.15, 1], outputRange: [0, 0.6, 0]}),
              transform: [{scale: r.interpolate({inputRange: [0, 1], outputRange: [0.35, 1]})}],
            },
          ]}
        />
      ))}
      {children}
    </View>
  );
}
