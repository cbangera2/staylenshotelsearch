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
  maxPages: z.number().int().min(1).max(250).optional(),
  children: z.array(z.number()).optional(),
  pets: z.number().int().nonnegative().optional(),
})

export const Route = createFileRoute('/api/hopper-search')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const query = querySchema.parse(await request.json())
          const encoder = new TextEncoder()
          const stream = new ReadableStream({
            start(controller) {
              const send = (event: unknown) => {
                controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
              }

              void searchHopperInBrowser(query, ({ hotels, responseCount }) => {
                send({ type: 'progress', hotels, responseCount })
              })
                .then(({ hotels, responseCount, truncated }) => {
                  send({
                    type: 'complete',
                    hotelCount: hotels.length,
                    responseCount,
                    truncated,
                  })
                })
                .catch((error: unknown) => {
                  send({
                    type: 'error',
                    error: error instanceof Error ? error.message : 'Hopper search failed.',
                  })
                })
                .finally(() => controller.close())
            },
          })

          return new Response(stream, {
            headers: {
              'content-type': 'application/x-ndjson; charset=utf-8',
              'cache-control': 'no-store',
            },
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Hopper search failed.'
          return Response.json({ error: message }, { status: 400 })
        }
      },
    },
  },
})
