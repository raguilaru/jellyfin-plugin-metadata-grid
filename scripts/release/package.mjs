#!/usr/bin/env node
// Builds a release of the plugin (ADR 0009):
//   artifacts: <slug>_<version>.zip (the DLL plus meta.json), its MD5,
//   release-notes.md, and manifest.json with this version added.
//
//   node scripts/release/package.mjs --version 0.2.0 --dll path/to/Jellyfin.Plugin.MetadataGrid.dll \
//     --out artifacts/release --source-url https://…/metadata-grid_0.2.0.0.zip [--manifest current-manifest.json]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { addToManifest, changelogSection, fourPartVersion, metaJson } from './manifest.mjs';

const here = dirname(new URL(import.meta.url).pathname);
const root = resolve(here, '../..');

const { values: args } = parseArgs({
  options: {
    version: { type: 'string' },
    dll: { type: 'string' },
    out: { type: 'string' },
    'source-url': { type: 'string' },
    manifest: { type: 'string' },
    timestamp: { type: 'string' },
  },
});
for (const required of ['version', 'dll', 'out', 'source-url']) {
  if (!args[required]) throw new Error(`--${required} is required`);
}

const plugin = JSON.parse(readFileSync(join(here, 'plugin.json'), 'utf8'));
const version = fourPartVersion(args.version);
const changelog = changelogSection(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version);
const timestamp = args.timestamp ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const out = resolve(args.out);
mkdirSync(out, { recursive: true });

// Stage the zip's contents: the artifacts listed in plugin.json, from the DLL's folder, plus meta.json.
const stage = mkdtempSync(join(tmpdir(), 'metadata-grid-'));
try {
  const from = dirname(resolve(args.dll));
  for (const artifact of plugin.artifacts) {
    const file = join(from, artifact);
    if (!existsSync(file)) throw new Error(`Missing artifact ${file}`);
    copyFileSync(file, join(stage, artifact));
  }
  writeFileSync(join(stage, 'meta.json'), `${JSON.stringify(metaJson(plugin, version, changelog, timestamp), null, 2)}\n`);

  const zipName = `${plugin.slug}_${version}.zip`;
  const zipPath = join(out, zipName);
  rmSync(zipPath, { force: true });
  execFileSync('zip', ['-q', '-X', '-j', zipPath, ...[...plugin.artifacts, 'meta.json'].map((f) => join(stage, f))]);
  if (basename(new URL(args['source-url']).pathname) !== zipName) {
    throw new Error(`--source-url must end in ${zipName}`);
  }

  const checksum = createHash('md5').update(readFileSync(zipPath)).digest('hex');
  const current = args.manifest && existsSync(args.manifest) ? JSON.parse(readFileSync(args.manifest, 'utf8')) : [];
  const manifest = addToManifest(current, plugin, {
    version,
    changelog,
    targetAbi: plugin.targetAbi,
    sourceUrl: args['source-url'],
    checksum,
    timestamp,
  });
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(out, 'release-notes.md'), `${changelog}\n\nRequires Jellyfin ${plugin.targetAbi.split('.')[0]}.x. Install instructions: https://github.com/raguilaru/jellyfin-plugin-metadata-grid/blob/main/docs/install.md\n`);
  console.log(`${zipName} md5 ${checksum}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
