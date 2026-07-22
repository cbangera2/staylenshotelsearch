import { z } from 'zod'

import type { HotelOffer } from '../domain/hotel'

export type HopperSearchQuery = {
  placeId: string
  locationLabel: string
  checkIn: string
  checkOut: string
  adults: number
  rooms: number
  maxPages?: number
  children?: number[]
  pets?: number
}

export type HopperSearchPage = {
  hotels: HotelOffer[]
  nextPageToken?: string
  totalPropertyCount?: number
}

const initialRequestSchema = z.object({
  LodgingsRequest: z.literal('InitialLodgingsSearch'),
  lodgingSelection: z.object({
    LodgingSelection: z.literal('GooglePlace'),
    placeId: z.string(),
  }),
  stayDates: z.object({
    from: z.string(),
    until: z.string(),
  }),
  roomsSelection: z.object({ numberOfRooms: z.number().int().positive() }),
  guestsSelection: z.object({
    adults: z.number().int().positive(),
    children: z.array(z.number()).optional(),
    pets: z.number().int().nonnegative().optional(),
  }),
})

const fiatSchema = z.object({
  currencyCode: z.string(),
  value: z.number(),
})

const priceSchema = z
  .object({
    totalPrice: z.object({ fiat: fiatSchema }).optional(),
    nightlyPrice: z.object({ fiat: fiatSchema }).optional(),
  })
  .passthrough()

const tripadvisorSchema = z
  .object({
    reviewsCount: z.number().int().nonnegative(),
    overallScore: z.union([
      z.number().nonnegative(),
      z.object({ value: z.number().nonnegative() }),
    ]),
  })
  .passthrough()

const lodgingSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    starRating: z.union([z.number(), z.string()]).nullish(),
    lodgingType: z.string().nullish(),
    amenities: z
      .array(z.object({ amenity: z.string() }).passthrough())
      .nullish(),
    location: z
      .object({
        coordinates: z
          .object({
            lat: z.number(),
            lon: z.number(),
          })
          .optional(),
      })
      .passthrough()
      .optional(),
    lodgingCoordinates: z
      .object({
        lat: z.number(),
        lon: z.number(),
      })
      .optional(),
    tripAdvisorReviews: tripadvisorSchema.nullish(),
  })
  .passthrough()

const availabilityItemSchema = z
  .object({
    lodging: lodgingSchema,
    highlights: z
      .object({
        freeCancellation: z.boolean().optional(),
        payAtCheckIn: z.boolean().optional(),
        mealPlan: z.string().nullish(),
      })
      .passthrough()
      .optional(),
    price: priceSchema.optional(),
    pricing: z
      .object({
        currencyCode: z.string(),
        totalPrice: z.number().optional(),
        nightlyPrice: z.number().optional(),
      })
      .passthrough()
      .optional(),
    tripAdvisorReviews: tripadvisorSchema.nullish(),
  })
  .passthrough()

const responseSchema = z
  .object({
    lodgings: z.array(availabilityItemSchema),
    nextPageToken: z.string().nullish(),
    totalPropertyCount: z.number().optional(),
  })
  .passthrough()

function normalizeTripadvisorRating(score: number) {
  const normalized = score <= 1 ? score * 5 : score
  return Math.round(normalized * 100) / 100
}

function normalizeStarRating(value: number | string | null | undefined) {
  if (typeof value === 'number') return value
  if (!value) return undefined
  const wordRatings: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
  }
  return wordRatings[value.toLowerCase()] ?? (Number(value) || undefined)
}

function slugifyHotelName(name: string) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export function buildHopperRequestBody(
  query: HopperSearchQuery,
  identifiers: { advertisingId: string; pageViewId: string },
) {
  return {
    LodgingsRequest: 'InitialLodgingsSearch',
    lodgingSelection: {
      LodgingSelection: 'GooglePlace',
      placeId: query.placeId,
    },
    stayDates: {
      from: query.checkIn,
      until: query.checkOut,
    },
    roomsSelection: {
      numberOfRooms: query.rooms,
    },
    guestsSelection: {
      adults: query.adults,
      children: query.children ?? [],
      pets: query.pets ?? 0,
      petsIncluded: (query.pets ?? 0) > 0,
    },
    htsAdvertisingId: identifiers.advertisingId,
    pageViewId: identifiers.pageViewId,
  }
}

export function buildHopperSearchUrl(query: HopperSearchQuery) {
  const params = new URLSearchParams({
    locationLabel: query.locationLabel,
    location: query.placeId,
    adults: String(query.adults),
    rooms: String(query.rooms),
    checkInDate: query.checkIn,
    checkOutDate: query.checkOut,
    platform: 'hts',
    pets: String((query.pets ?? 0) > 0),
    usePoints: 'false',
  })

  return `https://hopper.com/stays/availability?${params.toString()}`
}

export function parseHopperInitialRequest(input: unknown): HopperSearchQuery {
  const request = initialRequestSchema.parse(input)

  return {
    placeId: request.lodgingSelection.placeId,
    locationLabel: '',
    checkIn: request.stayDates.from,
    checkOut: request.stayDates.until,
    adults: request.guestsSelection.adults,
    rooms: request.roomsSelection.numberOfRooms,
    children: request.guestsSelection.children ?? [],
    pets: request.guestsSelection.pets ?? 0,
  }
}

export function parseHopperSearchResponse(
  input: unknown,
  query: HopperSearchQuery,
): HopperSearchPage {
  const response = responseSchema.parse(input)

  return {
    hotels: response.lodgings.map(
      ({ lodging, highlights, price, pricing, tripAdvisorReviews }) => {
        const total = price?.totalPrice?.fiat
        const nightly = price?.nightlyPrice?.fiat
        const reviews = tripAdvisorReviews ?? lodging.tripAdvisorReviews
        const coordinates =
          lodging.lodgingCoordinates ?? lodging.location?.coordinates
        const reviewScore =
          typeof reviews?.overallScore === 'number'
            ? reviews.overallScore
            : reviews?.overallScore.value
        const slug = slugifyHotelName(lodging.name)
        const detailParams = new URLSearchParams({
          fromDate: query.checkIn,
          untilDate: query.checkOut,
          adultsCount: String(query.adults),
          shop_step: 'LODGING_DETAILS',
        })

        return {
          id: lodging.id,
          name: lodging.name,
          starRating: normalizeStarRating(lodging.starRating),
          propertyType: lodging.lodgingType ?? undefined,
          amenities: lodging.amenities?.map(({ amenity }) => amenity),
          freeCancellation: highlights?.freeCancellation,
          payAtCheckIn: highlights?.payAtCheckIn,
          mealPlan: highlights?.mealPlan ?? undefined,
          totalPrice:
            pricing?.totalPrice !== undefined
              ? { amount: pricing.totalPrice, currency: pricing.currencyCode }
              : total
                ? { amount: total.value, currency: total.currencyCode }
                : undefined,
          nightlyPrice:
            pricing?.nightlyPrice !== undefined
              ? { amount: pricing.nightlyPrice, currency: pricing.currencyCode }
              : nightly
                ? { amount: nightly.value, currency: nightly.currencyCode }
                : undefined,
          latitude: coordinates?.lat,
          longitude: coordinates?.lon,
          tripadvisor:
            reviews && reviewScore !== undefined
              ? {
                  rating: normalizeTripadvisorRating(reviewScore),
                  reviewCount: reviews.reviewsCount,
                }
              : undefined,
          sourceUrl: `https://hopper.com/hotels/shop/${slug}/${lodging.id}?${detailParams.toString()}`,
        }
      },
    ),
    nextPageToken: response.nextPageToken ?? undefined,
    totalPropertyCount: response.totalPropertyCount,
  }
}
