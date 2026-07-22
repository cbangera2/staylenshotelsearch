import { describe, expect, it } from 'vitest'

import { analyzeHar, parseHarText } from './har'

const responsePayload = {
  results: [
    {
      propertyId: 'rome-1',
      propertyName: 'Hotel Roma',
      totalPrice: { amount: 218, currency: 'EUR' },
      latitude: 41.9,
      longitude: 12.49,
    },
    {
      hotelId: 'rome-2',
      hotelName: 'Casa Testaccio',
      nightlyPrice: 164,
      currencyCode: 'EUR',
      lat: 41.88,
      lng: 12.47,
    },
  ],
}

const har = {
  log: {
    entries: [
      {
        request: { url: 'https://example.test/hotels' },
        response: {
          content: {
            mimeType: 'application/json',
            text: JSON.stringify(responsePayload),
          },
        },
      },
      {
        request: { url: 'https://example.test/image' },
        response: { content: { mimeType: 'image/png', text: 'not-json' } },
      },
    ],
  },
}

describe('analyzeHar', () => {
  it('finds and normalizes hotel-like records in JSON responses', () => {
    const analysis = analyzeHar(har)

    expect(analysis.entryCount).toBe(2)
    expect(analysis.jsonResponseCount).toBe(1)
    expect(analysis.hotels).toHaveLength(2)
    expect(analysis.hotels[0]).toMatchObject({
      id: 'rome-1',
      name: 'Hotel Roma',
      totalPrice: { amount: 218, currency: 'EUR' },
    })
    expect(analysis.candidateEntries[0].candidateCount).toBe(2)
  })

  it('rejects JSON that is not a HAR archive', () => {
    expect(() => parseHarText('{"hello":"world"}')).toThrow(
      'expected HAR log structure',
    )
  })
})

