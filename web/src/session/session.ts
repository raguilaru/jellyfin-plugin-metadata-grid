import type { ClientIdentity } from '../jellyfin/authorization';
import { createJellyfinClient, type JellyfinClient } from '../jellyfin/client';
import type { UserDto } from '../jellyfin/types';

export const APP_NAME = 'Jellyfin Metadata Grid';
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? '0.1.0';

/**
 * A signed-in connection to one Server.
 *
 * - `standalone`: this app signed in itself (dev mode, or opened at its URL).
 *   Its token is its own and is remembered in this browser.
 * - `embedded`: borrowed from the dashboard page's admin session through the
 *   host bridge. Never stored: the dashboard owns that token.
 */
export type Session = {
  mode: 'standalone' | 'embedded';
  client: JellyfinClient;
  serverAddress: string;
  accessToken: string;
  identity: ClientIdentity;
  user: UserDto;
  userId: string;
};

export function isAdministrator(user: UserDto): boolean {
  return user.Policy?.IsAdministrator === true;
}

/** Minimal Storage so tests can pass a Map-backed fake. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const DEVICE_ID_KEY = 'metadataGrid.deviceId';
const SESSION_KEY = 'metadataGrid.session';

function safeStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function randomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function describeDevice(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Edge';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Browser';
}

/** This browser's identity for standalone sign-in; the DeviceId is kept across visits. */
export function standaloneIdentity(store: KeyValueStore | null = safeStorage()): ClientIdentity {
  let deviceId: string | null = null;
  try {
    deviceId = store?.getItem(DEVICE_ID_KEY) ?? null;
    if (deviceId === null) {
      deviceId = randomId();
      store?.setItem(DEVICE_ID_KEY, deviceId);
    }
  } catch {
    deviceId ??= randomId();
  }
  return { client: APP_NAME, device: describeDevice(), deviceId, version: APP_VERSION };
}

export type StoredSession = { serverAddress: string; accessToken: string; userId: string };

export function loadStoredSession(store: KeyValueStore | null = safeStorage()): StoredSession | null {
  try {
    const raw = store?.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.serverAddress === 'string' && typeof parsed.accessToken === 'string' && typeof parsed.userId === 'string') {
      return { serverAddress: parsed.serverAddress, accessToken: parsed.accessToken, userId: parsed.userId };
    }
  } catch {
    // Unreadable or blocked storage: behave as signed out.
  }
  return null;
}

export function storeSession(session: StoredSession | null, store: KeyValueStore | null = safeStorage()): void {
  try {
    if (session === null) store?.removeItem(SESSION_KEY);
    else store?.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage is a convenience only.
  }
}

const LAST_ADDRESS_KEY = 'metadataGrid.lastServerAddress';

export function lastServerAddress(store: KeyValueStore | null = safeStorage()): string {
  try {
    const stored = store?.getItem(LAST_ADDRESS_KEY);
    if (stored) return stored;
  } catch {
    // ignore
  }
  return import.meta.env.VITE_JELLYFIN_URL ?? '';
}

export function rememberServerAddress(address: string, store: KeyValueStore | null = safeStorage()): void {
  try {
    store?.setItem(LAST_ADDRESS_KEY, address);
  } catch {
    // ignore
  }
}

/** Builds a Session from a token, checking it with `GET /Users/Me`. */
export async function openSession(
  mode: Session['mode'],
  serverAddress: string,
  identity: ClientIdentity,
  accessToken: string,
): Promise<Session> {
  const client = createJellyfinClient({ serverAddress, identity, token: accessToken });
  const user = await client.getCurrentUser();
  return {
    mode,
    client,
    serverAddress: client.serverAddress,
    accessToken,
    identity,
    user,
    userId: user.Id ?? '',
  };
}
