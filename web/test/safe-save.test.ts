import { describe, expect, it } from 'vitest';
import type { BaseItemDto } from '../src/jellyfin/types';
import { buildUpdateBody, cascadeWarnings, lockCascades, NEVER_SENT, planSave, SET_ONLY_WHEN_SENT } from '../src/save/safe-save';

const fresh: BaseItemDto = {
  Id: 'm1',
  Type: 'Movie',
  Name: 'Test Movie',
  OriginalTitle: 'Testfilmen',
  ForcedSortName: 'Movie, Test',
  PremiereDate: '2001-05-04T00:00:00.0000000Z',
  ProductionYear: 2001,
  OfficialRating: 'PG-13',
  CommunityRating: 7.8,
  Overview: 'Plot.',
  Genres: ['Drama', 'Comedy'],
  Tags: ['favourite'],
  Studios: [{ Name: 'Nordisk Film', Id: 's1' }],
  ProviderIds: { Imdb: 'tt0000001', Tmdb: '101' },
  People: [{ Name: 'Jane Doe', Role: 'Hero', Type: 'Actor', Id: 'p1' }],
  LockedFields: ['Name'],
  LockData: true,
  Taglines: ['Nothing changes.'],
  DateCreated: '2026-12-08T16:00:00.0000000Z',
  Video3DFormat: undefined,
  AspectRatio: '16:9',
  OriginalLanguage: 'da',
};

const noLocks = { lockEditedFields: false };

describe('buildUpdateBody', () => {
  it('for no changes, is the fresh item without the set-only-when-sent fields', () => {
    const body = buildUpdateBody(fresh, {});
    for (const field of SET_ONLY_WHEN_SENT) expect(body).not.toHaveProperty(field);
    // Fields the server always overwrites are sent back exactly as read.
    expect(body).toMatchObject({
      Name: 'Test Movie',
      OriginalTitle: 'Testfilmen',
      PremiereDate: '2001-05-04T00:00:00.0000000Z',
      LockData: true,
      AspectRatio: '16:9',
      OriginalLanguage: 'da',
    });
  });

  it('leaves out the display-only fields the server never reads on a save', () => {
    const withMedia: BaseItemDto = {
      ...fresh,
      Trickplay: { m1: { '320': { Width: 320, Height: 132, TileWidth: 10, TileHeight: 10, ThumbnailCount: 441, Interval: 10000, Bandwidth: 6704 } } },
      MediaSources: [{ Id: 'm1', Path: '/data/movie.mkv' }],
      MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'hevc' }],
      Chapters: [{ StartPositionTicks: 0, Name: 'Opening' }],
      ImageBlurHashes: { Primary: { abc: 'LKO2?U%2Tw=w' } },
      UserData: { Played: true, Key: 'k', ItemId: 'm1' },
    };
    const body = buildUpdateBody(withMedia, { Name: 'Renamed' });
    for (const field of NEVER_SENT) expect(body).not.toHaveProperty(field);
    expect(body.Name).toBe('Renamed');
  });

  it('never changes the item it was given', () => {
    const copy = structuredClone(fresh);
    buildUpdateBody(copy, { Genres: ['Horror'] }, ['Genres']);
    expect(copy).toEqual(fresh);
  });

  it('sends an edited list field, and studios as names only', () => {
    const body = buildUpdateBody(fresh, { Studios: ['Zentropa'], Genres: ['Drama'] });
    expect(body.Studios).toEqual([{ Name: 'Zentropa' }]);
    expect(body.Genres).toEqual(['Drama']);
    expect(body).not.toHaveProperty('Tags');
    expect(body).not.toHaveProperty('People');
    expect(body).not.toHaveProperty('ProviderIds');
  });

  it('adds locks to the existing locked fields', () => {
    expect(buildUpdateBody(fresh, { Overview: 'New' }, ['Overview']).LockedFields).toEqual(['Name', 'Overview']);
  });
});

describe('planSave', () => {
  it('updates only the edited field', () => {
    const plan = planSave(fresh, { id: 'm1', original: { Overview: 'Plot.' }, values: { Overview: 'New plot.' } }, noLocks);
    expect(plan.kind).toBe('update');
    if (plan.kind !== 'update') return;
    expect(plan.changed).toEqual(['Overview']);
    expect(plan.body.Overview).toBe('New plot.');
    expect(plan.body.Name).toBe('Test Movie');
    expect(plan.locked).toEqual([]);
  });

  it('reports a conflict, and sends nothing, when the server value changed since loading', () => {
    const plan = planSave(fresh, { id: 'm1', original: { Overview: 'Old plot.' }, values: { Overview: 'Mine.' } }, noLocks);
    expect(plan).toEqual({
      kind: 'conflict',
      conflicts: [{ key: 'Overview', loaded: 'Old plot.', now: 'Plot.', wanted: 'Mine.' }],
    });
  });

  it('is unchanged when the server already has the wanted values', () => {
    const plan = planSave(fresh, { id: 'm1', original: { ProductionYear: 2000 }, values: { ProductionYear: 2001 } }, noLocks);
    expect(plan).toEqual({ kind: 'unchanged' });
  });

  it('writes dates as midnight UTC and compares list fields in order', () => {
    const plan = planSave(
      fresh,
      { id: 'm1', original: { PremiereDate: '2001-05-04', Genres: ['Drama', 'Comedy'] }, values: { PremiereDate: '2001-06-01', Genres: ['Comedy', 'Drama'] } },
      noLocks,
    );
    expect(plan.kind === 'update' && plan.body).toMatchObject({
      PremiereDate: '2001-06-01T00:00:00.0000000Z',
      Genres: ['Comedy', 'Drama'],
    });
  });

  it('locks only changed fields that can be locked and are not locked yet', () => {
    const plan = planSave(
      fresh,
      {
        id: 'm1',
        original: { Name: 'Test Movie', Overview: 'Plot.', ProductionYear: 2001 },
        values: { Name: 'Renamed', Overview: 'New.', ProductionYear: 2002 },
      },
      { lockEditedFields: true },
    );
    expect(plan.kind === 'update' && plan.locked).toEqual(['Overview']);
    expect(plan.kind === 'update' && plan.body.LockedFields).toEqual(['Name', 'Overview']);
  });

  it('locks and unlocks the whole item, without touching its locked fields', () => {
    const unlock = planSave(fresh, { id: 'm1', original: { LockData: true }, values: { LockData: false } }, { lockEditedFields: true });
    expect(unlock.kind === 'update' && unlock.body).toMatchObject({ LockData: false, Name: 'Test Movie' });
    expect(unlock.kind === 'update' && unlock.locked).toEqual([]);
    expect(unlock.kind === 'update' && 'LockedFields' in unlock.body).toBe(false);
    const unlocked = { ...fresh, LockData: undefined };
    const lock = planSave(unlocked, { id: 'm1', original: { LockData: false }, values: { LockData: true } }, noLocks);
    expect(lock.kind === 'update' && lock.body.LockData).toBe(true);
  });

  it('refuses fields that are not editable', () => {
    expect(() => planSave(fresh, { id: 'm1', original: { Path: '/a' }, values: { Path: '/b' } }, noLocks)).toThrow(/cannot be saved/);
  });
});

describe('cascadeWarnings', () => {
  it('flags rating and tag edits on series, seasons and albums, and series renames', () => {
    expect(
      cascadeWarnings([
        { id: 's', type: 'Series', keys: ['Name', 'Tags', 'Overview'] },
        { id: 'se', type: 'Season', keys: ['OfficialRating'] },
        { id: 'm', type: 'Movie', keys: ['Tags'] },
        { id: 'e', type: 'Episode', keys: ['OfficialRating'] },
      ]),
    ).toEqual([
      { id: 's', type: 'Series', fields: ['Name', 'Tags'] },
      { id: 'se', type: 'Season', fields: ['OfficialRating'] },
    ]);
  });
});

describe('lockCascades', () => {
  it('lists every folder whose Locked changes, together, and ignores other edits and leaf items', () => {
    expect(
      lockCascades([
        { id: 's', type: 'Series', values: { LockData: true } },
        { id: 'se', type: 'Season', values: { LockData: false, Tags: [] } },
        { id: 'b', type: 'BoxSet', values: { LockData: true } },
        { id: 'a', type: 'MusicAlbum', values: { Tags: [] } },
        { id: 'm', type: 'Movie', values: { LockData: true } },
        { id: 'x', type: null, values: { LockData: true } },
      ]),
    ).toEqual([
      { id: 's', type: 'Series', locked: true },
      { id: 'se', type: 'Season', locked: false },
      { id: 'b', type: 'BoxSet', locked: true },
    ]);
  });
});
