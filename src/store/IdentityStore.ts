import {makeAutoObservable} from 'mobx';
import {generateName, nameForDevice} from '../identity/names';
import {P2PCall} from '../native/P2PCall';
import {readJson, writeJson} from './storage';

const KEY = '@lvc/name';
export const MAX_NAME = 24;

/** This device's Sanskrit display name (LocalSend-style), persisted and mirrored to native. */
class IdentityStore {
  name = '';
  loaded = false;

  constructor() {
    makeAutoObservable(this, {}, {autoBind: true});
  }

  load() {
    // A user-chosen name (edit/shuffle) wins; otherwise derive it from ANDROID_ID so the same
    // phone keeps the same name across reinstalls.
    let name = readJson<string | null>(KEY, null);
    if (!name) {
      let deviceId = '';
      try {
        deviceId = P2PCall.getStableDeviceId();
      } catch {
        deviceId = '';
      }
      name = nameForDevice(deviceId);
    }
    this.name = name!;
    this.loaded = true;
    P2PCall.setDeviceName(name);
  }

  setName(raw: string): boolean {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME);
    if (!name) {
      return false;
    }
    this.name = name;
    writeJson(KEY, name);
    P2PCall.setDeviceName(name);
    return true;
  }

  shuffle() {
    let next = generateName();
    while (next === this.name) {
      next = generateName();
    }
    this.setName(next);
  }
}

export const identityStore = new IdentityStore();
