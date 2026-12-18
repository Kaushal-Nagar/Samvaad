import React, {useEffect} from 'react';
import {AppState, StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {observer} from 'mobx-react-lite';
import {RootNavigator} from './src/navigation';
import {CallScreen} from './src/screens/CallScreen';
import {Banner} from './src/components/Banner';
import {callStore, describeEndReason} from './src/store/CallStore';
import {identityStore} from './src/store/IdentityStore';
import {historyStore} from './src/store/HistoryStore';
import {settingsStore} from './src/store/SettingsStore';
import {ThemeProvider, useTheme} from './src/theme/ThemeContext';

// MMKV is synchronous: everything persisted is ready before the first render.
settingsStore.load();
historyStore.load();

function App() {
  // Exactly one native event subscription for the app's lifetime.
  useEffect(() => callStore.attach(), []);
  useEffect(() => identityStore.load(), []);

  // Background/foreground → native pauses/resumes camera capture during a call.
  useEffect(() => {
    callStore.setAppInBackground(AppState.currentState !== 'active');
    const sub = AppState.addEventListener('change', state => {
      callStore.setAppInBackground(state !== 'active');
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const Root = observer(function RootImpl() {
  const {colors, scheme} = useTheme();
  return (
    <View style={[styles.root, {backgroundColor: colors.background}]}>
      <StatusBar barStyle={callStore.isInCall || scheme === 'dark' ? 'light-content' : 'dark-content'} />
      <RootNavigator />
      <CallLayer />
      <Notices />
    </View>
  );
});

const CallLayer = observer(function CallLayerImpl() {
  return callStore.isInCall ? <CallScreen /> : null;
});

const Notices = observer(function NoticesImpl() {
  const {lastError, lastCallEnd} = callStore;
  if (lastError) {
    return <Banner tone="error" message={lastError.message} onDismiss={callStore.clearError} />;
  }
  if (lastCallEnd) {
    return <Banner message={describeEndReason(lastCallEnd.reason)} onDismiss={callStore.dismissCallEnd} />;
  }
  return null;
});

const styles = StyleSheet.create({
  root: {flex: 1},
});

export default App;
