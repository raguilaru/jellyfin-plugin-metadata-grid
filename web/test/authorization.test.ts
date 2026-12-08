import { describe, expect, it } from 'vitest';
import { buildAuthorizationHeader } from '../src/jellyfin/authorization';

const identity = { client: 'Jellyfin Metadata Grid', device: 'Chrome', deviceId: 'abc-123', version: '0.1.0' };

describe('buildAuthorizationHeader', () => {
  it('uses the MediaBrowser scheme with quoted, URL-encoded values', () => {
    expect(buildAuthorizationHeader(identity)).toBe(
      'MediaBrowser Client="Jellyfin%20Metadata%20Grid", Device="Chrome", DeviceId="abc-123", Version="0.1.0"',
    );
  });

  it('appends the token only when there is one', () => {
    expect(buildAuthorizationHeader(identity, 'tok')).toMatch(/, Token="tok"$/);
    expect(buildAuthorizationHeader(identity, '')).not.toContain('Token=');
  });

  it('encodes characters the server would otherwise split on', () => {
    const header = buildAuthorizationHeader({ ...identity, device: 'My, "odd" device' });
    expect(header).toContain('Device="My%2C%20%22odd%22%20device"');
  });
});
