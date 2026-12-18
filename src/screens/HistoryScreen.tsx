import React, {useMemo, useState} from 'react';
import {Alert, Pressable, SectionList, StyleSheet, View} from 'react-native';
import {observer} from 'mobx-react-lite';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {History, PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing, type LucideIcon} from 'lucide-react-native';
import {Text} from '../components/AppText';
import {Avatar} from '../components/Avatar';
import {historyStore} from '../store/HistoryStore';
import {groupByDay, matchesFilter, outcomeLabel, type HistoryEntry, type HistoryFilter} from '../store/historyModel';
import {useStyles, useTheme, type Theme} from '../theme/ThemeContext';

const FILTERS: {key: HistoryFilter; label: string}[] = [
  {key: 'all', label: 'All'},
  {key: 'missed', label: 'Missed'},
  {key: 'outgoing', label: 'Outgoing'},
  {key: 'incoming', label: 'Incoming'},
];

export const HistoryScreen = observer(function HistoryScreenImpl() {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const entries = historyStore.entries;
  const sections = useMemo(() => groupByDay(entries.filter(e => matchesFilter(e, filter))), [entries, filter]);

  return (
    <View style={[styles.root, {paddingTop: insets.top + 12}]}>
      <Text style={styles.title}>History</Text>
      <View style={styles.filters}>
        {FILTERS.map(f => {
          const on = f.key === filter;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              accessibilityRole="button"
              accessibilityState={{selected: on}}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <SectionList
        sections={sections}
        keyExtractor={e => e.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({section}) => <Text style={styles.section}>{section.title.toUpperCase()}</Text>}
        renderItem={({item}) => <Row entry={item} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <History color={colors.textMuted} size={40} strokeWidth={1.5} />
            <Text style={styles.emptyTitle}>No calls yet</Text>
            <Text style={styles.emptyBody}>Calls you make or receive appear here.</Text>
          </View>
        }
      />
    </View>
  );
});

function Row({entry}: {entry: HistoryEntry}) {
  const styles = useStyles(makeStyles);
  const {colors} = useTheme();
  const missed = entry.outcome === 'missed' || entry.outcome === 'rejected';
  const failed = entry.outcome === 'failed' || entry.outcome === 'no_answer' || entry.outcome === 'busy';
  const Icon: LucideIcon =
    entry.direction === 'incoming' ? (missed ? PhoneMissed : PhoneIncoming) : failed ? PhoneOff : PhoneOutgoing;
  const tint = missed || failed ? colors.danger : entry.outcome === 'dropped' ? colors.warning : colors.success;
  const time = new Date(entry.startedAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});

  const confirmDelete = () =>
    Alert.alert('Delete this call?', entry.peerName, [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Delete', style: 'destructive', onPress: () => historyStore.remove(entry.id)},
    ]);

  return (
    <Pressable onLongPress={confirmDelete} style={({pressed}) => [styles.row, pressed && {opacity: 0.7}]}>
      <Avatar name={entry.peerName} size={44} />
      <View style={styles.flex}>
        <Text style={[styles.peer, missed && {color: colors.danger}]}>{entry.peerName}</Text>
        <View style={styles.metaRow}>
          <Icon color={tint} size={14} />
          <Text style={styles.meta}>
            {entry.direction === 'incoming' ? 'Incoming' : 'Outgoing'} · {outcomeLabel(entry)}
          </Text>
        </View>
      </View>
      <Text style={styles.time}>{time}</Text>
    </Pressable>
  );
}

const makeStyles = ({colors, fonts, radii, spacing}: Theme) =>
  StyleSheet.create({
    root: {flex: 1, backgroundColor: colors.background},
    title: {fontFamily: fonts.semiBold, fontSize: 24, color: colors.text, paddingHorizontal: spacing.lg},
    filters: {flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md},
    chip: {paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, backgroundColor: colors.surfaceAlt},
    chipOn: {backgroundColor: colors.primaryFill},
    chipText: {fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary},
    chipTextOn: {color: colors.primaryText},
    list: {paddingHorizontal: spacing.lg, paddingBottom: 40, flexGrow: 1},
    section: {fontFamily: fonts.semiBold, fontSize: 11, letterSpacing: 1, color: colors.textMuted, marginTop: spacing.md, marginBottom: spacing.xs},
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.divider,
    },
    flex: {flex: 1},
    peer: {fontFamily: fonts.semiBold, fontSize: 15, color: colors.text},
    metaRow: {flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2},
    meta: {fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted},
    time: {fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted},
    empty: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingTop: 80},
    emptyTitle: {fontFamily: fonts.semiBold, fontSize: 16, color: colors.text},
    emptyBody: {fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted},
  });
