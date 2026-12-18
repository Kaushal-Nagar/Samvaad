import {useCallback, useEffect, useRef} from 'react';
import {Alert, BackHandler, Platform, ToastAndroid} from 'react-native';
import {useFocusEffect, type NavigationProp, type ParamListBase} from '@react-navigation/native';

/**
 * Root screen: first back (button, gesture or predictive back) shows a toast, a second one
 * within 2 s exits. RN routes all of these through OnBackPressedCallback on every Android
 * version, so this single BackHandler covers 3-button, gesture and Android 13+ predictive back.
 */
export function useDoubleBackToExit() {
  const lastPress = useRef(0);
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') {
        return;
      }
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        const now = Date.now();
        if (now - lastPress.current < 2000) {
          BackHandler.exitApp();
          return true;
        }
        lastPress.current = now;
        ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
        return true;
      });
      return () => sub.remove();
    }, []),
  );
}

/**
 * Ask before leaving a screen while `shouldConfirm()` is true. Uses `beforeRemove`, which
 * fires for header back, hardware back and swipe-back alike.
 */
export function useConfirmLeave(
  navigation: NavigationProp<ParamListBase>,
  options: {
    shouldConfirm: () => boolean;
    title: string;
    message: string;
    confirmText: string;
    onConfirm: () => Promise<void> | void;
  },
) {
  const opts = useRef(options);
  opts.current = options;

  useEffect(() => {
    return navigation.addListener('beforeRemove', e => {
      const o = opts.current;
      if (!o.shouldConfirm()) {
        return;
      }
      e.preventDefault();
      Alert.alert(o.title, o.message, [
        {text: 'Stay', style: 'cancel'},
        {
          text: o.confirmText,
          style: 'destructive',
          onPress: async () => {
            await o.onConfirm();
            navigation.dispatch(e.data.action);
          },
        },
      ]);
    });
  }, [navigation]);
}
