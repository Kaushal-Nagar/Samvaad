import {createMMKV} from 'react-native-mmkv';

/** App key-value storage (MMKV: synchronous, JSI-backed). */
export const storage = createMMKV({id: 'local-video-call'});

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = storage.getString(key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    storage.set(key, JSON.stringify(value));
  } catch {
    // ignore: persistence is best-effort
  }
}
