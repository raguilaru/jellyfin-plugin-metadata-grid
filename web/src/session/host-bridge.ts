/**
 * The hand-off between the plugin's dashboard page (the "host") and this app
 * running inside its iframe. ADR 0003.
 *
 * The dashboard page already holds a signed-in admin's `window.ApiClient`. The
 * app asks for it with a `ready` message; the host answers with the server
 * address, the token and the identity (Client/Device/DeviceId/Version) that
 * token was issued to. The app reuses that identity verbatim, because the
 * Server rewrites a token's device record when a request carries a different
 * DeviceId.
 *
 * Both sides check `event.source` and `event.origin`: the iframe is served by
 * the same Jellyfin, so both are same-origin, and any other sender is ignored.
 */
import type { ClientIdentity } from '../jellyfin/authorization';

export const APP_MESSAGE_SOURCE = 'jellyfin-metadata-grid-app';
export const HOST_MESSAGE_SOURCE = 'jellyfin-metadata-grid-host';

export type HostSession = {
  serverAddress: string;
  accessToken: string;
  userId: string;
  identity: ClientIdentity;
};

/** The slice of `window` the bridge needs, so tests can supply a fake. */
export type BridgeWindow = {
  readonly parent: { postMessage(message: unknown, targetOrigin: string): void };
  readonly location: { readonly origin: string };
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
};

export function isEmbedded(win: { parent: unknown } = window): boolean {
  return win.parent !== win;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/** Validates a host message's payload; anything malformed yields null. */
export function parseHostSessionMessage(data: unknown): HostSession | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m.source !== HOST_MESSAGE_SOURCE || m.type !== 'session') return null;
  const fields = ['serverAddress', 'accessToken', 'userId', 'client', 'device', 'deviceId', 'version'] as const;
  for (const field of fields) {
    if (!nonEmptyString(m[field])) return null;
  }
  return {
    serverAddress: m.serverAddress as string,
    accessToken: m.accessToken as string,
    userId: m.userId as string,
    identity: {
      client: m.client as string,
      device: m.device as string,
      deviceId: m.deviceId as string,
      version: m.version as string,
    },
  };
}

/**
 * Asks the host page for its session. Resolves null if no valid answer
 * arrives within `timeoutMs` (for example when the app is opened directly at
 * its URL, or framed by something that is not the plugin's dashboard page).
 */
export function requestHostSession(win: BridgeWindow, timeoutMs: number): Promise<HostSession | null> {
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== win.parent || event.origin !== win.location.origin) return;
      const session = parseHostSessionMessage(event.data);
      if (session === null) return;
      finish(session);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    function finish(result: HostSession | null) {
      clearTimeout(timer);
      win.removeEventListener('message', onMessage);
      resolve(result);
    }
    win.addEventListener('message', onMessage);
    win.parent.postMessage({ source: APP_MESSAGE_SOURCE, type: 'ready' }, win.location.origin);
  });
}
