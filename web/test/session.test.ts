import { describe, expect, it } from 'vitest';
import { isAdministrator, loadStoredSession, standaloneIdentity, storeSession, type KeyValueStore } from '../src/session/session';

function memoryStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe('standaloneIdentity', () => {
  it('keeps one DeviceId per browser', () => {
    const store = memoryStore();
    const first = standaloneIdentity(store);
    const second = standaloneIdentity(store);
    expect(first.deviceId).not.toBe('');
    expect(second.deviceId).toBe(first.deviceId);
    expect(first.client).toBe('Jellyfin Metadata Grid');
  });

  it('still works when storage is unavailable', () => {
    expect(standaloneIdentity(null).deviceId).not.toBe('');
  });
});

describe('stored session', () => {
  it('saves, loads and clears', () => {
    const store = memoryStore();
    const session = { serverAddress: 'http://pi:8096', accessToken: 't', userId: 'u' };
    storeSession(session, store);
    expect(loadStoredSession(store)).toEqual(session);
    storeSession(null, store);
    expect(loadStoredSession(store)).toBeNull();
  });

  it('treats malformed data as signed out', () => {
    const store = memoryStore();
    store.setItem('metadataGrid.session', '{"serverAddress":1}');
    expect(loadStoredSession(store)).toBeNull();
    store.setItem('metadataGrid.session', 'not json');
    expect(loadStoredSession(store)).toBeNull();
  });
});

describe('isAdministrator', () => {
  it('reads the user policy', () => {
    expect(isAdministrator({ Policy: { IsAdministrator: true } } as never)).toBe(true);
    expect(isAdministrator({})).toBe(false);
  });
});
