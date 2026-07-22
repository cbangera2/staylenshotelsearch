import { describe, expect, it } from 'vitest'

import type { HotelOffer } from './hotel'
import {
  emptyHotelFilters,
  filterHotels,
  hotelMatchesAmenity,
  paginateHotels,
} from './filtering'

const hotels: HotelOffer[] = [
  {
    id: 'one',
    name: 'One',
    propertyType: 'hotel',
    totalPrice: { amount: 250, currency: 'USD' },
    tripadvisor: { rating: 4.7, reviewCount: 2_000 },
    starRating: 4,
    freeCancellation: true,
    payAtCheckIn: true,
    mealPlan: 'breakfast',
    amenities: ['airConditioning', 'paidSelfParking', 'freeWifi'],
  },
  {
    id: 'two',
    name: 'Two',
    propertyType: 'apartment',
    totalPrice: { amount: 180, currency: 'USD' },
    tripadvisor: { rating: 4.2, reviewCount: 80 },
    starRating: 3,
    amenities: ['kitchenEssentials'],
  },
]

describe('hotel filtering', () => {
  it('groups Hopper amenity variants into useful filters', () => {
    expect(hotelMatchesAmenity(hotels[0], 'parking')).toBe(true)
    expect(hotelMatchesAmenity(hotels[0], 'airConditioning')).toBe(true)
    expect(hotelMatchesAmenity(hotels[1], 'parking')).toBe(false)
  })

  it('combines hard filters with AND semantics', () => {
    expect(
      filterHotels(hotels, {
        ...emptyHotelFilters,
        minTripadvisorRating: 4.5,
        freeCancellation: true,
        amenities: ['airConditioning', 'parking'],
      }).map(({ id }) => id),
    ).toEqual(['one'])
  })

  it('treats selected star classes as alternatives', () => {
    expect(
      filterHotels(hotels, {
        ...emptyHotelFilters,
        starRatings: [3, 4],
      }).map(({ id }) => id),
    ).toEqual(['one', 'two'])
    expect(
      filterHotels(hotels, {
        ...emptyHotelFilters,
        starRatings: [4],
      }).map(({ id }) => id),
    ).toEqual(['one'])
  })
})

describe('result pagination', () => {
  it('returns bounded pages and display ranges', () => {
    expect(paginateHotels([1, 2, 3, 4, 5], 2, 2)).toEqual({
      items: [3, 4],
      page: 2,
      pageSize: 2,
      totalPages: 3,
      totalItems: 5,
      start: 3,
      end: 4,
    })
    expect(paginateHotels([1, 2, 3], 99, 2).page).toBe(2)
  })
})
