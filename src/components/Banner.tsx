import React, {useEffect} from 'react';
import {Pressable, StyleSheet} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {CircleAlert, Info} from 'lucide-react-native';
import {Text} from './AppText';
import {useTheme} from '../theme/ThemeContext';

interface Props {
  message: string;
  tone?: 'info' | 'error';
  onDismiss: () => void;
  autoHideMs?: number;
}

export function Banner({message, tone = 'info', onDismiss, autoHideMs = 4000}: Props) {
  const insets = useSafeAreaInsets();
  const {colors, fonts, radii} = useTheme();
  useEffect(() => {
    const t = setTimeout(onDismiss, autoHideMs);
    return () => clearTimeout(t);
  }, [message, onDismiss, autoHideMs]);
  const Icon = tone === 'error' ? CircleAlert : Info;
  return (
    <Pressable
      onPress={onDismiss}
      style={[
        styles.banner,
        {top: insets.top + 8, borderRadius: radii.card, backgroundColor: tone === 'error' ? colors.danger : colors.primaryFill},
      ]}>
      <Icon color="#FFFFFF" size={18} />
      <Text style={[styles.text, {fontFamily: fonts.medium}]}>{message}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    elevation: 12,
    zIndex: 100,
  },
  text: {flex: 1, color: '#FFFFFF', fontSize: 13},
});
