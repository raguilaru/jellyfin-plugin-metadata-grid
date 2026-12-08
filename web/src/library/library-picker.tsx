import { useEffect, useState } from 'preact/hooks';
import type { Session } from '../session/session';
import type { BaseItemDto, BaseItemKind } from '../jellyfin/types';
import { itemTypesFor, loadChildFolders, type BrowseNode } from './item-query';

export type LoadRequest = {
  parent: BrowseNode;
  label: string;
  types: readonly BaseItemKind[];
};

type Props = {
  session: Session;
  busy: boolean;
  onLoad(request: LoadRequest): void;
};

/** Libraries that hold no editable item metadata. */
const HIDDEN_COLLECTIONS = new Set(['livetv', 'playlists']);

function toNode(item: BaseItemDto, asLibrary: boolean): BrowseNode {
  return asLibrary
    ? { id: item.Id ?? '', name: item.Name ?? '', collectionType: item.CollectionType ?? null }
    : { id: item.Id ?? '', name: item.Name ?? '', itemType: item.Type ?? null };
}

/**
 * Pick a library, optionally narrow it to a folder inside it (a Series, a
 * Season, a BoxSet…), and choose which item types to list.
 */
export function LibraryPicker({ session, busy, onLoad }: Props) {
  const [libraries, setLibraries] = useState<BaseItemDto[]>([]);
  const [path, setPath] = useState<BrowseNode[]>([]);
  const [children, setChildren] = useState<BaseItemDto[]>([]);
  const [types, setTypes] = useState<readonly BaseItemKind[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    session.client
      .getUserViews(session.userId)
      .then((views) => setLibraries(views.filter((v) => !HIDDEN_COLLECTIONS.has(v.CollectionType ?? ''))))
      .catch((e: unknown) => setError(`Could not list libraries: ${e instanceof Error ? e.message : String(e)}`));
  }, [session]);

  const current = path[path.length - 1];

  useEffect(() => {
    if (!current) {
      setChildren([]);
      return;
    }
    let stale = false;
    setTypes(itemTypesFor(current).defaults);
    loadChildFolders(session.client, session.userId, current.id)
      .then((items) => {
        if (!stale) setChildren(items);
      })
      .catch(() => {
        if (!stale) setChildren([]);
      });
    return () => {
      stale = true;
    };
  }, [current?.id]);

  const choice = current ? itemTypesFor(current) : null;

  function toggleType(type: BaseItemKind) {
    setTypes((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  }

  return (
    <div class="picker">
      {error && <span class="error">{error}</span>}
      <label>
        Library
        <select
          value={path[0]?.id ?? ''}
          onChange={(e) => {
            const view = libraries.find((v) => v.Id === e.currentTarget.value);
            setPath(view ? [toNode(view, true)] : []);
          }}
        >
          <option value="">Choose…</option>
          {libraries.map((v) => (
            <option key={v.Id} value={v.Id ?? ''}>
              {v.Name}
            </option>
          ))}
        </select>
      </label>

      {path.length > 1 && (
        <nav class="breadcrumb" aria-label="Folder">
          {path.map((node, index) => (
            <span key={node.id}>
              {index > 0 && ' › '}
              {index < path.length - 1 ? (
                <button type="button" class="link" onClick={() => setPath(path.slice(0, index + 1))}>
                  {node.name}
                </button>
              ) : (
                <strong>{node.name}</strong>
              )}
            </span>
          ))}
        </nav>
      )}

      {children.length > 0 && (
        <label>
          Folder
          <select
            value=""
            onChange={(e) => {
              const child = children.find((c) => c.Id === e.currentTarget.value);
              if (child) setPath([...path, toNode(child, false)]);
            }}
          >
            <option value="">All ({children.length})</option>
            {children.map((c) => (
              <option key={c.Id} value={c.Id ?? ''}>
                {c.Name}
                {c.ProductionYear ? ` (${c.ProductionYear})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      {choice && (
        <fieldset class="types">
          <legend>Types</legend>
          {choice.available.map((type) => (
            <label key={type} class="check">
              <input type="checkbox" checked={types.includes(type)} onChange={() => toggleType(type)} />
              {type}
            </label>
          ))}
        </fieldset>
      )}

      <button
        type="button"
        class="primary"
        disabled={busy || !current || types.length === 0}
        onClick={() => current && onLoad({ parent: current, label: path.map((n) => n.name).join(' › '), types })}
      >
        Load items
      </button>
    </div>
  );
}
