import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { searchHopperInBrowser } from '../../server/hopper-browser.server'

const querySchema = z.object({
  placeId: z.string().min(1),
  locationLabel: z.string().min(1),
  checkIn: z.string().min(1),
  checkOut: z.string().min(1),
  adults: z.number().int().min(1).max(12),
  rooms: z.number().int().min(1).max(8),
  children: z.array(z.number()).optional(),
  pets: z.number().int().nonnegative().optional(),
})

export const Route = createFileRoute('/api/hopper-search')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const query = querySchema.parse(await request.json())
          const result = await searchHopperInBrowser(query)
          return Response.json(result)
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Hopper search failed.'
          return Response.json({ error: message }, { status: 500 })
        }
      },
    },
  },
})

