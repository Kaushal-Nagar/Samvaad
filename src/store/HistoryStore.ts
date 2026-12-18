import {makeAutoObservable} from 'mobx';
import {outcomeFor, type CallDirection, type HistoryEntry} from './historyModel';
import {readJson, writeJson} from './storage';

const KEY = '@lvc/history';
const MAX = 200;

interface Pending {
  peerName: string;
  role: 'host' | 'client';
  direction: CallDirection;
  startedAt: number;
  connectedAt?: number;
}

/** Persistent call log, written from CallStore's call-state transitions. */
class HistoryStore {
  entries: HistoryEntry[] = [];
  private pending: Pending | null = null;

  constructor() {
    makeAutoObservable<HistoryStore, 'pending'>(this, {pending: false}, {autoBind: true});
  }

  load() {
    const list = readJson<HistoryEntry[]>(KEY, []);
        this.entries = Array.isArray(list) ? list : [];
  }

  begin(direction: CallDirection, role: 'host' | 'client', peerName: string) {
    this.pending = {direction, role, peerName, startedAt: Date.now()};
  }

  updatePeer(peerName: string) {
    if (this.pending) {
      this.pending.peerName = peerName;
    }
  }

  markConnected() {
    if (this.pending && !this.pending.connectedAt) {
      this.pending.connectedAt = Date.now();
    }
  }

  finish(reason: string | null) {
    const p = this.pending;
    if (!p) {
      return;
    }
    this.pending = null;
    const endedAt = Date.now();
    const entry: HistoryEntry = {
      id: `${p.startedAt}-${Math.random().toString(36).slice(2, 7)}`,
      peerName: p.peerName,
      role: p.role,
      direction: p.direction,
      outcome: outcomeFor(reason, p.connectedAt != null),
      startedAt: p.startedAt,
      connectedAt: p.connectedAt,
      endedAt,
      durationSec: p.connectedAt ? Math.round((endedAt - p.connectedAt) / 1000) : 0,
      endReason: reason,
    };
    this.entries = [entry, ...this.entries].slice(0, MAX);
    writeJson(KEY, this.entries);
  }

  remove(id: string) {
    this.entries = this.entries.filter(e => e.id !== id);
    writeJson(KEY, this.entries);
  }

  clear() {
    this.entries = [];
    writeJson(KEY, []);
  }
}

export const historyStore = new HistoryStore();
