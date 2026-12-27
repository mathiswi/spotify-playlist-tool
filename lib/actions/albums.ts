'use server'

import { getAuthHeaders } from '@/lib/spotify/auth-headers'
import { EnrichedTrack } from '@/types/spotify'

interface SpotifyAlbum {
  id: string
  name: string
  artists: { id: string; name: string }[]
  images: { url: string; height: number | null; width: number | null }[]
  total_tracks: number
  tracks?: {
    items: SpotifyTrackSimplified[]
  }
}

interface SpotifyTrackSimplified {
  id: string
  name: string
  artists: { id: string; name: string }[]
  duration_ms: number
  explicit: boolean
  external_urls: { spotify: string }
  href: string
  preview_url: string | null
  track_number: number
  type: 'track'
  uri: string
  is_local: boolean
}

interface SavedAlbumsResponse {
  href: string
  limit: number
  next: string | null
  offset: number
  previous: string | null
  total: number
  items: {
    added_at: string
    album: SpotifyAlbum
  }[]
}

export async function fetchUserSavedAlbums(): Promise<(SpotifyAlbum & { added_at: string })[]> {
  const headers = await getAuthHeaders()
  const limit = 50

  // First request to get total count
  const firstResponse = await fetch(
    `https://api.spotify.com/v1/me/albums?limit=1`,
    { headers }
  )

  if (!firstResponse.ok) {
    throw new Error(`Failed to fetch saved albums: ${firstResponse.statusText}`)
  }

  const firstData: SavedAlbumsResponse = await firstResponse.json()
  const total = firstData.total

  // Calculate how many requests we need
  const numRequests = Math.ceil(total / limit)

  // Fetch all pages in parallel
  const promises = []
  for (let i = 0; i < numRequests; i++) {
    const offset = i * limit
    promises.push(
      fetch(`https://api.spotify.com/v1/me/albums?limit=${limit}&offset=${offset}`, { headers })
        .then(res => {
          if (!res.ok) throw new Error(`Failed to fetch albums: ${res.statusText}`)
          return res.json() as Promise<SavedAlbumsResponse>
        })
    )
  }

  const results = await Promise.all(promises)
  const albums: (SpotifyAlbum & { added_at: string })[] = []

  results.forEach(data => {
    albums.push(...data.items.map(item => ({ ...item.album, added_at: item.added_at })))
  })

  return albums
}

export async function fetchAlbumTracks(albumIds: string[]): Promise<EnrichedTrack[]> {
  const headers = await getAuthHeaders()
  const tracks: EnrichedTrack[] = []
  
  // Batch album requests (20 at a time max)
  const batchSize = 20
  const batches = []
  
  for (let i = 0; i < albumIds.length; i += batchSize) {
    const batch = albumIds.slice(i, i + batchSize)
    batches.push(batch)
  }
  
  const promises = batches.map(async (batch) => {
    const response = await fetch(
      `https://api.spotify.com/v1/albums?ids=${batch.join(',')}`,
      { headers }
    )
    
    if (!response.ok) {
      throw new Error(`Failed to fetch album tracks: ${response.statusText}`)
    }
    
    const data = await response.json()
    return data.albums || []
  })
  
  const results = await Promise.all(promises)
  
  // Extract tracks from all albums
  results.flat().forEach((album: SpotifyAlbum | null) => {
    if (album?.tracks?.items) {
      album.tracks.items.forEach((track: SpotifyTrackSimplified) => {
        tracks.push({
          ...track,
          artists: track.artists.map(artist => ({
            ...artist,
            external_urls: { spotify: '' },
            href: '',
            type: 'artist' as const,
            uri: ''
          })),
          album: {
            id: album.id,
            name: album.name,
            artists: album.artists.map(artist => ({
              ...artist,
              external_urls: { spotify: '' },
              href: '',
              type: 'artist' as const,
              uri: ''
            })),
            images: album.images,
            total_tracks: album.total_tracks,
            album_type: 'album',
            available_markets: [],
            external_urls: { spotify: '' },
            href: '',
            release_date: '',
            release_date_precision: '',
            type: 'album',
            uri: ''
          },
          available_markets: [],
          disc_number: 1,
          external_ids: {},
          is_playable: true,
          linked_from: undefined,
          restrictions: undefined,
          popularity: 0,
          playlistId: `album-${album.id}`,
          playlistName: `Album: ${album.name}`
        } as EnrichedTrack)
      })
    }
  })
  
  return tracks
}

export async function removeAlbumsFromLibrary(albumIds: string[]) {
  const headers = await getAuthHeaders()
  const batchSize = 50
  
  for (let i = 0; i < albumIds.length; i += batchSize) {
    const batch = albumIds.slice(i, i + batchSize)
    const response = await fetch(
      `https://api.spotify.com/v1/me/albums?ids=${batch.join(',')}`,
      {
        method: 'DELETE',
        headers,
      }
    )
    
    if (!response.ok) {
      throw new Error(`Failed to remove albums from library: ${response.statusText}`)
    }
  }
  
  return albumIds.length
}
