// Completes the startup wizard of the throwaway server, creates its libraries
// and waits for the fixture items. Idempotent: a server that is already set up
// is only checked. Writes the generated admin credentials to
// <dataDir>/credentials.json (git-ignored), which the integration tests read.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const TEST_SERVER_NAME = 'metadata-grid-test';
const [baseUrl, dataDir] = process.argv.slice(2);
if (!baseUrl || !dataDir) throw new Error('usage: node setup.mjs <baseUrl> <dataDir>');
const host = new URL(baseUrl).hostname;
if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) throw new Error(`Refusing to set up a non-local server: ${baseUrl}`);

const identity = 'MediaBrowser Client="Metadata Grid test setup", Device="script", DeviceId="metadata-grid-setup", Version="0.1.0"';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A fresh server answers /System/Info/Public while its first-start migrations
// still run, and 503 to everything else until they finish.
const STARTING_TIMEOUT_MS = 300_000;
async function call(method, path, { token, body } = {}) {
  const auth = token ? `${identity}, Token="${token}"` : identity;
  const deadline = Date.now() + STARTING_TIMEOUT_MS;
  for (;;) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 503 && Date.now() < deadline) {
      await response.body?.cancel();
      await sleep(2000);
      continue;
    }
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }
}

const credentialsFile = join(dataDir, 'credentials.json');
const info = await call('GET', '/System/Info/Public');

let credentials;
if (!info.StartupWizardCompleted) {
  credentials = { url: baseUrl, username: 'metadata-grid-admin', password: randomBytes(12).toString('base64url') };
  await call('POST', '/Startup/Configuration', {
    body: { ServerName: TEST_SERVER_NAME, UICulture: 'en-US', MetadataCountryCode: 'DK', PreferredMetadataLanguage: 'en' },
  });
  await call('GET', '/Startup/User');
  await call('POST', '/Startup/User', { body: { Name: credentials.username, Password: credentials.password } });
  await call('POST', '/Startup/Complete');
  writeFileSync(credentialsFile, JSON.stringify(credentials, null, 2));
  console.log('Startup wizard completed.');
} else {
  if (!existsSync(credentialsFile)) throw new Error(`Server is set up but ${credentialsFile} is missing; run "reset".`);
  credentials = JSON.parse(readFileSync(credentialsFile, 'utf8'));
}

const auth = await call('POST', '/Users/AuthenticateByName', { body: { Username: credentials.username, Pw: credentials.password } });
const token = auth.AccessToken;
const userId = auth.User.Id;
const system = await call('GET', '/System/Info', { token });
if (system.ServerName !== TEST_SERVER_NAME) throw new Error(`Unexpected server name ${system.ServerName}`);

// Local NFO metadata only: no internet fetchers, no savers, no image extraction.
const quiet = (types) => ({
  EnableRealtimeMonitor: false,
  EnableChapterImageExtraction: false,
  ExtractChapterImagesDuringLibraryScan: false,
  EnableTrickplayImageExtraction: false,
  ExtractTrickplayImagesDuringLibraryScan: false,
  EnableEmbeddedTitles: false,
  SaveLocalMetadata: false,
  MetadataSavers: [],
  TypeOptions: types.map((Type) => ({ Type, MetadataFetchers: [], MetadataFetcherOrder: [], ImageFetchers: [], ImageFetcherOrder: [] })),
});
const libraries = await call('GET', '/Library/VirtualFolders', { token });
const wanted = [
  { name: 'Movies', collectionType: 'movies', path: '/media/movies', types: ['Movie'] },
  { name: 'Shows', collectionType: 'tvshows', path: '/media/shows', types: ['Series', 'Season', 'Episode'] },
];
for (const lib of wanted) {
  if (libraries.some((l) => l.Name === lib.name)) continue;
  const query = new URLSearchParams({ name: lib.name, collectionType: lib.collectionType, refreshLibrary: 'false' });
  await call('POST', `/Library/VirtualFolders?${query}`, {
    token,
    body: { LibraryOptions: { ...quiet(lib.types), PathInfos: [{ Path: lib.path }] } },
  });
  console.log(`Created library ${lib.name}.`);
}

const expected = { Movie: 3, Series: 1, Season: 2, Episode: 3 };
async function counts() {
  const result = {};
  for (const type of Object.keys(expected)) {
    const page = await call('GET', `/Items?userId=${userId}&recursive=true&includeItemTypes=${type}&limit=0`, { token });
    result[type] = page.TotalRecordCount;
  }
  return result;
}
let current = await counts();
if (Object.entries(expected).some(([t, n]) => current[t] < n)) {
  await call('POST', '/Library/Refresh', { token });
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    current = await counts();
    if (Object.entries(expected).every(([t, n]) => current[t] >= n)) break;
  }
}
if (Object.entries(expected).some(([t, n]) => current[t] < n)) throw new Error(`Fixture items missing: ${JSON.stringify(current)}`);

// One collection, made through the API (collections have no folder of their own).
const boxsets = await call('GET', `/Items?userId=${userId}&recursive=true&includeItemTypes=BoxSet`, { token });
if (boxsets.TotalRecordCount === 0) {
  const movies = await call('GET', `/Items?userId=${userId}&recursive=true&includeItemTypes=Movie&sortBy=SortName`, { token });
  const ids = movies.Items.slice(0, 2).map((m) => m.Id).join(',');
  await call('POST', `/Collections?name=${encodeURIComponent('Test Collection')}&ids=${ids}`, { token });
  console.log('Created collection.');
}

console.log(`Test server ready at ${baseUrl}: ${JSON.stringify(current)}. Credentials in ${credentialsFile}.`);
