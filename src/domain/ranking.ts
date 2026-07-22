import type {
  HotelOffer,
  RankedHotel,
  RankingWeights,
} from './hotel'

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  quality: 0.4,
  popularity: 0.15,
  price: 0.25,
  location: 0.2,
}

export function bayesianRating(
  rating: number,
  reviewCount: number,
  destinationMean = 4.1,
  priorWeight = 200,
) {
  if (reviewCount < 0 || priorWeight < 0) {
    throw new RangeError('Review counts and prior weight must be non-negative')
  }

  if (reviewCount + priorWeight === 0) return destinationMean

  return (
    (reviewCount / (reviewCount + priorWeight)) * rating +
    (priorWeight / (reviewCount + priorWeight)) * destinationMean
  )
}

function clamp(value: number) {
  return Math.min(1, Math.max(0, value))
}

function normalizeWeights(weights: RankingWeights): RankingWeights {
  const total = Object.values(weights).reduce(
    (sum, value) => sum + Math.max(0, value),
    0,
  )

  if (total === 0) return DEFAULT_RANKING_WEIGHTS

  return {
    quality: Math.max(0, weights.quality) / total,
    popularity: Math.max(0, weights.popularity) / total,
    price: Math.max(0, weights.price) / total,
    location: Math.max(0, weights.location) / total,
  }
}

function inverseRangeScore(value: number | undefined, values: number[]) {
  if (value === undefined || values.length === 0) return 0.5

  const min = Math.min(...values)
  const max = Math.max(...values)
  if (min === max) return 1

  return clamp(1 - (value - min) / (max - min))
}

function qualityScore(hotel: HotelOffer, destinationMean: number) {
  const snapshot = hotel.tripadvisor
  if (!snapshot) return 0.5

  return clamp(
    (bayesianRating(
      snapshot.rating,
      snapshot.reviewCount,
      destinationMean,
    ) -
      1) /
      4,
  )
}

function popularityScore(hotel: HotelOffer, reviewCount95: number) {
  const count = hotel.tripadvisor?.reviewCount
  if (count === undefined || reviewCount95 <= 0) return 0.5

  return clamp(Math.log1p(count) / Math.log1p(reviewCount95))
}

function percentile95(values: number[]) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
}

function formatReason(
  hotel: HotelOffer,
  components: RankedHotel['components'],
) {
  const reasons: string[] = []
  const snapshot = hotel.tripadvisor

  if (snapshot && components.quality >= 0.75) {
    reasons.push(
      `${snapshot.rating.toFixed(1)} from ${snapshot.reviewCount.toLocaleString()} reviews`,
    )
  }
  if (hotel.totalPrice && components.price >= 0.7) {
    reasons.push(
      `${hotel.totalPrice.currency} ${Math.round(hotel.totalPrice.amount).toLocaleString()} total`,
    )
  }
  if (hotel.itineraryMinutes !== undefined && components.location >= 0.7) {
    reasons.push(`${Math.round(hotel.itineraryMinutes)} min typical trip`)
  } else if (
    hotel.itineraryDistanceKm !== undefined &&
    components.location >= 0.7
  ) {
    reasons.push(`${hotel.itineraryDistanceKm.toFixed(1)} km average to places`)
  }

  return reasons.length > 0 ? reasons.slice(0, 3) : ['Balanced overall match']
}

export function rankHotels(
  hotels: HotelOffer[],
  weights = DEFAULT_RANKING_WEIGHTS,
): RankedHotel[] {
  if (hotels.length === 0) return []

  const normalizedWeights = normalizeWeights(weights)
  const totals = hotels
    .map((hotel) => hotel.totalPrice?.amount)
    .filter((value): value is number => value !== undefined)
  const tripMinutes = hotels
    .map((hotel) => hotel.itineraryMinutes)
    .filter((value): value is number => value !== undefined)
  const tripDistances = hotels
    .map((hotel) => hotel.itineraryDistanceKm)
    .filter((value): value is number => value !== undefined)
  const reviewCounts = hotels
    .map((hotel) => hotel.tripadvisor?.reviewCount)
    .filter((value): value is number => value !== undefined)
  const ratings = hotels
    .map((hotel) => hotel.tripadvisor?.rating)
    .filter((value): value is number => value !== undefined)
  const destinationMean =
    ratings.length > 0
      ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length
      : 4.1
  const reviewCount95 = percentile95(reviewCounts)

  return hotels
    .map((hotel) => {
      const components = {
        quality: qualityScore(hotel, destinationMean),
        popularity: popularityScore(hotel, reviewCount95),
        price: inverseRangeScore(hotel.totalPrice?.amount, totals),
        location:
          hotel.itineraryMinutes !== undefined
            ? inverseRangeScore(hotel.itineraryMinutes, tripMinutes)
            : inverseRangeScore(hotel.itineraryDistanceKm, tripDistances),
      }
      const score =
        components.quality * normalizedWeights.quality +
        components.popularity * normalizedWeights.popularity +
        components.price * normalizedWeights.price +
        components.location * normalizedWeights.location

      return {
        ...hotel,
        rank: 0,
        score: Math.round(score * 1000) / 10,
        components,
        reasons: formatReason(hotel, components),
      }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((hotel, index) => ({ ...hotel, rank: index + 1 }))
}
