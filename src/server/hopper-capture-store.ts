import type { HopperSearchPage, HopperSearchQuery } from '../integrations/hopper'

export type SafeHopperCapture = {
  capturedAt: number
  query: HopperSearchQuery
  page: HopperSearchPage
}

type CaptureState = {
  capture?: SafeHopperCapture
}

const globalStore = globalThis as typeof globalThis & {
  __staylensHopperCapture?: CaptureState
}

const state = (globalStore.__staylensHopperCapture ??= {})

export function readHopperCapture() {
  return state.capture
}

export function storeHopperCapture(capture: SafeHopperCapture) {
  const existing = state.capture
  const sameSearch =
    existing &&
    existing.query.placeId === capture.query.placeId &&
    existing.query.checkIn === capture.query.checkIn &&
    existing.query.checkOut === capture.query.checkOut &&
    existing.query.adults === capture.query.adults &&
    existing.query.rooms === capture.query.rooms

  if (!sameSearch) {
    state.capture = capture
    return capture
  }

  const hotels = new Map(existing.page.hotels.map((hotel) => [hotel.id, hotel]))
  for (const hotel of capture.page.hotels) hotels.set(hotel.id, hotel)

  state.capture = {
    capturedAt: capture.capturedAt,
    query: capture.query,
    page: {
      ...capture.page,
      hotels: [...hotels.values()],
      totalPropertyCount:
        capture.page.totalPropertyCount ?? existing.page.totalPropertyCount,
    },
  }

  return state.capture
}

