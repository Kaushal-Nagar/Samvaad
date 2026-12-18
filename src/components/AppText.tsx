import React, {forwardRef} from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';

/**
 * App-wide Text / TextInput.
 * - allowFontScaling=false: layout is designed at a fixed scale (system font size ignored).
 * - includeFontPadding=false: removes Android's extra top/bottom font padding so text
 *   aligns the same as on design / iOS.
 * React 19 dropped defaultProps for function components, so wrappers are used instead.
 */
export const Text = forwardRef<React.ComponentRef<typeof RNText>, TextProps>(function AppText(
  {style, ...rest},
  ref,
) {
  return <RNText ref={ref} allowFontScaling={false} style={[styles.base, style]} {...rest} />;
});

export const TextInput = forwardRef<React.ComponentRef<typeof RNTextInput>, TextInputProps>(
  function AppTextInput({style, ...rest}, ref) {
    return <RNTextInput ref={ref} allowFontScaling={false} style={[styles.base, style]} {...rest} />;
  },
);

const styles = StyleSheet.create({
  base: {includeFontPadding: false, textAlignVertical: 'center'},
});
