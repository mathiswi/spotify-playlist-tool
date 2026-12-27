import { describe, expect, it } from 'vitest'
import { parseSongListWithRules } from './song-list'

describe('parseSongListWithRules', () => {
  it('parses "song - artist"', () => {
    expect(parseSongListWithRules('Gimme More - Machinae Supremacy').queries).toEqual([
      { song: 'Gimme More', artist: 'Machinae Supremacy' },
    ])
  })

  it.each(['und', 'and', '&'])('splits several songs joined by "%s"', (separator) => {
    expect(parseSongListWithRules(`Monster ${separator} Hero von Skillet`).queries).toEqual([
      { song: 'Monster', artist: 'Skillet' },
      { song: 'Hero', artist: 'Skillet' },
    ])
  })

  it('keeps commas and hyphens inside titles', () => {
    expect(parseSongListWithRules('Hello, Goodbye - The Beatles\nAnti-Hero - Taylor Swift').queries).toEqual([
      { song: 'Hello, Goodbye', artist: 'The Beatles' },
      { song: 'Anti-Hero', artist: 'Taylor Swift' },
    ])
  })

  it('ignores blank lines and surrounding whitespace', () => {
    const result = parseSongListWithRules('\n   Monster - Skillet  \n\n')

    expect(result).toEqual({ queries: [{ song: 'Monster', artist: 'Skillet' }], skipped: [] })
  })

  it('reports lines it cannot parse', () => {
    const result = parseSongListWithRules('songs for the party\nMonster - Skillet')

    expect(result.queries).toHaveLength(1)
    expect(result.skipped).toEqual(['songs for the party'])
  })
})
