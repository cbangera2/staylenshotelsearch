import type { HotelOffer } from './hotel'
import type { ItineraryPlace } from './place'

function toRadians(value: number) {
  return (value * Math.PI) / 180
}

export function distanceKilometers(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const earthRadiusKm = 6_371
  const latitudeDelta = toRadians(to.latitude - from.latitude)
  const longitudeDelta = toRadians(to.longitude - from.longitude)
  const fromLatitude = toRadians(from.latitude)
  const toLatitude = toRadians(to.latitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) *
      Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(haversine))
}

export function addItineraryDistances(
  hotels: HotelOffer[],
  places: ItineraryPlace[],
) {
  if (places.length === 0) return hotels

  return hotels.map((hotel) => {
    if (hotel.latitude === undefined || hotel.longitude === undefined) {
      return hotel
    }
    const totalDistance = places.reduce(
      (sum, place) =>
        sum +
        distanceKilometers(
          { latitude: hotel.latitude!, longitude: hotel.longitude! },
          place,
        ),
      0,
    )

    return {
      ...hotel,
      itineraryDistanceKm: totalDistance / places.length,
    }
  })
}
