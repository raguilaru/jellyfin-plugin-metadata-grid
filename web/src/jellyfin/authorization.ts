/**
 * Who this app says it is to the Server, sent on every request as
 * `Authorization: MediaBrowser Client="…", Device="…", DeviceId="…", Version="…", Token="…"`.
 *
 * The Server splits the header at the first space, then walks key/value pairs
 * with a quote-aware parser that trims keys, strips quotes and URL-decodes
 * values. So the five key names are case-sensitive, values are always quoted
 * (an unquoted comma would end the pair early) and URL-encoded (the Server
 * decodes them). The legacy `X-Emby-*` headers and `api_key` query parameter
 * are off by default in 12.x.
 */
export type ClientIdentity = {
  /** Application name the Server records against the token. */
  readonly client: string;
  /** Human-readable device name. */
  readonly device: string;
  /** The Server keeps one token per DeviceId. */
  readonly deviceId: string;
  readonly version: string;
};

export function buildAuthorizationHeader(identity: ClientIdentity, token?: string): string {
  const pairs: Array<[string, string]> = [
    ['Client', identity.client],
    ['Device', identity.device],
    ['DeviceId', identity.deviceId],
    ['Version', identity.version],
  ];
  if (token !== undefined && token !== '') {
    pairs.push(['Token', token]);
  }
  return `MediaBrowser ${pairs.map(([key, value]) => `${key}="${encodeURIComponent(value)}"`).join(', ')}`;
}
