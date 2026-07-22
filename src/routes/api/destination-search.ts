import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { searchHopperDestinations } from '../../server/hopper-browser.server'

const querySchema = z.object({
  q: z.string().trim().min(2).max(120),
})

const cache = new Map<string, Awaited<ReturnType<typeof searchHopperDestinations>>>()

export const Route = createFileRoute('/api/destination-search')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url)
          const { q } = querySchema.parse({ q: url.searchParams.get('q') })
          const cacheKey = q.toLocaleLowerCase()
          const cached = cache.get(cacheKey)
          if (cached) return Response.json({ destinations: cached })
          const destinations = await searchHopperDestinations(q)
          cache.set(cacheKey, destinations)
          return Response.json({ destinations })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Destination lookup failed.'
          return Response.json({ error: message }, { status: 400 })
        }
      },
    },
  },
})
