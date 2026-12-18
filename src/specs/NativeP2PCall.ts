import type {CodegenTypes, TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

/**
 * Every native → JS notification travels through one typed emitter.
 * `type` is the event name, `payload` a JSON string decoded in src/native/P2PCall.ts.
 */
export type NativeCallEvent = {
  type: string;
  payload: string;
};

export interface Spec extends TurboModule {
  // Host
  startLocalServer(): Promise<string>;
  stopLocalServer(): Promise<void>;
  // Client
  startDiscovery(): void;
  stopDiscovery(): void;
  connectToHost(ip: string, port: CodegenTypes.Int32, roomId: string): Promise<void>;
  disconnect(): Promise<void>;
  // Call
  startVideoCall(): Promise<void>;
  acceptCall(): Promise<void>;
  rejectCall(): Promise<void>;
  endCall(): Promise<void>;
  // Media
  switchCamera(): Promise<boolean>;
  toggleMicrophone(): Promise<boolean>;
  toggleCamera(): Promise<boolean>;
  setAppInBackground(background: boolean): void;
  /** 'speaker' | 'earpiece' | 'wired' | 'bluetooth' */
  setAudioRoute(route: string): Promise<void>;
  /** Human-readable device name shared over NSD and the signaling handshake. */
  setDeviceName(name: string): void;
  /** Settings.Secure.ANDROID_ID: stable across reinstalls (resets only on factory reset). */
  getStableDeviceId(): string;
  /** JSON {fullScreenAllowed, batteryUnrestricted, oemBackgroundManager} */
  getCallAlertStatus(): string;
  /** 'fullScreen' | 'battery' | 'oemBackground' */
  openCallAlertSettings(kind: string): void;
  // Info
  getLocalIpAddresses(): Promise<string>;
  getState(): Promise<string>;

  readonly onCallEvent: CodegenTypes.EventEmitter<NativeCallEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('P2PCall');
