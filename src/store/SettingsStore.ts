import {makeAutoObservable} from 'mobx';
import {readJson, writeJson} from './storage';

export type ThemeOverride = 'system' | 'light' | 'dark';

class SettingsStore {
  themeOverride: ThemeOverride = 'system';

  constructor() {
    makeAutoObservable(this, {}, {autoBind: true});
  }

  load() {
    const v = readJson<ThemeOverride>('@lvc/theme', 'system');
        this.themeOverride = v;
  }

  setTheme(v: ThemeOverride) {
    this.themeOverride = v;
    writeJson('@lvc/theme', v);
  }
}

export const settingsStore = new SettingsStore();
