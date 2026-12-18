module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|react-native-mmkv|react-native-nitro-modules|nitro-core|@react-navigation|mobx|mobx-react-lite|lucide-react-native)/)',
  ],
};
