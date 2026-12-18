/**
 * CallStore unit tests: native module is mocked, events are injected through the
 * captured onCallEvent handler.
 */
let mockEmit: (e: {type: string; payload: string}) => void = () => {};
const mockRemove = jest.fn();

jest.mock('../src/specs/NativeP2PCall', () => ({
  __esModule: true,
  default: {
    onCallEvent: jest.fn((handler: typeof mockEmit) => {
      mockEmit = handler;
      return {remove: mockRemove};
    }),
    startLocalServer: jest.fn(async () =>
      JSON.stringify({roomId: 'ABC234', port: 8765, ips: [{interface: 'wlan0', ip: '192.168.1.5'}]}),
    ),
    stopLocalServer: jest.fn(async () => {}),
    endCall: jest.fn(async () => {}),
    connectToHost: jest.fn(async () => {
      const err: any = new Error('Unable to reach host');
      err.code = 'CONNECT_FAILED';
      throw err;
    }),
    setAppInBackground: jest.fn(),
    startDiscovery: jest.fn(),
    stopDiscovery: jest.fn(),
  },
}));

import NativeP2PCall from '../src/specs/NativeP2PCall';
import {CallStore, describeEndReason} from '../src/store/CallStore';

const send = (type: string, payload: object) => mockEmit({type, payload: JSON.stringify(payload)});

describe('CallStore', () => {
  test('attach() subscribes only once and disposer removes it', () => {
    const store = new CallStore();
    const dispose = store.attach();
    store.attach();
    expect(NativeP2PCall.onCallEvent).toHaveBeenCalledTimes(1);
    dispose();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  test('host start stores room info', async () => {
    const store = new CallStore();
    await store.startHost();
    expect(store.server?.roomId).toBe('ABC234');
    expect(store.role).toBe('host');
  });

  test('call lifecycle events update state and end reason', () => {
    const store = new CallStore();
    store.attach();
    send('connectionState', {state: 'connected', role: 'host', roomId: 'ABC234', reason: null, peer: '192.168.1.9', attempt: 0});
    expect(store.isConnected).toBe(true);
    expect(store.peer).toBe('192.168.1.9');

    send('callState', {state: 'incoming', reason: null, role: 'host'});
    expect(store.isInCall).toBe(true);

    send('callState', {state: 'active', reason: null, role: 'host'});
    expect(store.callStartedAt).not.toBeNull();

    send('mediaState', {
      local: {mic: false, camera: true, sendingVideo: true, frontCamera: true},
      remote: {mic: true, camera: false},
    });
    expect(store.media.local.mic).toBe(false);
    expect(store.media.remote.camera).toBe(false);

    send('callState', {state: 'ended', reason: 'network_lost', role: 'host'});
    expect(store.isInCall).toBe(false);
    expect(store.callStartedAt).toBeNull();
    expect(store.media.local.mic).toBe(true);
    expect(describeEndReason(store.lastCallEnd!.reason)).toMatch(/network lost/);
  });

  test('discovery de-duplicates hosts by service name', () => {
    const store = new CallStore();
    store.attach();
    const host = {serviceName: 'P2PCall-ABC234', ip: '192.168.1.5', port: 8765, roomId: 'ABC234'};
    send('hostFound', host);
    send('hostFound', {...host, ip: '192.168.1.6'});
    expect(store.discovered).toHaveLength(1);
    expect(store.discovered[0].ip).toBe('192.168.1.6');
    send('hostLost', {serviceName: host.serviceName});
    expect(store.discovered).toHaveLength(0);
  });

  test('native rejections surface as lastError', async () => {
    const store = new CallStore();
    await store.connect('10.0.0.1', 8765, 'ABC234');
    expect(store.lastError?.code).toBe('CONNECT_FAILED');
    expect(store.busy).toBe(false);
  });
});
