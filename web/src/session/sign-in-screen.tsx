import { useEffect, useRef, useState } from 'preact/hooks';
import type { ClientIdentity } from '../jellyfin/authorization';
import {
  createJellyfinClient,
  JellyfinHttpError,
  normalizeServerAddress,
  serverMajorVersion,
  type JellyfinClient,
} from '../jellyfin/client';
import type { AuthenticationResult, PublicSystemInfo } from '../jellyfin/types';
import {
  lastServerAddress,
  openSession,
  rememberServerAddress,
  storeSession,
  type Session,
} from './session';

type Props = {
  identity: ClientIdentity;
  onSignedIn(session: Session): void;
  initialError?: string | null;
};

const QUICK_CONNECT_POLL_MS = 5_000;
const QUICK_CONNECT_GIVE_UP_MS = 5 * 60_000;

function describeError(error: unknown): string {
  if (error instanceof JellyfinHttpError) {
    if (error.status === 401) return 'The server refused the sign-in. Check the username and password.';
    return error.message;
  }
  if (error instanceof TypeError) {
    return 'Could not reach the server. Check the address, and that the server allows this origin (CORS).';
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Standalone sign-in (dev mode, or the app opened at its own URL): server
 * address, then username/password or Quick Connect. Inside the dashboard the
 * app borrows the admin's session instead and never shows this.
 */
export function SignInScreen({ identity, onSignedIn, initialError = null }: Props) {
  const [address, setAddress] = useState(lastServerAddress());
  const [server, setServer] = useState<{ client: JellyfinClient; info: PublicSystemInfo; quickConnect: boolean } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [quickCode, setQuickCode] = useState<string | null>(null);
  const cancelQuick = useRef<(() => void) | null>(null);

  useEffect(() => () => cancelQuick.current?.(), []);

  async function connect(event: Event) {
    event.preventDefault();
    const serverAddress = normalizeServerAddress(address);
    if (serverAddress === '') return;
    setBusy(true);
    setError(null);
    try {
      const client = createJellyfinClient({ serverAddress, identity });
      const info = await client.getPublicSystemInfo();
      const major = serverMajorVersion(info.Version);
      if (!(major >= 12)) {
        throw new Error(`This plugin needs Jellyfin 12 or later; the server reports ${info.Version ?? 'an unknown version'}.`);
      }
      const quickConnect = await client.isQuickConnectEnabled().catch(() => false);
      rememberServerAddress(serverAddress);
      setAddress(serverAddress);
      setServer({ client, info, quickConnect });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function finish(result: AuthenticationResult) {
    if (!server || !result.AccessToken) throw new Error('The server did not return an access token.');
    const session = await openSession('standalone', server.client.serverAddress, identity, result.AccessToken);
    storeSession({ serverAddress: session.serverAddress, accessToken: session.accessToken, userId: session.userId });
    onSignedIn(session);
  }

  async function signIn(event: Event) {
    event.preventDefault();
    if (!server) return;
    setBusy(true);
    setError(null);
    try {
      await finish(await server.client.authenticateByName(username, password));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  async function quickConnect() {
    if (!server) return;
    setBusy(true);
    setError(null);
    let cancelled = false;
    cancelQuick.current = () => {
      cancelled = true;
    };
    try {
      const started = await server.client.initiateQuickConnect();
      if (!started.Secret || !started.Code) throw new Error('Quick Connect did not return a code.');
      setQuickCode(started.Code);
      const deadline = Date.now() + QUICK_CONNECT_GIVE_UP_MS;
      while (!cancelled) {
        await new Promise((r) => setTimeout(r, QUICK_CONNECT_POLL_MS));
        if (cancelled) return;
        if (Date.now() > deadline) throw new Error('The Quick Connect code was not approved in time. Start again.');
        const state = await server.client.getQuickConnectState(started.Secret);
        if (state.Authenticated) {
          await finish(await server.client.authenticateWithQuickConnect(started.Secret));
          return;
        }
      }
    } catch (e) {
      if (e instanceof JellyfinHttpError && e.status === 404) {
        setError('The Quick Connect request expired, was withdrawn, or was already used. Start again.');
      } else {
        setError(describeError(e));
      }
    } finally {
      cancelQuick.current = null;
      setQuickCode(null);
      setBusy(false);
    }
  }

  return (
    <main class="sign-in">
      <h1>Metadata Grid</h1>
      <p class="muted">Sign in to a Jellyfin 12 server. Editing metadata needs an administrator account.</p>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {!server ? (
        <form onSubmit={connect}>
          <label>
            Server address
            <input
              type="url"
              inputMode="url"
              placeholder="http://jellyfin.local:8096"
              value={address}
              onInput={(e) => setAddress(e.currentTarget.value)}
              required
              autoFocus
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        </form>
      ) : quickCode ? (
        <div class="quick-connect">
          <p>
            In a signed-in Jellyfin app, open <em>Quick Connect</em> and enter this code:
          </p>
          <p class="code">{quickCode}</p>
          <button type="button" onClick={() => cancelQuick.current?.()}>
            Cancel
          </button>
        </div>
      ) : (
        <form onSubmit={signIn}>
          <p class="muted">
            {server.info.ServerName} · Jellyfin {server.info.Version} ·{' '}
            <button type="button" class="link" onClick={() => setServer(null)}>
              change
            </button>
          </p>
          <label>
            Username
            <input value={username} onInput={(e) => setUsername(e.currentTarget.value)} autoComplete="username" required autoFocus />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onInput={(e) => setPassword(e.currentTarget.value)}
              autoComplete="current-password"
            />
          </label>
          <div class="row">
            <button type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            {server.quickConnect && (
              <button type="button" disabled={busy} onClick={() => void quickConnect()}>
                Use Quick Connect
              </button>
            )}
          </div>
        </form>
      )}
    </main>
  );
}
