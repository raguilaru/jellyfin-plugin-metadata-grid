// Pure helpers for packaging a release (ADR 0009): versions, changelog
// sections, meta.json and the plugin repository manifest.

/** "0.2.0" or "v0.2.0" or "0.2.0.0" → "0.2.0.0", the four-part form Jellyfin uses. */
export function fourPartVersion(input) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(input).trim());
  if (!match) throw new Error(`Not a version: ${input}`);
  return [match[1], match[2], match[3], match[4] ?? '0'].map(Number).join('.');
}

export function compareVersions(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 4; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** The text under "## <version>" in CHANGELOG.md (three-part version), without the heading. */
export function changelogSection(changelog, version) {
  const short = fourPartVersion(version).split('.').slice(0, 3).join('.');
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^##\\s+\\[?${short.replaceAll('.', '\\.')}\\]?(\\s|$)`).test(line));
  if (start < 0) throw new Error(`CHANGELOG.md has no "## ${short}" section`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  const body = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  if (body === '') throw new Error(`CHANGELOG.md section ${short} is empty`);
  return body;
}

/** meta.json inside the zip: what a server reads when the zip is installed by hand. */
export function metaJson(plugin, version, changelog, timestamp) {
  return {
    category: plugin.category,
    changelog,
    description: plugin.description,
    guid: plugin.guid,
    name: plugin.name,
    overview: plugin.overview,
    owner: plugin.owner,
    targetAbi: plugin.targetAbi,
    timestamp,
    version: fourPartVersion(version),
    status: 'Active',
    autoUpdate: true,
    assemblies: [],
  };
}

/**
 * Adds a version to a plugin repository manifest (the JSON a server reads
 * from a repository URL). Replaces an entry with the same version, keeps
 * the others, newest first. Returns a new array.
 */
export function addToManifest(manifest, plugin, entry) {
  const packages = Array.isArray(manifest) ? structuredClone(manifest) : [];
  const index = packages.findIndex((p) => p.guid === plugin.guid);
  const previous = index >= 0 ? packages[index] : null;
  const version = fourPartVersion(entry.version);
  const pkg = {
    guid: plugin.guid,
    name: plugin.name,
    overview: plugin.overview,
    description: plugin.description,
    owner: plugin.owner,
    category: plugin.category,
    ...(plugin.imageUrl ? { imageUrl: plugin.imageUrl } : {}),
    versions: [
      { ...entry, version, targetAbi: entry.targetAbi ?? plugin.targetAbi },
      ...(previous?.versions ?? []).filter((v) => v.version !== version),
    ].sort((a, b) => compareVersions(b.version, a.version)),
  };
  if (index >= 0) packages[index] = pkg;
  else packages.push(pkg);
  return packages;
}
