import type { HotelOffer } from './hotel'

export const amenityFilterDefinitions = [
  { key: 'airConditioning', label: 'Air conditioning', codes: ['airConditioning'] },
  { key: 'freeWifi', label: 'Free Wi-Fi', codes: ['freeWifi'] },
  {
    key: 'parking',
    label: 'Parking',
    codes: [
      'parkingAvailableGeneral',
      'parking',
      'freeSelfParking',
      'paidSelfParking',
      'paidValetParking',
      'electricCarCharging',
    ],
  },
  {
    key: 'pool',
    label: 'Pool',
    codes: ['poolGeneral', 'pool', 'swimmingPool', 'outdoorPool', 'outdoorSeasonalPool'],
  },
  {
    key: 'fitness',
    label: 'Fitness center',
    codes: ['fitnessFacilities', 'twentyFourHourFitnessFacilities'],
  },
  {
    key: 'pets',
    label: 'Pets allowed',
    codes: ['petsAllowed', 'petsAllowedNoFees', 'petsOnlyDogsAndCats', 'petsOnlyDogs'],
  },
  {
    key: 'spa',
    label: 'Spa / wellness',
    codes: ['fullServiceSpa', 'spaTreatmentRoom', 'sauna', 'steamRoom', 'hotTub'],
  },
  { key: 'kitchen', label: 'Kitchen', codes: ['kitchenEssentials'] },
  { key: 'laundry', label: 'Laundry', codes: ['laundryFacilities', 'laundry'] },
  {
    key: 'restaurant',
    label: 'Restaurant',
    codes: ['restaurant', 'numberOfRestaurants'],
  },
  {
    key: 'accessibility',
    label: 'Accessibility features',
    codes: [
      'wheelchairAccessiblePathOfTravel',
      'wheelchairAccessibleParking',
      'someAccessibilityFeaturesAvailableGeneral',
      'accessibility',
      'inRoomAccessibility',
      'accessibleBathroom',
      'rollInShower',
    ],
  },
] as const

export type AmenityFilterKey = (typeof amenityFilterDefinitions)[number]['key']

export type HotelFilters = {
  maxTotalPrice?: number
  minTripadvisorRating?: number
  minReviewCount?: number
  minStars?: number
  starRatings: number[]
  propertyType?: string
  freeCancellation: boolean
  payAtCheckIn: boolean
  breakfast: boolean
  amenities: AmenityFilterKey[]
}

export const emptyHotelFilters: HotelFilters = {
  freeCancellation: false,
  payAtCheckIn: false,
  breakfast: false,
  amenities: [],
  starRatings: [],
}

export function hotelMatchesAmenity(
  hotel: HotelOffer,
  amenityKey: AmenityFilterKey,
) {
  const definition = amenityFilterDefinitions.find(({ key }) => key === amenityKey)
  if (!definition) return false
  return definition.codes.some((code) => hotel.amenities?.includes(code))
}

export function filterHotels(hotels: HotelOffer[], filters: HotelFilters) {
  return hotels.filter((hotel) => {
    if (
      filters.maxTotalPrice !== undefined &&
      (hotel.totalPrice?.amount === undefined ||
        hotel.totalPrice.amount > filters.maxTotalPrice)
    ) return false
    if (
      filters.minTripadvisorRating !== undefined &&
      (hotel.tripadvisor?.rating === undefined ||
        hotel.tripadvisor.rating < filters.minTripadvisorRating)
    ) return false
    if (
      filters.minReviewCount !== undefined &&
      (hotel.tripadvisor?.reviewCount === undefined ||
        hotel.tripadvisor.reviewCount < filters.minReviewCount)
    ) return false
    if (
      filters.minStars !== undefined &&
      (hotel.starRating === undefined || hotel.starRating < filters.minStars)
    ) return false
    if (
      filters.starRatings.length > 0 &&
      (hotel.starRating === undefined ||
        !filters.starRatings.includes(Math.round(hotel.starRating)))
    ) return false
    if (filters.propertyType && hotel.propertyType !== filters.propertyType) return false
    if (filters.freeCancellation && !hotel.freeCancellation) return false
    if (filters.payAtCheckIn && !hotel.payAtCheckIn) return false
    if (
      filters.breakfast &&
      hotel.mealPlan !== 'breakfast' &&
      !hotel.amenities?.includes('freeBreakfast')
    ) return false
    if (!filters.amenities.every((key) => hotelMatchesAmenity(hotel, key))) return false
    return true
  })
}

export function paginateHotels<T>(items: T[], requestedPage: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(Math.max(1, requestedPage), totalPages)
  const start = (page - 1) * pageSize

  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    totalPages,
    totalItems: items.length,
    start: items.length === 0 ? 0 : start + 1,
    end: Math.min(start + pageSize, items.length),
  }
}
