import React from 'react';
import {View} from 'react-native';
import {Moon, Orbit, Sparkles, Star, Sun, type LucideIcon} from 'lucide-react-native';
import {avatarFor, type AvatarIcon} from '../identity/names';

const ICONS: Record<AvatarIcon, LucideIcon> = {sun: Sun, moon: Moon, orbit: Orbit, star: Star, sparkles: Sparkles};

interface Props {
  name: string;
  size?: number;
  /** Optional ring colour around the avatar. */
  ringColor?: string;
}

/** Icon avatar derived from the Sanskrit name: graha → sun/moon/orbit, nakshatra → star, rashi → sparkles. */
export function Avatar({name, size = 40, ringColor}: Props) {
  const a = avatarFor(name);
  const Icon = ICONS[a.icon];
  return (
    <View
      accessibilityLabel={`${name} avatar`}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: a.color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ringColor ? Math.max(2, size * 0.05) : 0,
        borderColor: ringColor,
      }}>
      <Icon color="#FFFFFF" size={Math.round(size * 0.5)} strokeWidth={2} />
    </View>
  );
}
