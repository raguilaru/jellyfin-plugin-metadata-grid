import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToManifest, changelogSection, compareVersions, fourPartVersion, metaJson } from './manifest.mjs';

const plugin = {
  guid: 'g',
  name: 'Metadata Grid',
  overview: 'o',
  description: 'd',
  owner: 'raguilaru',
  category: 'Metadata',
  targetAbi: '12.0.0.0',
};

test('versions become four-part and compare numerically', () => {
  assert.equal(fourPartVersion('v0.2.0'), '0.2.0.0');
  assert.equal(fourPartVersion('1.10.3.4'), '1.10.3.4');
  assert.throws(() => fourPartVersion('0.2'));
  assert.ok(compareVersions('0.10.0.0', '0.9.0.0') > 0);
});

test('changelog section is found by three-part version', () => {
  const text = '# Changelog\n\n## 0.2.0 - 2026-12-08\n\n- Editing\n- Bulk edit\n\n## 0.1.0\n\n- Grid\n';
  assert.equal(changelogSection(text, '0.2.0.0'), '- Editing\n- Bulk edit');
  assert.equal(changelogSection(text, 'v0.1.0'), '- Grid');
  assert.throws(() => changelogSection(text, '0.3.0'), /no "## 0.3.0"/);
});

test('a new version goes on top, the same version is replaced, other plugins are kept', () => {
  const other = { guid: 'x', name: 'Other', versions: [] };
  let manifest = addToManifest([other], plugin, { version: '0.1.0', checksum: 'a', sourceUrl: 'u1', timestamp: 't1', changelog: 'c1' });
  manifest = addToManifest(manifest, plugin, { version: '0.2.0', checksum: 'b', sourceUrl: 'u2', timestamp: 't2', changelog: 'c2' });
  manifest = addToManifest(manifest, plugin, { version: '0.2.0', checksum: 'c', sourceUrl: 'u3', timestamp: 't3', changelog: 'c3' });
  assert.deepEqual(manifest.find((p) => p.guid === 'x'), other);
  const pkg = manifest.find((p) => p.guid === 'g');
  assert.deepEqual(
    pkg.versions.map((v) => [v.version, v.checksum, v.targetAbi]),
    [
      ['0.2.0.0', 'c', '12.0.0.0'],
      ['0.1.0.0', 'a', '12.0.0.0'],
    ],
  );
  assert.equal(pkg.name, 'Metadata Grid');
});

test('the catalogue image comes from plugin.json and replaces an older one', () => {
  const existing = [{ guid: 'g', name: 'Metadata Grid', versions: [{ version: '0.1.0.0' }] }];
  const manifest = addToManifest(existing, { ...plugin, imageUrl: 'https://example.org/icon.png' }, { version: '0.2.0' });
  assert.equal(manifest[0].imageUrl, 'https://example.org/icon.png');
  assert.equal('imageUrl' in addToManifest([], plugin, { version: '0.2.0' })[0], false);
});

test('meta.json carries what a server needs for a manual install', () => {
  const meta = metaJson(plugin, '0.2.0', 'notes', '2026-12-08T00:00:00Z');
  assert.equal(meta.version, '0.2.0.0');
  assert.equal(meta.targetAbi, '12.0.0.0');
  assert.equal(meta.guid, 'g');
});
