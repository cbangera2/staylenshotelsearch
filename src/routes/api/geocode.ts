import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

const querySchema = z.object({
  q: z.string().trim().min(2).max(160),
})

const nominatimSchema = z.array(
  z.object({
    place_id: z.union([z.number(), z.string()]),
    display_name: z.string(),
    lat: z.string(),
    lon: z.string(),
  }),
)

type GeocodeResult = {
  id: string
  label: string
  latitude: number
  longitude: number
}

type GeocodeState = {
  cache: Map<string, GeocodeResult[]>
  requestChain: Promise<void>
  lastRequestAt: number
}

const globalGeocodeState = globalThis as typeof globalThis & {
  __staylensGeocodeState?: GeocodeState
}

const geocodeState = (globalGeocodeState.__staylensGeocodeState ??= {
  cache: new Map(),
  requestChain: Promise.resolve(),
  lastRequestAt: 0,
})

async function geocodePlace(query: string) {
  const cacheKey = query.toLocaleLowerCase()
  const cached = geocodeState.cache.get(cacheKey)
  if (cached) return cached

  const request = geocodeState.requestChain.then(async () => {
    const delay = Math.max(0, 1_000 - (Date.now() - geocodeState.lastRequestAt))
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))

    const params = new URLSearchParams({
      q: `${query}, Rome, Italy`,
      format: 'jsonv2',
      limit: '5',
      addressdetails: '0',
      'accept-language': 'en',
      viewbox: '12.2,42.1,12.8,41.6',
    })
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: {
          accept: 'application/json',
          'user-agent': 'Staylens/0.1 (personal local hotel research app)',
        },
      },
    )
    geocodeState.lastRequestAt = Date.now()
    if (!response.ok) {
      throw new Error(`Place lookup failed with HTTP ${response.status}.`)
    }

    const places = nominatimSchema.parse(await response.json()).map((place) => ({
      id: String(place.place_id),
      label: place.display_name,
      latitude: Number(place.lat),
      longitude: Number(place.lon),
    }))
    geocodeState.cache.set(cacheKey, places)
    return places
  })
  geocodeState.requestChain = request.then(() => undefined, () => undefined)
  return request
}

export const Route = createFileRoute('/api/geocode')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url)
          const { q } = querySchema.parse({ q: url.searchParams.get('q') })
          return Response.json({ places: await geocodePlace(q) })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Place lookup failed.'
          return Response.json({ error: message }, { status: 400 })
        }
      },
    },
  },
})
