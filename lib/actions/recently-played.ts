'use server'

import { getAuthHeaders } from '@/lib/spotify/auth-headers'

interface RecentlyPlayedItem {
  played_at: string
  context: { type: string; uri: string } | null
}

export interface RecentlyPlayedMaps {
  playlists: Record<string, string>
  albums: Record<string, string>
}

export async function getRecentlyPlayedContextMap(): Promise<RecentlyPlayedMaps> {
  const headers = await getAuthHeaders()

  const response = await fetch(
    'https://api.spotify.com/v1/me/player/recently-played?limit=50',
    { headers }
  )

  // 403 = scope missing (user signed in before user-read-recently-played was added).
  // 401 = token expired/invalid. Return empty maps so the column renders as — instead of erroring.
  if (response.status === 403 || response.status === 401) {
    return { playlists: {}, albums: {} }
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch recently played: ${response.statusText}`)
  }

  const data: { items: RecentlyPlayedItem[] } = await response.json()
  const maps: RecentlyPlayedMaps = { playlists: {}, albums: {} }

  for (const item of data.items) {
    const ctx = item.context
    if (!ctx) continue
    const id = ctx.uri.split(':').pop()
    if (!id) continue
    const target =
      ctx.type === 'playlist' ? maps.playlists :
      ctx.type === 'album' ? maps.albums :
      null
    if (!target) continue
    if (!target[id] || item.played_at > target[id]) {
      target[id] = item.played_at
    }
  }

  return maps
}
