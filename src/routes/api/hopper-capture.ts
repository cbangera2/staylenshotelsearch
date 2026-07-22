import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import {
  parseHopperInitialRequest,
  parseHopperSearchResponse,
} from '../../integrations/hopper'
import {
  readHopperCapture,
  storeHopperCapture,
} from '../../server/hopper-capture-store'

const bridgeBodySchema = z.object({
  requestBody: z.string(),
  response: z.unknown(),
})

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type,x-staylens-bridge',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
}

function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, {
    ...init,
    headers: { ...corsHeaders, ...init?.headers },
  })
}

export const Route = createFileRoute('/api/hopper-capture')({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: corsHeaders }),
      GET: async ({ request }) => {
        const capture = readHopperCapture()
        const after = Number(new URL(request.url).searchParams.get('after') ?? 0)

        if (!capture || capture.capturedAt <= after) {
          return json({ capture: null })
        }

        return json({ capture })
      },
      POST: async ({ request }) => {
        if (request.headers.get('x-staylens-bridge') !== '1') {
          return json({ error: 'Bridge header required' }, { status: 403 })
        }

        try {
          const bridgeBody = bridgeBodySchema.parse(await request.json())
          const requestPayload = JSON.parse(bridgeBody.requestBody) as unknown
          let query
          try {
            query = parseHopperInitialRequest(requestPayload)
          } catch {
            query = readHopperCapture()?.query
            if (!query) throw new Error('Follow-up page arrived before the initial search')
          }
          const page = parseHopperSearchResponse(bridgeBody.response, query)
          const capture = storeHopperCapture({
            capturedAt: Date.now(),
            query,
            page,
          })

          return json({ accepted: true, hotelCount: capture.page.hotels.length })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Invalid capture'
          return json({ error: message }, { status: 400 })
        }
      },
    },
  },
})
