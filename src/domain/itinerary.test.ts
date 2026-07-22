import { describe, expect, it } from 'vitest'

import { addItineraryDistances, distanceKilometers } from './itinerary'

describe('itinerary distance', () => {
  it('calculates useful geographic distances', () => {
    const distance = distanceKilometers(
      { latitude: 41.8902, longitude: 12.4922 },
      { latitude: 41.9029, longitude: 12.4534 },
    )
    expect(distance).toBeGreaterThan(3)
    expect(distance).toBeLessThan(4)
  })

  it('adds an average place distance to hotels with coordinates', () => {
    const [hotel] = addItineraryDistances(
      [{ id: 'hotel', name: 'Hotel', latitude: 41.9, longitude: 12.49 }],
      [
        { id: 'one', label: 'One', latitude: 41.9, longitude: 12.49 },
        { id: 'two', label: 'Two', latitude: 41.91, longitude: 12.49 },
      ],
    )
    expect(hotel.itineraryDistanceKm).toBeGreaterThan(0.5)
    expect(hotel.itineraryDistanceKm).toBeLessThan(0.6)
  })
})
