import { describe, expect, it, vi } from 'vitest';
import {
  createJellyfinClient,
  encodeQuery,
  JellyfinHttpError,
  normalizeServerAddress,
  serverMajorVersion,
} from '../src/jellyfin/client';

const identity = { client: 'Test', device: 'Node', deviceId: 'dev-1', version: '1.0.0' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('encodeQuery', () => {
  it('joins arrays with commas and skips unset values and empty arrays', () => {
    expect(encodeQuery({ a: 'x', b: ['Movie', 'Series'], c: undefined, d: [], e: true, f: 0 })).toBe(
      '?a=x&b=Movie%2CSeries&e=true&f=0',
    );
  });
  it('returns an empty string for no parameters', () => {
    expect(encodeQuery({})).toBe('');
  });
});

describe('normalizeServerAddress', () => {
  it.each([
    ['http://pi.local:8096/', 'http://pi.local:8096'],
    ['  https://jf.example.org/jellyfin// ', 'https://jf.example.org/jellyfin'],
    ['raspberrypi.local:8096', 'http://raspberrypi.local:8096'],
    ['', ''],
  ])('%s → %s', (input, expected) => {
    expect(normalizeServerAddress(input)).toBe(expected);
  });
});

describe('serverMajorVersion', () => {
  it('parses the leading number, not a string compare', () => {
    expect(serverMajorVersion('12.4.0')).toBe(12);
    expect(serverMajorVersion('9.10.1')).toBe(9);
    expect(serverMajorVersion(undefined)).toBeNaN();
  });
});

describe('createJellyfinClient', () => {
  it('sends the Authorization header with the token on every request', async () => {
    const fetch = vi.fn(async () => jsonResponse({ Items: [{ Id: '1' }], TotalRecordCount: 1, StartIndex: 0 }));
    const client = createJellyfinClient({ serverAddress: 'http://pi:8096/', identity, token: 'secret', fetch });
    const page = await client.getItems({ userId: 'u', includeItemTypes: ['Movie'] });

    expect(page).toEqual({ items: [{ Id: '1' }], totalRecordCount: 1 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://pi:8096/Items?userId=u&includeItemTypes=Movie');
    expect((init.headers as Record<string, string>).Authorization).toContain('Token="secret"');
    expect(init.method).toBe('GET');
  });

  it('posts credentials as Username/Pw without a token', async () => {
    const fetch = vi.fn(async () => jsonResponse({ AccessToken: 't' }));
    const client = createJellyfinClient({ serverAddress: 'http://pi:8096', identity, fetch });
    await client.authenticateByName('admin', 'pw');

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://pi:8096/Users/AuthenticateByName');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ Username: 'admin', Pw: 'pw' });
    expect((init.headers as Record<string, string>).Authorization).not.toContain('Token=');
  });

  it('throws JellyfinHttpError with the status and a path without the query', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 401 }));
    const client = createJellyfinClient({ serverAddress: 'http://pi:8096', identity, token: 'x', fetch });
    const error = await client.getUserViews('u').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JellyfinHttpError);
    expect(error).toMatchObject({ status: 401, method: 'GET', path: '/UserViews' });
  });

  it('only ever issues GET requests for reads', async () => {
    const fetch = vi.fn(async () => jsonResponse({ Items: [], TotalRecordCount: 0 }));
    const client = createJellyfinClient({ serverAddress: 'http://pi:8096', identity, token: 'x', fetch });
    await client.getUserViews('u');
    await client.getItems({});
    await client.getItem('u', 'item');
    for (const call of fetch.mock.calls as unknown as Array<[string, RequestInit]>) {
      expect(call[1].method).toBe('GET');
    }
  });
});
