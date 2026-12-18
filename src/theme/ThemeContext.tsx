import React, {createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren} from 'react';
import {Appearance} from 'react-native';
import {observer} from 'mobx-react-lite';
import {fonts, palettes, radii, spacing, type Palette, type Scheme} from './tokens';
import {settingsStore} from '../store/SettingsStore';

export interface Theme {
  scheme: Scheme;
  colors: Palette;
  fonts: typeof fonts;
  radii: typeof radii;
  spacing: typeof spacing;
}

const ThemeCtx = createContext<Theme>({scheme: 'light', colors: palettes.light, fonts, radii, spacing});

/** Scheme = Settings override, else the system appearance (live). */
export const ThemeProvider = observer(function ThemeProviderImpl({children}: PropsWithChildren) {
  const [system, setSystem] = useState(Appearance.getColorScheme() ?? 'light');
  useEffect(() => {
    const sub = Appearance.addChangeListener(({colorScheme}) => setSystem(colorScheme ?? 'light'));
    return () => sub.remove();
  }, []);
  const override = settingsStore.themeOverride;
  const scheme: Scheme = override === 'system' ? (system === 'dark' ? 'dark' : 'light') : override;
  const value = useMemo<Theme>(() => ({scheme, colors: palettes[scheme], fonts, radii, spacing}), [scheme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
});

export function useTheme(): Theme {
  return useContext(ThemeCtx);
}

/** Memoised themed StyleSheet: `const styles = useStyles(makeStyles)`. */
export function useStyles<T>(factory: (t: Theme) => T): T {
  const theme = useTheme();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => factory(theme), [theme]);
}
