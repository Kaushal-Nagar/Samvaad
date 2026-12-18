import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {observer} from 'mobx-react-lite';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {Plug} from 'lucide-react-native';
import {Text, TextInput} from '../components/AppText';
import {Button} from '../components/Button';
import {callStore} from '../store/CallStore';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';
import type {RootStackParamList} from '../navigation';

type Props = NativeStackScreenProps<RootStackParamList, 'ManualConnect'>;

export const ManualConnectScreen = observer(function ManualConnectScreenImpl({navigation}: Props) {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const store = callStore;
  const [ip, setIp] = useState('');
  const [port, setPort] = useState('8765');
  const [roomId, setRoomId] = useState('');
  const connecting = store.connectionState === 'connecting';
  const valid = /^\d{1,3}(\.\d{1,3}){3}$/.test(ip.trim()) && Number(port) > 0 && roomId.trim().length >= 4;

  // Close the sheet once joined.
  useEffect(() => {
    if (store.role === 'client' && store.connectionState === 'connected') {
      navigation.goBack();
    }
  }, [store.role, store.connectionState, navigation]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.body}>
        Use this when the Host does not appear on the radar (some routers block discovery). The Host
        screen shows its IP and room code.
      </Text>
      <Field label="Host IP address" value={ip} onChangeText={setIp} placeholder="192.168.1.20" keyboardType="decimal-pad" testID="ip-input" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field label="Port" value={port} onChangeText={setPort} keyboardType="number-pad" testID="port-input" />
        </View>
        <View style={styles.flex}>
          <Field
            label="Room code"
            value={roomId}
            onChangeText={t => setRoomId(t.toUpperCase())}
            placeholder="AB12CD"
            autoCapitalize="characters"
            testID="room-input"
          />
        </View>
      </View>
      <Button
        title="Connect"
        icon={Plug}
        onPress={() => store.connect(ip.trim(), Number(port), roomId.trim())}
        disabled={!valid}
        loading={connecting}
        testID="connect"
      />
      {store.connectionState === 'failed' && store.connectionReason ? (
        <Text style={[styles.body, {color: colors.danger}]}>Could not connect: {store.connectionReason}</Text>
      ) : null}
    </ScrollView>
  );
});

function Field(props: React.ComponentProps<typeof TextInput> & {label: string}) {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const {label, style, ...rest} = props;
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.textMuted} style={[styles.input, style]} {...rest} />
    </View>
  );
}

const makeStyles = ({colors, fonts, radii, spacing}: Theme) =>
  StyleSheet.create({
    root: {flex: 1, backgroundColor: colors.background},
    content: {padding: spacing.lg, gap: spacing.md},
    body: {fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.textMuted},
    row: {flexDirection: 'row', gap: spacing.md},
    flex: {flex: 1},
    label: {fontFamily: fonts.medium, fontSize: 12, color: colors.textMuted, marginBottom: 6},
    input: {
      height: 48,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: radii.button,
      paddingHorizontal: spacing.md,
      fontFamily: fonts.regular,
      fontSize: 15,
      color: colors.text,
      backgroundColor: colors.inputBg,
    },
  });
