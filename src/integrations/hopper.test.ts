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
  it('normalizes prices, coordinates, and Tripadvisor data', () => {
    const page = parseHopperSearchResponse(
      {
        lodgings: [
          {
            lodging: {
              id: 'hotel-id',
              name: 'Hôtel Roma',
              location: { coordinates: { lat: 41.9, lon: 12.49 } },
              tripAdvisorReviews: { reviewsCount: 1_512, overallScore: 0.92 },
            },
            price: {
              totalPrice: { fiat: { currencyCode: 'USD', value: 344.1 } },
              nightlyPrice: { fiat: { currencyCode: 'USD', value: 155.74 } },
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
      totalPrice: { amount: 344.1, currency: 'USD' },
      nightlyPrice: { amount: 155.74, currency: 'USD' },
      latitude: 41.9,
      longitude: 12.49,
      tripadvisor: { rating: 4.6, reviewCount: 1_512 },
    })
    expect(page.hotels[0].sourceUrl).toContain('/hotel_roma/hotel-id?')
    expect(page.nextPageToken).toBe('next-page')
  })
})
