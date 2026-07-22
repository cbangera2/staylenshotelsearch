import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { chromium, type BrowserContext } from 'playwright-core'

import type { HotelOffer } from '../domain/hotel'
import {
  buildHopperSearchUrl,
  parseHopperSearchResponse,
  type HopperSearchQuery,
} from '../integrations/hopper'

type BrowserState = {
  contextPromise?: Promise<BrowserContext>
}

const globalBrowserState = globalThis as typeof globalThis & {
  __staylensBrowserState?: BrowserState
}

const browserState = (globalBrowserState.__staylensBrowserState ??= {})

function findChromeExecutable() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]

  const executable = candidates.find(existsSync)
  if (!executable) {
    throw new Error('Google Chrome or Chromium is required for local Hopper searches.')
  }
  return executable
}

async function getBrowserContext() {
  if (browserState.contextPromise) {
    const previousContext = browserState.contextPromise
    browserState.contextPromise = undefined
    await previousContext.then((context) => context.close()).catch(() => {})
  }

  const profilePath = path.resolve('data/chrome-profile')
  await mkdir(profilePath, { recursive: true })
  browserState.contextPromise = chromium.launchPersistentContext(profilePath, {
    executablePath: findChromeExecutable(),
    headless: true,
    viewport: { width: 1320, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check'],
  })
  browserState.contextPromise.catch(() => {
    browserState.contextPromise = undefined
  })

  return browserState.contextPromise
}

export type HopperSearchProgress = {
  hotels: HotelOffer[]
  responseCount: number
}

export async function searchHopperInBrowser(
  query: HopperSearchQuery,
  onProgress?: (progress: HopperSearchProgress) => void | Promise<void>,
) {
  const context = await getBrowserContext()
  const page = await context.newPage()
  const hotels = new Map<string, HotelOffer>()
  let resolveInitialExchange:
    | ((exchange: {
        endpoint: string
        headers: Record<string, string>
        requestBody: Record<string, unknown>
        responseBody: unknown
      }) => void)
    | undefined
  const initialExchange = new Promise<{
    endpoint: string
    headers: Record<string, string>
    requestBody: Record<string, unknown>
    responseBody: unknown
  }>((resolve) => {
    resolveInitialExchange = resolve
  })

  page.on('response', async (response) => {
    if (
      !response.url().includes('/commerce-api/v1/stays/lodgings') ||
      !response.ok()
    ) {
      return
    }

    try {
      const request = response.request()
      const requestBody = request.postDataJSON() as Record<string, unknown>
      if (requestBody.LodgingsRequest !== 'InitialLodgingsSearch') return

      resolveInitialExchange?.({
        endpoint: response.url(),
        headers: request.headers(),
        requestBody,
        responseBody: (await response.json()) as unknown,
      })
      resolveInitialExchange = undefined
    } catch {
      // Ignore unrelated or transitional response shapes and keep listening.
    }
  })

  try {
    await page.goto(buildHopperSearchUrl(query), {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    })

    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const exchange = await Promise.race([
      initialExchange,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error('Hopper did not return lodging results within 45 seconds.')),
          45_000,
        )
      }),
    ]).finally(() => clearTimeout(timeoutId))

    const initialPage = parseHopperSearchResponse(exchange.responseBody, query)
    for (const hotel of initialPage.hotels) hotels.set(hotel.id, hotel)
    let responseCount = 1
    await onProgress?.({ hotels: initialPage.hotels, responseCount })

    const allowedHeaders = [
      'accept',
      'content-type',
      'browser-session-id',
      'x-hopper-client-id',
    ]
    const headers = Object.fromEntries(
      allowedHeaders.flatMap((name) =>
        exchange.headers[name] ? [[name, exchange.headers[name]]] : [],
      ),
    )
    const seenTokens = new Set<string>()
    let nextPageToken = initialPage.nextPageToken
    let followUpCount = 0
    while (
      nextPageToken &&
      !seenTokens.has(nextPageToken) &&
      followUpCount < 250
    ) {
      seenTokens.add(nextPageToken)
      const payload = await page.evaluate(
        async ({ endpoint, headers, initialBody, nextPageToken }) => {
          const response = await fetch(endpoint, {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({
              LodgingsRequest: 'FollowUpLodgingsSearch',
              htsAdvertisingId: initialBody.htsAdvertisingId,
              pageViewId: initialBody.pageViewId,
              nextPageToken,
            }),
          })
          if (!response.ok) {
            throw new Error(`Hopper pagination failed with HTTP ${response.status}.`)
          }

          return (await response.json()) as unknown
        },
        {
          endpoint: exchange.endpoint,
          headers,
          initialBody: exchange.requestBody,
          nextPageToken,
        },
      )
      const result = parseHopperSearchResponse(payload, query)
      for (const hotel of result.hotels) hotels.set(hotel.id, hotel)
      followUpCount += 1
      responseCount += 1
      nextPageToken = result.nextPageToken
      await onProgress?.({ hotels: result.hotels, responseCount })
    }

    return {
      hotels: [...hotels.values()],
      responseCount,
      truncated: followUpCount === 250,
    }
  } finally {
    await page.close().catch(() => {})
    await context.close().catch(() => {})
    browserState.contextPromise = undefined
  }
}
