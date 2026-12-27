import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAlbumTracks } from '@/lib/actions/albums'
import { fetchMultiplePlaylistTracks } from '@/lib/actions/playlists'
import type { EnrichedTrack, SpotifyPlaylist, SpotifyPlaylistTrack } from '@/types/spotify'
import { useTrackStore } from './trackStore'

vi.mock('@/lib/actions/playlists', () => ({ fetchMultiplePlaylistTracks: vi.fn() }))
vi.mock('@/lib/actions/albums', () => ({
  fetchUserSavedAlbums: vi.fn(),
  fetchAlbumTracks: vi.fn(),
}))

function playlistTrack(id: string, artist: string, durationMs: number): SpotifyPlaylistTrack {
  return {
    is_local: false,
    track: {
      id,
      name: `Song ${id}`,
      artists: [{ id: artist, name: artist }],
      album: { id: `album-of-${artist}`, name: `Best of ${artist}` },
      duration_ms: durationMs,
      is_local: false,
    },
  } as SpotifyPlaylistTrack
}

const a = playlistTrack('A', 'Zebra', 300)
const b = playlistTrack('B', 'Mango', 100)
const c = playlistTrack('C', 'Apple', 200)

const store = () => useTrackStore.getState()
const filteredIds = () => store().getFilteredTracks().map((track) => track.id)

beforeEach(async () => {
  useTrackStore.setState(useTrackStore.getInitialState(), true)
  // Track B is in both playlists.
  vi.mocked(fetchMultiplePlaylistTracks).mockResolvedValue(
    new Map([
      ['p1', [a, b]],
      ['p2', [b, c]],
    ])
  )
  store().setPlaylists([
    { id: 'p1', name: 'First' },
    { id: 'p2', name: 'Second' },
  ] as SpotifyPlaylist[])
  store().togglePlaylistSelection('p1')
  store().togglePlaylistSelection('p2')
  await store().loadTracksFromSelectedPlaylists()
})

describe('loading tracks from playlists', () => {
  it('keeps a track that is in several playlists only once and marks it', () => {
    expect(store().enrichedTracks.map((t) => [t.id, t.playlistName, t.isDuplicate ?? false])).toEqual([
      ['A', 'First', false],
      ['B', 'First', true],
      ['C', 'Second', false],
    ])
  })

  it('selects all loaded tracks', () => {
    expect(store().selectedTracks).toEqual(new Set(['A', 'B', 'C']))
  })

  it('stores the error message when loading fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(fetchMultiplePlaylistTracks).mockRejectedValue(new Error('Spotify is down'))

    await store().loadTracksFromSelectedPlaylists()

    expect(store().error).toBe('Spotify is down')
    expect(store().isLoading).toBe(false)
  })
})

describe('adding tracks that are already loaded', () => {
  const d = playlistTrack('D', 'Zebra', 400)
  const selectedIds = () => store().getSelectedTracks().map((track) => track.id)

  it('keeps one copy when an album overlaps a playlist', async () => {
    vi.mocked(fetchAlbumTracks).mockResolvedValue(
      [a, d].map(({ track }) => ({ ...track, playlistId: 'album-1', playlistName: 'Album' })) as EnrichedTrack[]
    )
    store().toggleAlbumSelection('1')
    await store().loadTracksFromSelectedAlbums()

    expect(selectedIds()).toEqual(['A', 'B', 'C', 'D'])
    expect(store().enrichedTracks[0].isDuplicate).toBe(true)
  })

  it('keeps one copy when a song is imported again', () => {
    store().addSearchedTracks([a.track, d.track, d.track])

    expect(selectedIds()).toEqual(['A', 'B', 'C', 'D'])
  })

  it('selects an imported song that was loaded but deselected', () => {
    store().toggleTrackSelection('A')
    store().addSearchedTracks([a.track])

    expect(selectedIds()).toEqual(['A', 'B', 'C'])
  })
})

describe('getFilteredTracks', () => {
  it.each([
    ['name', ['A', 'B', 'C']],
    ['artist', ['C', 'B', 'A']],
    ['album', ['C', 'B', 'A']],
    ['duration', ['B', 'C', 'A']],
  ] as const)('sorts by %s', (sortBy, expected) => {
    store().setSortBy(sortBy)
    expect(filteredIds()).toEqual(expected)

    store().setSortOrder('desc')
    expect(filteredIds()).toEqual([...expected].reverse())
  })

  it.each([
    ['song a', ['A']],
    ['MANGO', ['B']],
    ['best of apple', ['C']],
    ['nothing', []],
  ])('matches "%s" against name, artist and album', (query, expected) => {
    store().setSearchQuery(query)
    expect(filteredIds()).toEqual(expected)
  })

  it('hides tracks marked as duplicates', () => {
    store().setShowDuplicates(false)
    expect(filteredIds()).toEqual(['A', 'C'])
  })
})
