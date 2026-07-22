import { describe, expect, it } from 'vitest'

import type { HotelOffer } from './hotel'
import { bayesianRating, rankHotels } from './ranking'

const hotels: HotelOffer[] = [
  {
    id: 'trusted',
    name: 'Trusted Hotel',
    totalPrice: { amount: 240, currency: 'USD' },
    tripadvisor: { rating: 4.8, reviewCount: 4_000 },
    itineraryMinutes: 18,
  },
  {
    id: 'tiny-sample',
    name: 'Tiny Sample Hotel',
    totalPrice: { amount: 230, currency: 'USD' },
    tripadvisor: { rating: 5, reviewCount: 8 },
    itineraryMinutes: 22,
  },
  {
    id: 'budget',
    name: 'Budget Hotel',
    totalPrice: { amount: 160, currency: 'USD' },
    tripadvisor: { rating: 4.2, reviewCount: 900 },
    itineraryMinutes: 26,
  },
]

describe('bayesianRating', () => {
  it('shrinks small samples toward the destination mean', () => {
    expect(bayesianRating(5, 8, 4.1, 200)).toBeLessThan(4.2)
    expect(bayesianRating(4.8, 4_000, 4.1, 200)).toBeGreaterThan(4.7)
  })
})

describe('rankHotels', () => {
  it('prefers a trusted strong rating over a perfect tiny sample by default', () => {
    const ranked = rankHotels(hotels)

    expect(ranked.findIndex((hotel) => hotel.id === 'trusted')).toBeLessThan(
      ranked.findIndex((hotel) => hotel.id === 'tiny-sample'),
    )
  })

  it('can prioritize the cheapest result', () => {
    const ranked = rankHotels(hotels, {
      quality: 0,
      popularity: 0,
      price: 1,
      location: 0,
    })

    expect(ranked[0].id).toBe('budget')
  })

  it('does not mutate the input list', () => {
    const originalOrder = hotels.map((hotel) => hotel.id)
    rankHotels(hotels)
    expect(hotels.map((hotel) => hotel.id)).toEqual(originalOrder)
  })
})

