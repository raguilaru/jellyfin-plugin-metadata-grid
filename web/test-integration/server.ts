import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createJellyfinClient, type JellyfinClient } from '../src/jellyfin/client';
import type { BaseItemDto } from '../src/jellyfin/types';

/** Must match TEST_SERVER_NAME in scripts/test-server/setup.mjs. */
const TEST_SERVER_NAME = 'metadata-grid-test';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export type TestServer = { client: JellyfinClient; userId: string; url: string };

/**
 * Signs in to the throwaway server, refusing anything that is not it: the
 * address must be local and the server must carry the test server's name.
 * This is what stands between a mistyped URL and a real library.
 */
export async function connectToTestServer(): Promise<TestServer> {
  const file = process.env.TEST_SERVER_CREDENTIALS ?? resolve(__dirname, '../../.test-server/credentials.json');
  const credentials = JSON.parse(readFileSync(file, 'utf8')) as { url: string; username: string; password: string };
  const url = new URL(credentials.url);
  if (!LOCAL_HOSTS.has(url.hostname)) throw new Error(`Refusing to run write tests against ${credentials.url}`);

  const identity = { client: 'Metadata Grid integration tests', device: 'vitest', deviceId: 'metadata-grid-int-tests', version: '0.0.0' };
  const anonymous = createJellyfinClient({ serverAddress: credentials.url, identity });
  const auth = await anonymous.authenticateByName(credentials.username, credentials.password);
  const client = createJellyfinClient({ serverAddress: credentials.url, identity, token: auth.AccessToken ?? '' });
  const info = await anonymous.getPublicSystemInfo();
  if (info.ServerName !== TEST_SERVER_NAME) {
    throw new Error(`Refusing to run write tests: server is "${info.ServerName}", not "${TEST_SERVER_NAME}"`);
  }
  return { client, userId: auth.User?.Id ?? '', url: credentials.url };
}

export async function itemsOfType(server: TestServer, type: string): Promise<BaseItemDto[]> {
  const page = await server.client.getItems({ userId: server.userId, recursive: true, includeItemTypes: [type], sortBy: ['SortName'] });
  return page.items;
}

export async function itemNamed(server: TestServer, type: string, name: string): Promise<BaseItemDto> {
  const item = (await itemsOfType(server, type)).find((i) => i.Name === name);
  if (!item?.Id) throw new Error(`No ${type} named ${name} on the test server`);
  return server.client.getItem(server.userId, item.Id);
}

/** Properties that change on every save or read, whatever was saved. */
const VOLATILE = new Set(['DateLastSaved', 'Etag', 'UserData']);

export function comparable(item: BaseItemDto): Record<string, unknown> {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !VOLATILE.has(key)));
}
