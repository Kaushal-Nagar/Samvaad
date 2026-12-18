import {makeAutoObservable, runInAction} from 'mobx';
import {historyStore} from './HistoryStore';
import type {EventSubscription} from 'react-native';
import {
  P2PCall,
  type CallStateName,
  type ConnectionStateName,
  type DiscoveredHost,
  type AudioRoutes,
  type AudioRouteId,
  type MediaState,
  type P2PEvent,
  type Role,
  type ServerInfo,
} from '../native/P2PCall';
import {
  ensureMediaPermissions,
  requestMediaPermissions,
  requestNotificationPermission,
  showPermissionHelp,
} from '../utils/permissions';

const DEFAULT_MEDIA: MediaState = {
  local: {mic: true, camera: true, sendingVideo: true, frontCamera: true},
  remote: {mic: true, camera: true},
};

const END_REASON_TEXT: Record<string, string> = {
  local_hangup: 'Call ended',
  remote_hangup: 'The other device ended the call',
  rejected: 'Call was declined',
  rejected_local: 'Call declined',
  busy: 'Host is busy on another call',
  no_answer: 'No answer',
  missed: 'Missed call',
  remote_cancelled: 'Caller cancelled',
  network_lost: 'Call dropped – network lost',
  peer_disconnected: 'Other device disconnected',
  peer_left: 'Other device left the room',
  host_left: 'Host closed the room',
  host_stopped: 'Room closed',
  media_error: 'Camera or microphone unavailable',
  error: 'Call failed',
};

export function describeEndReason(reason: string | null): string {
  return (reason && END_REASON_TEXT[reason]) || 'Call ended';
}

/**
 * App-wide call state. Owns the ONLY native event subscription:
 * [attach] is idempotent and returns a disposer, so React re-mounts / Fast Refresh
 * cannot register duplicate listeners.
 */
export class CallStore {
  role: Role = 'none';
  connectionState: ConnectionStateName = 'idle';
  connectionReason: string | null = null;
  peer: string | null = null;
  roomId: string | null = null;
  /** Display name of the other device (from the signaling handshake). */
  peerName: string | null = null;
  reconnectAttempt = 0;

  server: ServerInfo | null = null;
  discoveryActive = false;
  discovered: DiscoveredHost[] = [];

  callState: CallStateName = 'idle';
  callStateReason: string | null = null;
  incomingFrom: string | null = null;
  callStartedAt: number | null = null;
  lastCallEnd: {reason: string | null; at: number} | null = null;

  media: MediaState = DEFAULT_MEDIA;
  audioInterrupted = false;
  audioRoutes: AudioRoutes = {routes: [{id: 'speaker', label: 'Speaker'}], selected: 'speaker'};
  wifiAvailable = true;
  lastError: {code: string; message: string; at: number} | null = null;
  busy = false;

  private subscription: EventSubscription | null = null;

  constructor() {
    makeAutoObservable<CallStore, 'subscription'>(this, {subscription: false}, {autoBind: true});
  }

  // ------------------------------------------------------------ lifecycle

  attach(): () => void {
    if (!this.subscription) {
      this.subscription = P2PCall.subscribe(event => runInAction(() => this.onEvent(event)));
      // The native room/call outlives the UI (HostingService): pick up where it is.
      this.hydrate();
    }
    return () => {
      this.subscription?.remove();
      this.subscription = null;
    };
  }

  async hydrate() {
    try {
      const st = await P2PCall.getState();
      runInAction(() => {
        this.role = st.role;
        this.connectionState = st.connectionState;
        this.roomId = st.roomId || null;
        this.peer = st.peer ?? null;
        this.peerName = st.peerName ?? this.peerName;
        if (st.role === 'host' && st.roomId && st.port > 0) {
          this.server = {roomId: st.roomId, port: st.port, ips: st.ips};
        }
        if (st.callState && st.callState !== 'idle' && this.callState === 'idle') {
          this.callState = st.callState;
        }
      });
    } catch {
      // first launch: nothing to restore
    }
  }

  setAppInBackground(background: boolean) {
    P2PCall.setAppInBackground(background);
  }

  // ------------------------------------------------------------ derived

  get isInCall(): boolean {
    return this.callState !== 'idle' && this.callState !== 'ended';
  }

  get isConnected(): boolean {
    return this.connectionState === 'connected';
  }

  // ------------------------------------------------------------ host actions

  async startHost() {
    await this.run(async () => {
      await requestNotificationPermission();
      const info = await P2PCall.startLocalServer();
      runInAction(() => {
        this.server = info;
        this.role = 'host';
      });
    });
  }

  async stopHost() {
    await this.run(async () => {
      await P2PCall.stopLocalServer();
      runInAction(() => {
        this.server = null;
        this.role = 'none';
      });
    });
  }

  async refreshIps() {
    const ips = await P2PCall.getLocalIpAddresses();
    runInAction(() => {
      if (this.server) {
        this.server = {...this.server, ips};
      }
    });
  }

  // ------------------------------------------------------------ client actions

  startDiscovery() {
    this.discovered = [];
    P2PCall.startDiscovery();
  }

  stopDiscovery() {
    P2PCall.stopDiscovery();
    this.discoveryActive = false;
  }

  async connect(ip: string, port: number, roomId: string) {
    await this.run(async () => {
      await P2PCall.connectToHost(ip, port, roomId);
      runInAction(() => {
        this.role = 'client';
      });
    });
  }

  async disconnect() {
    await this.run(async () => {
      await P2PCall.disconnect();
      runInAction(() => {
        this.role = 'none';
      });
    });
  }

  // ------------------------------------------------------------ call actions

  async startCall() {
    if (!(await ensureMediaPermissions())) {
      return;
    }
    await this.run(() => P2PCall.startVideoCall());
  }

  async acceptCall() {
    const outcome = await requestMediaPermissions();
    // The caller may have cancelled while the permission dialog was open.
    if (this.callState !== 'incoming') {
      return;
    }
    if (outcome !== 'granted') {
      showPermissionHelp(outcome);
      await this.run(() => P2PCall.rejectCall());
      return;
    }
    await this.run(() => P2PCall.acceptCall());
  }

  async rejectCall() {
    await this.run(() => P2PCall.rejectCall());
  }

  async endCall() {
    await this.run(() => P2PCall.endCall());
  }

  async toggleMic() {
    await this.run(() => P2PCall.toggleMicrophone(), false);
  }

  async toggleCamera() {
    await this.run(() => P2PCall.toggleCamera(), false);
  }

  async setAudioRoute(route: AudioRouteId) {
    await this.run(() => P2PCall.setAudioRoute(route), false);
  }

  async switchCamera() {
    await this.run(() => P2PCall.switchCamera(), false);
  }

  clearError() {
    this.lastError = null;
  }

  dismissCallEnd() {
    this.lastCallEnd = null;
  }

  // ------------------------------------------------------------ internals

  private async run(task: () => Promise<unknown>, showBusy = true) {
    if (showBusy) {
      this.busy = true;
    }
    try {
      await task();
    } catch (e: any) {
      runInAction(() => {
        this.lastError = {code: e?.code ?? 'ERROR', message: e?.message ?? String(e), at: Date.now()};
      });
    } finally {
      if (showBusy) {
        runInAction(() => {
          this.busy = false;
        });
      }
    }
  }

  private onEvent(event: P2PEvent) {
    switch (event.type) {
      case 'serverState':
        if (event.payload.state === 'stopped') {
          this.server = null;
        } else if (event.payload.state === 'listening' && event.payload.roomId) {
          this.server = {
            roomId: event.payload.roomId,
            port: event.payload.port ?? 0,
            ips: event.payload.ips ?? [],
          };
        }
        break;

      case 'connectionState': {
        const p = event.payload;
        this.connectionState = p.state;
        this.connectionReason = p.reason;
        this.reconnectAttempt = p.attempt;
        this.role = p.role;
        this.roomId = p.roomId || null;
        if (p.peerName) {
          this.peerName = p.peerName;
        }
        if (p.peer) {
          this.peer = p.peer;
        } else if (p.state === 'listening' || p.state === 'idle') {
          this.peer = null;
        }
        break;
      }

      case 'callState': {
        const {state, reason} = event.payload;
        const role = event.payload.role === 'host' ? 'host' : 'client';
        if (state === 'ended') {
          historyStore.finish(reason);
          this.callState = 'idle';
          this.callStateReason = null;
          this.callStartedAt = null;
          this.incomingFrom = null;
          this.media = DEFAULT_MEDIA;
          this.audioInterrupted = false;
          this.lastCallEnd = {reason, at: Date.now()};
        } else {
          if (state === 'active' && this.callStartedAt == null) {
            this.callStartedAt = Date.now();
            historyStore.markConnected();
          }
          if (state === 'outgoing' && this.callState === 'idle') {
            historyStore.begin('outgoing', role, this.peerName ?? 'Host');
          }
          if (state === 'incoming' && this.callState === 'idle') {
            historyStore.begin('incoming', role, this.peerName ?? 'Client');
          }
          if (state === 'outgoing' || state === 'incoming') {
            this.lastCallEnd = null;
          }
          this.callState = state;
          this.callStateReason = reason;
        }
        break;
      }

      case 'incomingCall':
        this.incomingFrom = event.payload.from;
        if (event.payload.peerName) {
          this.peerName = event.payload.peerName;
          historyStore.updatePeer(event.payload.peerName);
        }
        break;

      case 'hostFound': {
        const host = event.payload;
        this.discovered = [
          ...this.discovered.filter(h => h.serviceName !== host.serviceName),
          host,
        ];
        break;
      }

      case 'hostLost':
        this.discovered = this.discovered.filter(h => h.serviceName !== event.payload.serviceName);
        break;

      case 'discoveryState':
        this.discoveryActive = event.payload.active;
        if (event.payload.error) {
          this.lastError = {code: 'DISCOVERY', message: event.payload.error, at: Date.now()};
        }
        break;

      case 'mediaState':
        this.media = event.payload;
        break;

      case 'audioRoutes':
        this.audioRoutes = event.payload;
        break;

      case 'audioInterruption':
        this.audioInterrupted = event.payload.interrupted;
        break;

      case 'network':
        this.wifiAvailable = event.payload.wifi;
        break;

      case 'error':
        this.lastError = {...event.payload, at: Date.now()};
        break;

      default:
        break;
    }
  }
}

export const callStore = new CallStore();
