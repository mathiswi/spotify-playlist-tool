import { expect, it } from 'vitest'
import { runWithConcurrency } from './concurrency'

const tick = () => new Promise((resolve) => setTimeout(resolve, 1))

it('never runs more workers than the limit and keeps the order', async () => {
  let active = 0
  let peak = 0

  const results = await runWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
    peak = Math.max(peak, ++active)
    await tick()
    active--
    return n * 10
  })

  expect(peak).toBe(2)
  expect(results.map((r) => r.status === 'fulfilled' && r.value)).toEqual([10, 20, 30, 40, 50])
})

it('keeps going when a worker fails', async () => {
  const results = await runWithConcurrency([1, 2, 3], 2, async (n) => {
    if (n === 2) throw new Error('nope')
    return n
  })

  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
})
