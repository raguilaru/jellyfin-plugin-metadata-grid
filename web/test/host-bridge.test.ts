import { describe, expect, it, vi } from 'vitest';
import {
  APP_MESSAGE_SOURCE,
  HOST_MESSAGE_SOURCE,
  parseHostSessionMessage,
  requestHostSession,
  type BridgeWindow,
} from '../src/session/host-bridge';

const ORIGIN = 'https://jellyfin.example.org';

const validMessage = {
  source: HOST_MESSAGE_SOURCE,
  type: 'session',
  serverAddress: `${ORIGIN}/jellyfin`,
  accessToken: 'token',
  userId: 'user',
  client: 'Jellyfin Web',
  device: 'Firefox',
  deviceId: 'device',
  version: '12.4.0',
};

function fakeWindow() {
  const listeners = new Set<(event: MessageEvent) => void>();
  const parent = { postMessage: vi.fn() };
  const win: BridgeWindow = {
    parent,
    location: { origin: ORIGIN },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
  };
  const deliver = (data: unknown, source: unknown = parent, origin = ORIGIN) => {
    for (const listener of [...listeners]) listener({ data, source, origin } as MessageEvent);
  };
  return { win, parent, listeners, deliver };
}

describe('parseHostSessionMessage', () => {
  it('accepts a complete session message', () => {
    expect(parseHostSessionMessage(validMessage)).toEqual({
      serverAddress: `${ORIGIN}/jellyfin`,
      accessToken: 'token',
      userId: 'user',
      identity: { client: 'Jellyfin Web', device: 'Firefox', deviceId: 'device', version: '12.4.0' },
    });
  });

  it.each([
    ['null', null],
    ['a string', 'session'],
    ['the wrong source', { ...validMessage, source: 'someone-else' }],
    ['the wrong type', { ...validMessage, type: 'ready' }],
    ['a missing token', { ...validMessage, accessToken: undefined }],
    ['an empty deviceId', { ...validMessage, deviceId: '' }],
  ])('rejects %s', (_label, data) => {
    expect(parseHostSessionMessage(data)).toBeNull();
  });
});

describe('requestHostSession', () => {
  it('announces readiness to the parent, restricted to its own origin', () => {
    const { win, parent } = fakeWindow();
    void requestHostSession(win, 1000);
    expect(parent.postMessage).toHaveBeenCalledWith({ source: APP_MESSAGE_SOURCE, type: 'ready' }, ORIGIN);
  });

  it('resolves with the session from the parent and stops listening', async () => {
    const { win, deliver, listeners } = fakeWindow();
    const pending = requestHostSession(win, 1000);
    deliver(validMessage);
    await expect(pending).resolves.toMatchObject({ accessToken: 'token' });
    expect(listeners.size).toBe(0);
  });

  it('ignores messages from another origin or another window', async () => {
    vi.useFakeTimers();
    try {
      const { win, deliver } = fakeWindow();
      const pending = requestHostSession(win, 1000);
      deliver(validMessage, win.parent, 'https://evil.example');
      deliver(validMessage, { postMessage() {} });
      vi.advanceTimersByTime(1000);
      await expect(pending).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
