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
  if (!browserState.contextPromise) {
    const profilePath = path.resolve('data/chrome-profile')
    await mkdir(profilePath, { recursive: true })
    browserState.contextPromise = chromium.launchPersistentContext(profilePath, {
      executablePath: findChromeExecutable(),
      headless: false,
      viewport: { width: 1320, height: 900 },
      args: ['--no-first-run', '--no-default-browser-check'],
    })
    browserState.contextPromise.catch(() => {
      browserState.contextPromise = undefined
    })
  }

  return browserState.contextPromise
}

export async function searchHopperInBrowser(query: HopperSearchQuery) {
  const context = await getBrowserContext()
  const page = await context.newPage()
  const hotels = new Map<string, HotelOffer>()
  let responseCount = 0
  let resolveFirstResponse: (() => void) | undefined
  const firstResponse = new Promise<void>((resolve) => {
    resolveFirstResponse = resolve
  })

  page.on('response', async (response) => {
    if (
      !response.url().includes('/commerce-api/v1/stays/lodgings') ||
      !response.ok()
    ) {
      return
    }

    try {
      const payload = (await response.json()) as unknown
      const result = parseHopperSearchResponse(payload, query)
      for (const hotel of result.hotels) hotels.set(hotel.id, hotel)
      responseCount += 1
      resolveFirstResponse?.()
      resolveFirstResponse = undefined
    } catch {
      // Ignore unrelated or transitional response shapes and keep listening.
    }
  })

  try {
    await page.goto(buildHopperSearchUrl(query), {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    })

    await Promise.race([
      firstResponse,
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Hopper did not return lodging results within 45 seconds.')),
          45_000,
        ),
      ),
    ])

    let unchangedPasses = 0
    let previousCount = hotels.size
    for (let pass = 0; pass < 10 && unchangedPasses < 3; pass += 1) {
      await page.mouse.wheel(0, 2_400)
      await page.waitForTimeout(900)
      if (hotels.size === previousCount) unchangedPasses += 1
      else unchangedPasses = 0
      previousCount = hotels.size
    }

    return {
      hotels: [...hotels.values()],
      responseCount,
    }
  } finally {
    await page.close().catch(() => {})
  }
}

