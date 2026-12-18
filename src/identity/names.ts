/**
 * Sanskrit device names: "<Adjective> <Celestial noun>", e.g. "Divya Rohini", "Tejas Surya".
 * Nouns are the 9 grahas, 27 nakshatras and 12 rashis of Vedic astrology.
 */

export const ADJECTIVES = [
  'Divya', 'Tejas', 'Shant', 'Amar', 'Saumya', 'Prabha', 'Veer', 'Nitya', 'Shubh', 'Ujjwal',
  'Ananta', 'Satya', 'Param', 'Komal', 'Dhruv', 'Akhil', 'Atul', 'Mahan', 'Madhur', 'Nirmal',
  'Pavan', 'Ruchir', 'Sundar', 'Vimal', 'Jyoti', 'Kanak', 'Mangal', 'Sahaj', 'Vijay', 'Sharad',
] as const;

export const GRAHAS = ['Surya', 'Chandra', 'Mangal', 'Budh', 'Guru', 'Shukra', 'Shani', 'Rahu', 'Ketu'] as const;

export const NAKSHATRAS = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
  'Magha', 'Purvaphalguni', 'Uttaraphalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha',
  'Jyeshtha', 'Mula', 'Purvashadha', 'Uttarashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
  'Purvabhadra', 'Uttarabhadra', 'Revati',
] as const;

export const RASHIS = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya', 'Tula', 'Vrishchika', 'Dhanu',
  'Makara', 'Kumbha', 'Meena',
] as const;

export const NOUNS: readonly string[] = [...GRAHAS, ...NAKSHATRAS, ...RASHIS];

export type AvatarIcon = 'sun' | 'moon' | 'orbit' | 'star' | 'sparkles';
export type NounKind = 'graha' | 'nakshatra' | 'rashi';

/** Brand-safe avatar backgrounds, readable with white icons in light and dark themes. */
export const AVATAR_COLORS = [
  '#7D269F', '#9660AB', '#F09536', '#2E8B6E', '#C2416B', '#4C5FD5', '#8A5A2B', '#5B3E96',
] as const;

export function generateName(rand: () => number = Math.random): string {
  const pick = <T,>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  return `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
}

/** Deterministic PRNG (mulberry32) so a device id always yields the same name. */
export function seededRandom(seed: string): () => number {
  let a = hash(seed) || 1;
  return () => {
    // eslint-disable-next-line no-bitwise
    a = (a + 0x6d2b79f5) | 0;
    // eslint-disable-next-line no-bitwise
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    // eslint-disable-next-line no-bitwise
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    // eslint-disable-next-line no-bitwise
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same device id → same Sanskrit name, even after uninstall/reinstall. */
export function nameForDevice(deviceId: string): string {
  return deviceId ? generateName(seededRandom(deviceId)) : generateName();
}

function hash(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    // djb2 hash
    // eslint-disable-next-line no-bitwise
    h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function avatarFor(name: string): {icon: AvatarIcon; kind: NounKind | 'unknown'; color: string} {
  const noun = name.trim().split(/\s+/).pop() ?? '';
  const color = AVATAR_COLORS[hash(name) % AVATAR_COLORS.length];
  if ((GRAHAS as readonly string[]).includes(noun)) {
    const icon: AvatarIcon = noun === 'Surya' ? 'sun' : noun === 'Chandra' ? 'moon' : 'orbit';
    return {icon, kind: 'graha', color};
  }
  if ((NAKSHATRAS as readonly string[]).includes(noun)) {
    return {icon: 'star', kind: 'nakshatra', color};
  }
  if ((RASHIS as readonly string[]).includes(noun)) {
    return {icon: 'sparkles', kind: 'rashi', color};
  }
  return {icon: 'star', kind: 'unknown', color};
}

/** Stable 0..1 value per name, used to place a host on the radar. */
export function angleSeed(name: string): number {
  return (hash(name) % 360) / 360;
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map(p => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
