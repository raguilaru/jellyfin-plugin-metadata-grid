import { beforeAll, describe, expect, it } from 'vitest';
import { connectToTestServer, type TestServer } from './server';

let server: TestServer;
beforeAll(async () => {
  server = await connectToTestServer();
});

describe('the plugin on a real Jellyfin 12.4', () => {
  it('serves its app anonymously at /MetadataGrid/app/', async () => {
    const response = await fetch(`${server.url}/MetadataGrid/app/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('./assets/');
  });

  it('redirects /MetadataGrid/app to the trailing-slash root', async () => {
    const response = await fetch(`${server.url}/MetadataGrid/app`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('app/');
  });
});
