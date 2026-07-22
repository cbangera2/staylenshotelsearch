import { describe, expect, it } from 'vitest'

import { createRandomStaySearch } from './random-search'

describe('random stay search', () => {
  it('creates a valid near-future stay', () => {
    const values = [0, 0.5, 0.999, 0.999]
    const result = createRandomStaySearch(
      new Date(2026, 6, 22),
      () => values.shift() ?? 0,
    )

    expect(result).toEqual({
      checkIn: '2026-08-05',
      checkOut: '2026-08-08',
      adults: 4,
      rooms: 2,
    })
  })

  it('always keeps checkout after checkin and rooms within guest count', () => {
    const result = createRandomStaySearch(
      new Date(2026, 11, 28),
      () => 0,
    )

    expect(result.checkIn).toBe('2027-01-11')
    expect(result.checkOut).toBe('2027-01-12')
    expect(result.rooms).toBeLessThanOrEqual(result.adults)
  })
})
