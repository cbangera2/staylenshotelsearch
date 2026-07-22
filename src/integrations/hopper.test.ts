import { describe, expect, it } from 'vitest'

import {
  buildHopperRequestBody,
  buildHopperSearchUrl,
  parseHopperSearchResponse,
  parseHopperInitialRequest,
  type HopperSearchQuery,
} from './hopper'

const query: HopperSearchQuery = {
  placeId: 'rome-place-id',
  locationLabel: 'Rome, Italy',
  checkIn: '2026-08-18',
  checkOut: '2026-08-19',
  adults: 2,
  rooms: 1,
}

describe('Hopper request mapping', () => {
  it('maps the app query to the captured initial-search contract', () => {
    expect(
      buildHopperRequestBody(query, {
        advertisingId: 'advertising-id',
        pageViewId: 'page-view-id',
      }),
    ).toMatchObject({
      LodgingsRequest: 'InitialLodgingsSearch',
      lodgingSelection: {
        LodgingSelection: 'GooglePlace',
        placeId: 'rome-place-id',
      },
      stayDates: { from: '2026-08-18', until: '2026-08-19' },
      roomsSelection: { numberOfRooms: 1 },
      guestsSelection: { adults: 2, children: [], pets: 0 },
    })
  })

  it('builds the public Hopper search URL', () => {
    const url = new URL(buildHopperSearchUrl(query))
    expect(url.hostname).toBe('hopper.com')
    expect(url.searchParams.get('location')).toBe('rome-place-id')
    expect(url.searchParams.get('checkInDate')).toBe('2026-08-18')
  })

  it('recovers the safe search query from a captured initial request', () => {
    const body = buildHopperRequestBody(query, {
      advertisingId: 'do-not-persist',
      pageViewId: 'do-not-persist',
    })

    expect(parseHopperInitialRequest(body)).toMatchObject({
      placeId: 'rome-place-id',
      checkIn: '2026-08-18',
      checkOut: '2026-08-19',
      adults: 2,
      rooms: 1,
    })
  })
})

describe('Hopper response mapping', () => {
  it('normalizes the current commerce response', () => {
    const page = parseHopperSearchResponse(
      {
        lodgings: [
          {
            lodging: {
              id: 'hotel-id',
              name: 'Hôtel Roma',
              starRating: 'four',
              lodgingType: 'hotel',
              amenities: [{ amenity: 'freeWifi' }],
              lodgingCoordinates: { lat: 41.9, lon: 12.49 },
            },
            highlights: {
              freeCancellation: true,
              payAtCheckIn: false,
              mealPlan: 'breakfast',
            },
            pricing: {
              currencyCode: 'USD',
              totalPrice: 344.1,
              nightlyPrice: 155.74,
            },
            tripAdvisorReviews: {
              reviewsCount: 1_512,
              overallScore: { value: 0.92 },
            },
          },
        ],
        nextPageToken: 'next-page',
        totalPropertyCount: 287,
      },
      query,
    )

    expect(page.hotels[0]).toMatchObject({
      id: 'hotel-id',
      name: 'Hôtel Roma',
      starRating: 4,
      propertyType: 'hotel',
      amenities: ['freeWifi'],
      freeCancellation: true,
      payAtCheckIn: false,
      mealPlan: 'breakfast',
      totalPrice: { amount: 344.1, currency: 'USD' },
      nightlyPrice: { amount: 155.74, currency: 'USD' },
      latitude: 41.9,
      longitude: 12.49,
      tripadvisor: { rating: 4.6, reviewCount: 1_512 },
    })
    expect(page.hotels[0].sourceUrl).toContain('/hotel_roma/hotel-id?')
    expect(page.nextPageToken).toBe('next-page')
  })

  it('continues to accept the older availability response shape', () => {
    const page = parseHopperSearchResponse(
      {
        lodgings: [
          {
            lodging: {
              id: 'legacy-id',
              name: 'Legacy Hotel',
              location: { coordinates: { lat: 41.8, lon: 12.4 } },
              tripAdvisorReviews: { reviewsCount: 25, overallScore: 4.5 },
            },
            price: {
              totalPrice: { fiat: { currencyCode: 'EUR', value: 200 } },
              nightlyPrice: { fiat: { currencyCode: 'EUR', value: 100 } },
            },
          },
        ],
      },
      query,
    )

    expect(page.hotels[0]).toMatchObject({
      totalPrice: { amount: 200, currency: 'EUR' },
      nightlyPrice: { amount: 100, currency: 'EUR' },
      tripadvisor: { rating: 4.5, reviewCount: 25 },
    })
  })
})
