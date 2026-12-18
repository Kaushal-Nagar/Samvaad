import React, {useState} from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {observer} from 'mobx-react-lite';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Check, Info, Monitor, Moon, Pencil, Shuffle, Sun, Trash, X, type LucideIcon} from 'lucide-react-native';
import {Text, TextInput} from '../components/AppText';
import {Avatar} from '../components/Avatar';
import {Card} from '../components/Card';
import {CallAlertsCard} from '../components/CallAlertsCard';
import {identityStore, MAX_NAME} from '../store/IdentityStore';
import {historyStore} from '../store/HistoryStore';
import {settingsStore, type ThemeOverride} from '../store/SettingsStore';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';

const THEMES: {key: ThemeOverride; label: string; icon: LucideIcon}[] = [
  {key: 'system', label: 'System', icon: Monitor},
  {key: 'light', label: 'Light', icon: Sun},
  {key: 'dark', label: 'Dark', icon: Moon},
];

export const SettingsScreen = observer(function SettingsScreenImpl() {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const startEdit = () => {
    setDraft(identityStore.name);
    setEditing(true);
  };
  const save = () => {
    if (identityStore.setName(draft)) {
      setEditing(false);
    }
  };

  const clearHistory = () =>
    Alert.alert('Clear call history?', 'This removes every call from this device.', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Clear', style: 'destructive', onPress: historyStore.clear},
    ]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, {paddingTop: insets.top + 12}]}>
      <Text style={styles.title}>Settings</Text>

      <Text style={styles.section}>THIS DEVICE</Text>
      <Card style={styles.identity}>
        <Avatar name={editing ? draft || ' ' : identityStore.name} size={56} />
        <View style={styles.flex}>
          {editing ? (
            <TextInput
              value={draft}
              onChangeText={setDraft}
              autoFocus
              maxLength={MAX_NAME}
              onSubmitEditing={save}
              style={styles.nameInput}
              placeholderTextColor={colors.textMuted}
              testID="name-input"
            />
          ) : (
            <Text style={styles.name}>{identityStore.name}</Text>
          )}
          <Text style={styles.meta}>Auto-generated so nearby devices can find you easily. Edit or shuffle anytime.</Text>
        </View>
        {editing ? (
          <>
            <IconBtn icon={X} label="Cancel" onPress={() => setEditing(false)} />
            <IconBtn icon={Check} label="Save" onPress={save} primary />
          </>
        ) : (
          <>
            <IconBtn icon={Shuffle} label="New random name" onPress={identityStore.shuffle} />
            <IconBtn icon={Pencil} label="Edit name" onPress={startEdit} />
          </>
        )}
      </Card>

      <Text style={styles.section}>APPEARANCE</Text>
      <View style={styles.segment}>
        {THEMES.map(t => {
          const on = settingsStore.themeOverride === t.key;
          const Icon = t.icon;
          return (
            <Pressable
              key={t.key}
              onPress={() => settingsStore.setTheme(t.key)}
              accessibilityRole="button"
              accessibilityState={{selected: on}}
              testID={`theme-${t.key}`}
              style={[styles.segItem, on && styles.segOn]}>
              <Icon color={on ? colors.primaryText : colors.textSecondary} size={16} />
              <Text style={[styles.segText, on && styles.segTextOn]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.section}>CALLS</Text>
      <CallAlertsCard />

      <Text style={styles.section}>DATA</Text>
      <Pressable onPress={clearHistory} style={({pressed}) => [styles.rowItem, pressed && {opacity: 0.7}]}>
        <Trash color={colors.danger} size={18} />
        <Text style={[styles.rowText, {color: colors.danger}]}>Clear call history</Text>
        <Text style={styles.meta}>{historyStore.entries.length}</Text>
      </Pressable>

      <Text style={styles.section}>ABOUT</Text>
      <Card style={styles.about}>
        <Info color={colors.textMuted} size={18} />
        <View style={styles.flex}>
          <Text style={styles.rowText}>Samvaad 1.0</Text>
          <Text style={styles.meta}>Peer-to-peer over your Wi-Fi. No cloud, no accounts. Signaling port 8765.</Text>
        </View>
      </Card>
    </ScrollView>
  );
});

function IconBtn({icon: Icon, label, onPress, primary}: {icon: LucideIcon; label: string; onPress: () => void; primary?: boolean}) {
  const {colors} = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({pressed}) => ({
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? colors.primaryFill : colors.primarySoft,
        opacity: pressed ? 0.7 : 1,
      })}>
      <Icon color={primary ? colors.primaryText : colors.primaryOnSoft} size={18} />
    </Pressable>
  );
}

const makeStyles = ({colors, fonts, radii, spacing}: Theme) =>
  StyleSheet.create({
    root: {flex: 1, backgroundColor: colors.background},
    content: {paddingHorizontal: spacing.lg, paddingBottom: 40, gap: spacing.sm},
    title: {fontFamily: fonts.semiBold, fontSize: 24, color: colors.text, marginBottom: spacing.sm},
    section: {fontFamily: fonts.semiBold, fontSize: 11, letterSpacing: 1, color: colors.textMuted, marginTop: spacing.md},
    identity: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
    flex: {flex: 1},
    name: {fontFamily: fonts.semiBold, fontSize: 17, color: colors.text},
    nameInput: {
      fontFamily: fonts.semiBold,
      fontSize: 17,
      color: colors.text,
      borderBottomWidth: 1,
      borderBottomColor: colors.primary,
      paddingVertical: 2,
    },
    meta: {fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted},
    segment: {flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radii.button, padding: 4, gap: 4},
    segItem: {flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: radii.button - 2},
    segOn: {backgroundColor: colors.primaryFill},
    segText: {fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary},
    segTextOn: {color: colors.primaryText},
    rowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.card,
      borderColor: colors.cardBorder,
      borderWidth: 1,
      borderRadius: radii.card,
      padding: spacing.lg,
    },
    rowText: {flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text},
    about: {flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start'},
  });
