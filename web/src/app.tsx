import { useEffect, useMemo, useState } from 'preact/hooks';
import { JellyfinHttpError } from './jellyfin/client';
import { isEmbedded, requestHostSession } from './session/host-bridge';
import { loadStoredSession, openSession, standaloneIdentity, storeSession, type Session } from './session/session';
import { SignInScreen } from './session/sign-in-screen';
import { Workspace } from './workspace';

/** How long to wait for the dashboard page to hand over its session. */
const HOST_TIMEOUT_MS = 3_000;

type State =
  | { kind: 'starting' }
  | { kind: 'signed-out'; error: string | null }
  | { kind: 'ready'; session: Session };

/**
 * Inside the plugin's dashboard page the app borrows the admin's session
 * through the host bridge; anywhere else (dev mode, or opened at its URL) it
 * signs in itself. ADR 0003.
 */
async function startSession(identity: ReturnType<typeof standaloneIdentity>): Promise<State> {
  if (isEmbedded()) {
    const host = await requestHostSession(window, HOST_TIMEOUT_MS);
    if (host) {
      try {
        return { kind: 'ready', session: await openSession('embedded', host.serverAddress, host.identity, host.accessToken) };
      } catch (e) {
        return { kind: 'signed-out', error: `The dashboard session could not be used: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
  }
  const stored = loadStoredSession();
  if (stored) {
    try {
      return { kind: 'ready', session: await openSession('standalone', stored.serverAddress, identity, stored.accessToken) };
    } catch (e) {
      if (e instanceof JellyfinHttpError && e.status === 401) storeSession(null);
      return { kind: 'signed-out', error: e instanceof JellyfinHttpError && e.status === 401 ? 'Your session has expired. Sign in again.' : null };
    }
  }
  return { kind: 'signed-out', error: null };
}

export function App() {
  const identity = useMemo(() => standaloneIdentity(), []);
  const [state, setState] = useState<State>({ kind: 'starting' });

  useEffect(() => {
    void startSession(identity).then(setState);
  }, [identity]);

  async function signOut(session: Session) {
    try {
      await session.client.signOut();
    } catch {
      // The token is dropped locally either way.
    }
    storeSession(null);
    setState({ kind: 'signed-out', error: null });
  }

  switch (state.kind) {
    case 'starting':
      return <p class="starting muted">Connecting…</p>;
    case 'signed-out':
      return (
        <SignInScreen identity={identity} initialError={state.error} onSignedIn={(session) => setState({ kind: 'ready', session })} />
      );
    case 'ready':
      return (
        <Workspace
          session={state.session}
          onSignOut={state.session.mode === 'standalone' ? () => void signOut(state.session) : undefined}
        />
      );
  }
}
