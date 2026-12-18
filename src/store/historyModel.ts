/** Pure history types + helpers (no React Native imports, unit-testable). */

export type CallDirection = 'incoming' | 'outgoing';
export type CallOutcome = 'completed' | 'missed' | 'rejected' | 'no_answer' | 'busy' | 'failed' | 'dropped' | 'cancelled';

export interface HistoryEntry {
  id: string;
  peerName: string;
  role: 'host' | 'client';
  direction: CallDirection;
  outcome: CallOutcome;
  startedAt: number;
  connectedAt?: number;
  endedAt: number;
  durationSec: number;
  endReason: string | null;
}

export type HistoryFilter = 'all' | 'missed' | 'outgoing' | 'incoming';

/** Maps the native end reason (+ whether media ever connected) to a user-facing outcome. */
export function outcomeFor(reason: string | null, connected: boolean): CallOutcome {
  if (reason === 'network_lost') {
    return connected ? 'dropped' : 'failed';
  }
  if (connected) {
    return 'completed';
  }
  switch (reason) {
    case 'missed':
    case 'remote_cancelled':
      return 'missed';
    case 'no_answer':
      return 'no_answer';
    case 'rejected':
    case 'rejected_local':
      return 'rejected';
    case 'busy':
      return 'busy';
    case 'local_hangup':
      return 'cancelled';
    case 'remote_hangup':
      return 'missed';
    default:
      return 'failed';
  }
}

export function matchesFilter(e: HistoryEntry, f: HistoryFilter): boolean {
  switch (f) {
    case 'missed':
      return e.direction === 'incoming' && (e.outcome === 'missed' || e.outcome === 'rejected');
    case 'outgoing':
      return e.direction === 'outgoing';
    case 'incoming':
      return e.direction === 'incoming';
    default:
      return true;
  }
}

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function dayLabel(t: number, now: number = Date.now()): string {
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
  if (diff === 0) {
    return 'Today';
  }
  if (diff === 1) {
    return 'Yesterday';
  }
  const d = new Date(t);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function groupByDay(entries: HistoryEntry[], now: number = Date.now()) {
  const sections: {title: string; data: HistoryEntry[]}[] = [];
  for (const e of entries) {
    const title = dayLabel(e.startedAt, now);
    const last = sections[sections.length - 1];
    if (last && last.title === title) {
      last.data.push(e);
    } else {
      sections.push({title, data: [e]});
    }
  }
  return sections;
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function outcomeLabel(e: HistoryEntry): string {
  switch (e.outcome) {
    case 'completed':
      return formatDuration(e.durationSec);
    case 'dropped':
      return `${formatDuration(e.durationSec)} · dropped (network)`;
    case 'missed':
      return 'Missed';
    case 'rejected':
      return 'Declined';
    case 'no_answer':
      return 'No answer';
    case 'busy':
      return 'Busy';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Failed';
  }
}
