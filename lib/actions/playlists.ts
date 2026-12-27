'use server'

import { runWithConcurrency } from '@/lib/concurrency'
import { getAuthHeaders } from '@/lib/spotify/auth-headers'
import { SpotifyPlaylist, PlaylistsResponse, SpotifyPlaylistTrack } from '@/types/spotify'

export async function fetchUserPlaylists(): Promise<SpotifyPlaylist[]> {
  const headers = await getAuthHeaders()
  const limit = 50
  
  // First request to get total count
  const firstResponse = await fetch(
    `https://api.spotify.com/v1/me/playlists?limit=1`,
    { headers }
  )
  
  if (!firstResponse.ok) {
    throw new Error(`Failed to fetch playlists: ${firstResponse.statusText}`)
  }
  
  const firstData: PlaylistsResponse = await firstResponse.json()
  const total = firstData.total
  
  // Calculate how many requests we need
  const numRequests = Math.ceil(total / limit)
  
  // Fetch all pages in parallel
  const promises = []
  for (let i = 0; i < numRequests; i++) {
    const offset = i * limit
    promises.push(
      fetch(`https://api.spotify.com/v1/me/playlists?limit=${limit}&offset=${offset}`, { headers })
        .then(res => {
          if (!res.ok) throw new Error(`Failed to fetch playlists: ${res.statusText}`)
          return res.json() as Promise<PlaylistsResponse>
        })
    )
  }
  
  const results = await Promise.all(promises)
  const playlists: SpotifyPlaylist[] = []
  
  results.forEach(data => {
    playlists.push(...data.items)
  })
  
  return playlists
}

export async function fetchMultiplePlaylistTracks(playlistIds: string[]): Promise<Map<string, SpotifyPlaylistTrack[]>> {
  const headers = await getAuthHeaders()
  
  // Fetch all playlists in parallel
  const promises = playlistIds.map(async (playlistId) => {
    const tracks: SpotifyPlaylistTrack[] = []
    let offset = 0
    const limit = 50

    while (true) {
      const response = await fetch(
        `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=${limit}&offset=${offset}`,
        { headers }
      )
      
      if (!response.ok) {
        throw new Error(`Failed to fetch tracks for playlist ${playlistId}: ${response.statusText}`)
      }
      
      const data = await response.json()
      tracks.push(...data.items)
      
      if (!data.next) break
      offset += limit
    }

    return { playlistId, tracks }
  })

  const results = await Promise.all(promises)
  
  // Convert to Map for easy lookup
  const trackMap = new Map<string, SpotifyPlaylistTrack[]>()
  results.forEach(({ playlistId, tracks }) => {
    trackMap.set(playlistId, tracks)
  })
  
  return trackMap
}

export async function createSpotifyPlaylist(name: string, description?: string, isPublic: boolean = false) {
  const headers = await getAuthHeaders()
  
  // First get current user
  const userResponse = await fetch('https://api.spotify.com/v1/me', { headers })
  if (!userResponse.ok) {
    throw new Error(`Failed to get user info: ${userResponse.statusText}`)
  }
  const user = await userResponse.json()
  
  // Create playlist
  const playlistResponse = await fetch(
    `https://api.spotify.com/v1/users/${user.id}/playlists`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        description,
        public: isPublic,
      }),
    }
  )
  
  if (!playlistResponse.ok) {
    throw new Error(`Failed to create playlist: ${playlistResponse.statusText}`)
  }
  
  return playlistResponse.json()
}

/** Replaces the playlist's tracks, so calling it again after a failure never adds a track twice. */
export async function setSpotifyPlaylistTracks(playlistId: string, trackUris: string[]) {
  const headers = await getAuthHeaders()
  const batchSize = 100
  
  for (let i = 0; i < trackUris.length; i += batchSize) {
    const batch = trackUris.slice(i, i + batchSize)
    const response = await fetch(
      `https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
      {
        // PUT overwrites the playlist with the first batch, POST appends the rest.
        method: i === 0 ? 'PUT' : 'POST',
        headers,
        body: JSON.stringify({
          uris: batch,
        }),
      }
    )
    
    if (!response.ok) {
      throw new Error(`Failed to add tracks to playlist: ${response.statusText}`)
    }
  }
}

async function updatePlaylistPrivacy(playlistId: string, isPublic: boolean) {
  const headers = await getAuthHeaders()

  let retries = 5
  let lastError: Error | null = null

  while (retries > 0) {
    try {
      const response = await fetch(
        `https://api.spotify.com/v1/playlists/${playlistId}`,
        {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            public: isPublic,
          }),
        }
      )

      if (response.status === 403) {
        throw new Error('You can only update playlists you own')
      }

      if (response.status === 429) {
        // Rate limited - honor Retry-After header (in seconds)
        const retryAfter = parseInt(response.headers.get('Retry-After') ?? '1', 10)
        retries--
        lastError = new Error('Rate limited')
        if (retries > 0) {
          await new Promise(resolve => setTimeout(resolve, (retryAfter + 1) * 1000))
          continue
        }
      }

      if (response.status === 502) {
        // Bad Gateway - retry
        retries--
        lastError = new Error('Bad Gateway')
        if (retries > 0) {
          await new Promise(resolve => setTimeout(resolve, 1000))
          continue
        }
      }

      if (!response.ok) {
        throw new Error(`Failed to update playlist privacy: ${response.statusText}`)
      }

      return { success: true }
    } catch (error) {
      if (error instanceof Error && error.message === 'You can only update playlists you own') {
        throw error
      }
      lastError = error as Error
      retries--
      if (retries > 0) {
        await new Promise(resolve => setTimeout(resolve, 1000))
      }
    }
  }

  throw lastError || new Error('Failed to update playlist privacy after retries')
}

export async function updateMultiplePlaylistPrivacy(playlistIds: string[], isPublic: boolean) {
  const headers = await getAuthHeaders()
  
  // Get current user to check ownership
  const userResponse = await fetch('https://api.spotify.com/v1/me', { headers })
  if (!userResponse.ok) {
    throw new Error('Failed to get user info')
  }
  const user = await userResponse.json()
  
  // Get playlist details to check ownership
  const playlistPromises = playlistIds.map(id =>
    fetch(`https://api.spotify.com/v1/playlists/${id}?fields=id,owner`, { headers })
      .then(res => res.ok ? res.json() : null)
  )
  
  const playlists = await Promise.all(playlistPromises)
  
  // Filter to only playlists owned by current user
  const ownedPlaylistIds = playlists
    .filter(p => p && p.owner && p.owner.id === user.id)
    .map(p => p.id)
  
  const skippedCount = playlistIds.length - ownedPlaylistIds.length
  
  if (ownedPlaylistIds.length === 0) {
    throw new Error('You don\'t own any of the selected playlists. Only playlist owners can change privacy settings.')
  }
  
  // Update only owned playlists — cap concurrency to avoid Spotify 429s
  const results = await runWithConcurrency(
    ownedPlaylistIds,
    3,
    (playlistId) => updatePlaylistPrivacy(playlistId, isPublic)
  )
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
  
  if (failures.length > 0) {
    const errorMessages = failures.map(f => f.reason.message).join(', ')
    throw new Error(`Failed to update ${failures.length} playlists: ${errorMessages}. ${skippedCount > 0 ? `Skipped ${skippedCount} playlists you don't own.` : ''}`)
  }
  
  return { updated: ownedPlaylistIds.length, skipped: skippedCount }
}

export async function deleteMultiplePlaylists(playlistIds: string[]) {
  const headers = await getAuthHeaders()

  // Cap concurrency to avoid Spotify 429s on bulk deletes
  const results = await runWithConcurrency(playlistIds, 3, async (playlistId) => {
    const response = await fetch(
      `https://api.spotify.com/v1/playlists/${playlistId}/followers`,
      {
        method: 'DELETE',
        headers,
      }
    )

    if (!response.ok) {
      throw new Error(`Failed to delete playlist ${playlistId}: ${response.statusText}`)
    }

    return playlistId
  })
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
  
  if (failures.length > 0) {
    const errorMessages = failures.map(f => f.reason.message).join(', ')
    throw new Error(`Failed to delete ${failures.length} playlists: ${errorMessages}`)
  }
  
  return results.length
}
