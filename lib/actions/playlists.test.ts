import { expect, it, vi } from 'vitest'
import { setSpotifyPlaylistTracks } from './playlists'

vi.mock('@/lib/spotify/auth-headers', () => ({ getAuthHeaders: async () => ({}) }))

it('replaces the playlist with the first 100 tracks and appends the rest', async () => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response())
  vi.stubGlobal('fetch', fetchMock)

  await setSpotifyPlaylistTracks('p1', Array.from({ length: 150 }, (_, i) => `uri:${i}`))

  const requests = fetchMock.mock.calls.map(([, init]) => [init?.method, JSON.parse(String(init?.body)).uris.length])
  expect(requests).toEqual([['PUT', 100], ['POST', 50]])
})
