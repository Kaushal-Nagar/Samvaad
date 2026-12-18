import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {DarkTheme, DefaultTheme, NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {createBottomTabNavigator, type BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {History, Radar, Settings, type LucideIcon} from 'lucide-react-native';
import {Text} from './components/AppText';
import {NearbyScreen} from './screens/NearbyScreen';
import {HostingScreen} from './screens/HostingScreen';
import {ManualConnectScreen} from './screens/ManualConnectScreen';
import {HistoryScreen} from './screens/HistoryScreen';
import {SettingsScreen} from './screens/SettingsScreen';
import {useTheme} from './theme/ThemeContext';

export type RootStackParamList = {
  Tabs: undefined;
  Hosting: undefined;
  ManualConnect: undefined;
};

export type TabParamList = {
  Nearby: undefined;
  History: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICONS: Record<keyof TabParamList, LucideIcon> = {Nearby: Radar, History, Settings};

/** Pill-style tab bar; bottom padding = real nav-bar inset (3-button or gesture). */
function AppTabBar({state, navigation}: BottomTabBarProps) {
  const {colors, fonts} = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {backgroundColor: colors.tabBar, borderTopColor: colors.divider, paddingBottom: Math.max(insets.bottom, 8)},
      ]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const Icon = TAB_ICONS[route.name as keyof TabParamList];
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{selected: focused}}
            accessibilityLabel={route.name}
            testID={`tab-${route.name}`}
            onPress={() => {
              const e = navigation.emit({type: 'tabPress', target: route.key, canPreventDefault: true});
              if (!focused && !e.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
            style={styles.item}>
            <View
              collapsable={false}
              style={[styles.pill, {backgroundColor: focused ? colors.tabActiveBg : 'transparent'}]}>
              <Icon color={focused ? colors.tabActiveFg : colors.tabInactive} size={22} strokeWidth={focused ? 2.4 : 2} />
            </View>
            <Text
              style={{
                fontFamily: focused ? fonts.semiBold : fonts.regular,
                fontSize: 11,
                color: focused ? colors.tabActiveFg : colors.tabInactive,
              }}>
              {route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const renderTabBar = (props: BottomTabBarProps) => <AppTabBar {...props} />;

function Tabs() {
  return (
    <Tab.Navigator screenOptions={{headerShown: false}} tabBar={renderTabBar}>
      <Tab.Screen name="Nearby" component={NearbyScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const {colors, fonts, scheme} = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.divider,
    },
  };
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerTitleStyle: {fontFamily: fonts.semiBold, fontSize: 18, color: colors.text},
          headerStyle: {backgroundColor: colors.background},
          headerTintColor: colors.primary,
          headerShadowVisible: false,
          contentStyle: {backgroundColor: colors.background},
        }}>
        <Stack.Screen name="Tabs" component={Tabs} options={{headerShown: false}} />
        <Stack.Screen name="Hosting" component={HostingScreen} options={{title: 'Hosting'}} />
        <Stack.Screen
          name="ManualConnect"
          component={ManualConnectScreen}
          options={{title: 'Connect manually', presentation: 'modal'}}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  bar: {flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8},
  item: {flex: 1, alignItems: 'center', gap: 2},
  pill: {paddingHorizontal: 18, paddingVertical: 4, borderRadius: 16, overflow: 'hidden'},
});
