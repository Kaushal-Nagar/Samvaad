/* eslint-env jest */
// In-memory MMKV for unit tests (the real one needs the Nitro JSI runtime).
jest.mock('react-native-mmkv', () => ({
  createMMKV: () => {
    const map = new Map();
    return {
      getString: k => map.get(k),
      set: (k, v) => map.set(k, v),
      remove: k => map.delete(k),
      clearAll: () => map.clear(),
    };
  },
}));
