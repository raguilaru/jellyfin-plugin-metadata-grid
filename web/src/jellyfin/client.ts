import { buildAuthorizationHeader, type ClientIdentity } from './authorization';
import type {
  AuthenticationResult,
  BaseItemDto,
  BaseItemDtoQueryResult,
  MetadataEditorInfo,
  PublicSystemInfo,
  QueryFiltersLegacy,
  QuickConnectResult,
  UserDto,
} from './types';

/** A non-2xx answer from the Server. */
export class JellyfinHttpError extends Error {
  constructor(
    readonly status: number,
    readonly method: string,
    readonly path: string,
  ) {
    super(`${method} ${path} failed with HTTP ${status}`);
    this.name = 'JellyfinHttpError';
  }
}

export type QueryValue = string | number | boolean | readonly string[] | undefined;
export type Query = Readonly<Record<string, QueryValue>>;

/** Query-string encoding the Server expects: arrays are comma-separated, unset values left out. */
export function encodeQuery(query: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** `http://host:8096/` → `http://host:8096`; adds `http://` when no scheme is given. */
export function normalizeServerAddress(input: string): string {
  let address = input.trim();
  if (address === '') return '';
  if (!/^https?:\/\//i.test(address)) address = `http://${address}`;
  return address.replace(/\/+$/, '');
}

export type ItemsPage = { items: BaseItemDto[]; totalRecordCount: number };

/**
 * The only module that talks HTTP to the Server: a thin layer over `fetch`.
 * Every endpoint the app uses is one method here. Milestone 1 is read-only
 * apart from sign-in and sign-out; writes go through the safe-save path
 * (ADR 0005) when they arrive.
 */
export type JellyfinClient = {
  readonly serverAddress: string;
  getPublicSystemInfo(): Promise<PublicSystemInfo>;
  authenticateByName(username: string, password: string): Promise<AuthenticationResult>;
  isQuickConnectEnabled(): Promise<boolean>;
  initiateQuickConnect(): Promise<QuickConnectResult>;
  getQuickConnectState(secret: string): Promise<QuickConnectResult>;
  authenticateWithQuickConnect(secret: string): Promise<AuthenticationResult>;
  getCurrentUser(): Promise<UserDto>;
  signOut(): Promise<void>;
  /** `GET /UserViews`: the libraries the signed-in user can see. */
  getUserViews(userId: string): Promise<BaseItemDto[]>;
  /** `GET /Items`: one page of a query. */
  getItems(query: Query): Promise<ItemsPage>;
  /** `GET /Items/{id}`: one item as the given user sees it, with every field. */
  getItem(userId: string, itemId: string): Promise<BaseItemDto>;
  /**
   * `POST /Items/{id}` (administrators only): replaces the item. Only ever
   * called with a body from `save/safe-save.ts` (ADR 0005).
   */
  updateItem(itemId: string, body: BaseItemDto): Promise<void>;
  /** `GET /Items/{id}/MetadataEditor`: ratings, cultures and countries the server offers. */
  getMetadataEditorInfo(itemId: string): Promise<MetadataEditorInfo>;
  /** `GET /Items/Filters`: genres, tags and ratings in use below a folder. */
  getQueryFilters(query: Query): Promise<QueryFiltersLegacy>;
  /** `GET /Studios`: studios in use below a folder. */
  getStudios(query: Query): Promise<BaseItemDto[]>;
};

export type JellyfinClientOptions = {
  serverAddress: string;
  identity: ClientIdentity;
  token?: string;
  fetch?: typeof fetch;
};

export function createJellyfinClient(options: JellyfinClientOptions): JellyfinClient {
  const serverAddress = normalizeServerAddress(options.serverAddress);
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const authorization = buildAuthorizationHeader(options.identity, options.token);

  async function request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {
      Authorization: authorization,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await doFetch(`${serverAddress}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new JellyfinHttpError(response.status, method, path.split('?')[0] ?? path);
    return response;
  }

  async function getJson<T>(path: string): Promise<T> {
    return (await (await request('GET', path)).json()) as T;
  }

  async function postJson<T>(path: string, body?: unknown): Promise<T> {
    return (await (await request('POST', path, body)).json()) as T;
  }

  return {
    serverAddress,
    getPublicSystemInfo: () => getJson('/System/Info/Public'),
    authenticateByName: (username, password) =>
      postJson('/Users/AuthenticateByName', { Username: username, Pw: password }),
    isQuickConnectEnabled: () => getJson('/QuickConnect/Enabled'),
    initiateQuickConnect: () => postJson('/QuickConnect/Initiate'),
    getQuickConnectState: (secret) => getJson(`/QuickConnect/Connect${encodeQuery({ secret })}`),
    authenticateWithQuickConnect: (secret) =>
      postJson('/Users/AuthenticateWithQuickConnect', { Secret: secret }),
    getCurrentUser: () => getJson('/Users/Me'),
    async signOut() {
      await request('POST', '/Sessions/Logout');
    },
    async getUserViews(userId) {
      const result = await getJson<BaseItemDtoQueryResult>(`/UserViews${encodeQuery({ userId })}`);
      return result.Items ?? [];
    },
    async getItems(query) {
      const result = await getJson<BaseItemDtoQueryResult>(`/Items${encodeQuery(query)}`);
      return { items: result.Items ?? [], totalRecordCount: result.TotalRecordCount ?? 0 };
    },
    getItem: (userId, itemId) =>
      getJson(`/Items/${encodeURIComponent(itemId)}${encodeQuery({ userId })}`),
    async updateItem(itemId, body) {
      await request('POST', `/Items/${encodeURIComponent(itemId)}`, body);
    },
    getMetadataEditorInfo: (itemId) => getJson(`/Items/${encodeURIComponent(itemId)}/MetadataEditor`),
    getQueryFilters: (query) => getJson(`/Items/Filters${encodeQuery(query)}`),
    async getStudios(query) {
      const result = await getJson<BaseItemDtoQueryResult>(`/Studios${encodeQuery(query)}`);
      return result.Items ?? [];
    },
  };
}

/** Major version of a `PublicSystemInfo.Version` such as `12.4.0`; NaN if unparseable. */
export function serverMajorVersion(version: string | null | undefined): number {
  const match = /^(\d+)\./.exec(version ?? '');
  return match ? Number(match[1]) : Number.NaN;
}
