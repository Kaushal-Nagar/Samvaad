import type {EventSubscription} from 'react-native';
import NativeP2PCall, {type NativeCallEvent} from '../specs/NativeP2PCall';

// ---------------------------------------------------------------- event model

export type ConnectionStateName =
  | 'idle'
  | 'listening'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'failed';

export type CallStateName =
  | 'idle'
  | 'outgoing'
  | 'incoming'
  | 'connecting'
  | 'active'
  | 'reconnecting'
  | 'ended';

export type Role = 'none' | 'host' | 'client';

export interface LocalIp {
  interface: string;
  ip: string;
}

export interface ServerInfo {
  roomId: string;
  port: number;
  ips: LocalIp[];
}

export interface CallAlertStatus {
  fullScreenAllowed: boolean;
  batteryUnrestricted: boolean;
  /** e.g. "Phone Master" on Infinix/Tecno/itel, else null */
  oemBackgroundManager: string | null;
}

export interface NativeState {
  role: Role;
  connectionState: ConnectionStateName;
  callState: CallStateName;
  roomId: string;
  port: number;
  hostIp: string;
  peer: string | null;
  peerName: string | null;
  ips: LocalIp[];
}

export interface DiscoveredHost {
  serviceName: string;
  ip: string;
  port: number;
  roomId: string;
  name: string;
}

export type AudioRouteId = 'speaker' | 'earpiece' | 'wired' | 'bluetooth';

export interface AudioRoutes {
  routes: {id: AudioRouteId; label: string}[];
  selected: AudioRouteId;
}

export interface MediaState {
  local: {mic: boolean; camera: boolean; sendingVideo: boolean; frontCamera: boolean};
  remote: {mic: boolean; camera: boolean};
}

export type P2PEvent =
  | {type: 'serverState'; payload: Partial<ServerInfo> & {state: 'listening' | 'stopped' | 'error'; error?: string}}
  | {
      type: 'connectionState';
      payload: {
        state: ConnectionStateName;
        role: Role;
        roomId: string;
        reason: string | null;
        peer: string | null;
        peerName: string | null;
        attempt: number;
      };
    }
  | {type: 'callState'; payload: {state: CallStateName; reason: string | null; role: Role}}
  | {type: 'incomingCall'; payload: {from: string; roomId: string; peerName: string}}
  | {type: 'hostFound'; payload: DiscoveredHost}
  | {type: 'hostLost'; payload: {serviceName: string}}
  | {type: 'discoveryState'; payload: {active: boolean; error: string | null}}
  | {type: 'mediaState'; payload: MediaState}
  | {type: 'iceState'; payload: {state: string}}
  | {type: 'peerConnectionState'; payload: {state: string}}
  | {type: 'audioInterruption'; payload: {interrupted: boolean}}
  | {type: 'audioRoutes'; payload: AudioRoutes}
  | {type: 'network'; payload: {wifi: boolean}}
  | {type: 'error'; payload: {code: string; message: string}};

function decode(raw: NativeCallEvent): P2PEvent | null {
  try {
    return {type: raw.type, payload: JSON.parse(raw.payload)} as P2PEvent;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- API

/**
 * Typed facade over the `P2PCall` TurboModule.
 * Native returns JSON strings for structured results to keep the codegen spec flat.
 */
export const P2PCall = {
  async startLocalServer(): Promise<ServerInfo> {
    return JSON.parse(await NativeP2PCall.startLocalServer());
  },
  stopLocalServer: () => NativeP2PCall.stopLocalServer(),
  startDiscovery: () => NativeP2PCall.startDiscovery(),
  stopDiscovery: () => NativeP2PCall.stopDiscovery(),
  connectToHost: (ip: string, port: number, roomId: string) =>
    NativeP2PCall.connectToHost(ip, port, roomId),
  disconnect: () => NativeP2PCall.disconnect(),
  startVideoCall: () => NativeP2PCall.startVideoCall(),
  acceptCall: () => NativeP2PCall.acceptCall(),
  rejectCall: () => NativeP2PCall.rejectCall(),
  endCall: () => NativeP2PCall.endCall(),
  switchCamera: () => NativeP2PCall.switchCamera(),
  toggleMicrophone: () => NativeP2PCall.toggleMicrophone(),
  toggleCamera: () => NativeP2PCall.toggleCamera(),
  setAppInBackground: (background: boolean) => NativeP2PCall.setAppInBackground(background),
  setDeviceName: (name: string) => NativeP2PCall.setDeviceName(name),
  setAudioRoute: (route: AudioRouteId) => NativeP2PCall.setAudioRoute(route),
  getStableDeviceId: (): string => NativeP2PCall.getStableDeviceId(),
  getCallAlertStatus: (): CallAlertStatus => JSON.parse(NativeP2PCall.getCallAlertStatus()),
  openCallAlertSettings: (kind: 'fullScreen' | 'battery' | 'oemBackground') => NativeP2PCall.openCallAlertSettings(kind),
  async getState(): Promise<NativeState> {
    return JSON.parse(await NativeP2PCall.getState());
  },
  async getLocalIpAddresses(): Promise<LocalIp[]> {
    return JSON.parse(await NativeP2PCall.getLocalIpAddresses());
  },

  /** One native subscription; the caller owns the returned handle and must remove it. */
  subscribe(handler: (event: P2PEvent) => void): EventSubscription {
    return NativeP2PCall.onCallEvent(raw => {
      const event = decode(raw);
      if (event) {
        handler(event);
      }
    });
  },
};
