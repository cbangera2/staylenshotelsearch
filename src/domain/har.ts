import { z } from 'zod'

import type { HotelOffer } from './hotel'

const harSchema = z.object({
  log: z.object({
    entries: z.array(
      z.object({
        request: z.object({ url: z.string() }).passthrough(),
        response: z
          .object({
            content: z
              .object({
                text: z.string().optional(),
                encoding: z.string().optional(),
                mimeType: z.string().optional(),
              })
              .passthrough(),
          })
          .passthrough(),
      }),
    ),
  }),
})

export type HarEntrySummary = {
  url: string
  mimeType?: string
  byteLength: number
  candidateCount: number
  parseError?: string
}

export type HarAnalysis = {
  entryCount: number
  jsonResponseCount: number
  candidateEntries: HarEntrySummary[]
  hotels: HotelOffer[]
}

const NAME_KEYS = ['hotelName', 'propertyName', 'accommodationName', 'name']
const ID_KEYS = ['hotelId', 'propertyId', 'accommodationId', 'id']
const TOTAL_PRICE_KEYS = [
  'totalPrice',
  'total',
  'displayPrice',
  'price',
  'amount',
]
const NIGHTLY_PRICE_KEYS = ['nightlyPrice', 'pricePerNight', 'averageNightlyPrice']
const LATITUDE_KEYS = ['latitude', 'lat']
const LONGITUDE_KEYS = ['longitude', 'lng', 'lon']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  }
}

function readNumber(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string') {
      const numeric = Number(value.replace(/[^0-9.-]/g, ''))
      if (Number.isFinite(numeric)) return numeric
    }
    if (isRecord(value)) {
      const nested = readNumber(value, ['amount', 'value', 'total', 'price'])
      if (nested !== undefined) return nested
    }
  }
}

function readCurrency(record: Record<string, unknown>, keys: string[]) {
  const direct = readString(record, ['currency', 'currencyCode'])
  if (direct) return direct.toUpperCase()

  for (const key of keys) {
    const value = record[key]
    if (isRecord(value)) {
      const nested = readString(value, ['currency', 'currencyCode', 'code'])
      if (nested) return nested.toUpperCase()
    }
  }

  return 'USD'
}

function looksLikeHotel(record: Record<string, unknown>) {
  const name = readString(record, NAME_KEYS)
  if (!name || name.length < 3) return false

  const hasHotelSpecificKey = [
    'hotelName',
    'propertyName',
    'accommodationName',
    'hotelId',
    'propertyId',
    'accommodationId',
  ].some((key) => key in record)
  const hasCoordinates =
    readNumber(record, LATITUDE_KEYS) !== undefined &&
    readNumber(record, LONGITUDE_KEYS) !== undefined
  const hasPrice =
    readNumber(record, TOTAL_PRICE_KEYS) !== undefined ||
    readNumber(record, NIGHTLY_PRICE_KEYS) !== undefined

  return hasHotelSpecificKey || (hasCoordinates && hasPrice)
}

function toHotel(
  record: Record<string, unknown>,
  sourceUrl: string,
  path: string,
): HotelOffer | undefined {
  if (!looksLikeHotel(record)) return

  const name = readString(record, NAME_KEYS)
  if (!name) return

  const totalAmount = readNumber(record, TOTAL_PRICE_KEYS)
  const nightlyAmount = readNumber(record, NIGHTLY_PRICE_KEYS)
  const id = readString(record, ID_KEYS) ?? `${sourceUrl}#${path}`
  const currency = readCurrency(record, [
    ...TOTAL_PRICE_KEYS,
    ...NIGHTLY_PRICE_KEYS,
  ])

  return {
    id,
    name,
    totalPrice:
      totalAmount === undefined ? undefined : { amount: totalAmount, currency },
    nightlyPrice:
      nightlyAmount === undefined
        ? undefined
        : { amount: nightlyAmount, currency },
    latitude: readNumber(record, LATITUDE_KEYS),
    longitude: readNumber(record, LONGITUDE_KEYS),
    sourceUrl,
  }
}

function findHotels(payload: unknown, sourceUrl: string) {
  const hotels: HotelOffer[] = []
  const seenObjects = new Set<object>()
  let visited = 0

  function visit(value: unknown, path: string, depth: number) {
    if (depth > 14 || visited > 100_000 || value === null) return
    if (typeof value !== 'object') return
    if (seenObjects.has(value)) return

    seenObjects.add(value)
    visited += 1

    if (Array.isArray(value)) {
      value.forEach((child, index) => visit(child, `${path}[${index}]`, depth + 1))
      return
    }

    const record = value as Record<string, unknown>
    const hotel = toHotel(record, sourceUrl, path)
    if (hotel) hotels.push(hotel)

    for (const [key, child] of Object.entries(record)) {
      visit(child, `${path}.${key}`, depth + 1)
    }
  }

  visit(payload, '$', 0)
  return hotels
}

function decodeContent(text: string, encoding?: string) {
  if (encoding?.toLowerCase() !== 'base64') return text

  try {
    return globalThis.atob(text)
  } catch {
    throw new Error('Response was marked as base64 but could not be decoded')
  }
}

export function analyzeHar(input: unknown): HarAnalysis {
  const har = harSchema.parse(input)
  const summaries: HarEntrySummary[] = []
  const hotels: HotelOffer[] = []
  let jsonResponseCount = 0

  for (const entry of har.log.entries) {
    const { text, encoding, mimeType } = entry.response.content
    if (!text) continue

    const decoded = decodeContent(text, encoding)
    const looksJson =
      mimeType?.toLowerCase().includes('json') ||
      decoded.trimStart().startsWith('{') ||
      decoded.trimStart().startsWith('[')
    if (!looksJson) continue

    jsonResponseCount += 1

    try {
      const payload = JSON.parse(decoded) as unknown
      const entryHotels = findHotels(payload, entry.request.url)
      hotels.push(...entryHotels)
      if (entryHotels.length > 0) {
        summaries.push({
          url: entry.request.url,
          mimeType,
          byteLength: decoded.length,
          candidateCount: entryHotels.length,
        })
      }
    } catch (error) {
      summaries.push({
        url: entry.request.url,
        mimeType,
        byteLength: decoded.length,
        candidateCount: 0,
        parseError: error instanceof Error ? error.message : 'Invalid JSON',
      })
    }
  }

  const deduplicated = new Map<string, HotelOffer>()
  for (const hotel of hotels) {
    const key = `${hotel.id}:${hotel.name.toLowerCase()}`
    const existing = deduplicated.get(key)
    if (!existing || (!existing.totalPrice && hotel.totalPrice)) {
      deduplicated.set(key, hotel)
    }
  }

  return {
    entryCount: har.log.entries.length,
    jsonResponseCount,
    candidateEntries: summaries
      .filter((entry) => entry.candidateCount > 0)
      .sort((a, b) => b.candidateCount - a.candidateCount),
    hotels: [...deduplicated.values()],
  }
}

export function parseHarText(text: string) {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid JSON. Export the network log as HAR.')
  }

  try {
    return analyzeHar(parsed)
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new Error('This JSON does not have the expected HAR log structure.')
    }
    throw error
  }
}
