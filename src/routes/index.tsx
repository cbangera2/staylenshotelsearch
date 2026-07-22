import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import type { HotelOffer, RankingWeights } from '../domain/hotel'
import { rankHotels } from '../domain/ranking'
import type { HopperSearchQuery } from '../integrations/hopper'

export const Route = createFileRoute('/')({ component: Home })

const weightOptions: Array<{
  key: keyof RankingWeights
  label: string
  hint: string
}> = [
  { key: 'quality', label: 'Review quality', hint: 'Confidence-adjusted rating' },
  { key: 'popularity', label: 'Popularity', hint: 'Review volume, logarithmically' },
  { key: 'price', label: 'Price', hint: 'Whole-stay value' },
  { key: 'location', label: 'Trip location', hint: 'Travel time to your places' },
]

type HotelFilters = {
  maxTotalPrice?: number
  minTripadvisorRating?: number
  minReviewCount?: number
  minStars?: number
  freeCancellation: boolean
  freeWifi: boolean
  breakfast: boolean
}

const emptyFilters: HotelFilters = {
  freeCancellation: false,
  freeWifi: false,
  breakfast: false,
}

function formatMoney(amount?: number, currency = 'USD') {
  if (amount === undefined) return 'Price unavailable'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

type HopperStreamEvent =
  | { type: 'progress'; hotels: HotelOffer[]; responseCount: number }
  | {
      type: 'complete'
      hotelCount: number
      responseCount: number
      truncated: boolean
    }
  | { type: 'error'; error: string }

async function streamHopperSearch(
  query: HopperSearchQuery,
  onProgress: (hotels: HotelOffer[], responseCount: number) => void,
) {
  const response = await fetch('/api/hopper-search', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(query),
  })
  if (!response.ok || !response.body) {
    const result = (await response.json().catch(() => null)) as
      | { error?: string }
      | null
    throw new Error(result?.error ?? 'Hopper search failed.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let completion:
    | Extract<HopperStreamEvent, { type: 'complete' }>
    | undefined

  while (true) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const line of lines) {
      if (!line) continue
      const event = JSON.parse(line) as HopperStreamEvent
      if (event.type === 'progress') {
        onProgress(event.hotels, event.responseCount)
      } else if (event.type === 'error') {
        throw new Error(event.error)
      } else {
        completion = event
      }
    }
    if (done) break
  }

  if (!completion) throw new Error('Hopper search ended before completion.')
  return completion
}

function Home() {
  const [weights, setWeights] = useState<RankingWeights>({
    quality: 40,
    popularity: 15,
    price: 25,
    location: 20,
  })
  const [connectorMessage, setConnectorMessage] = useState<string>()
  const [hotels, setHotels] = useState<HotelOffer[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [filters, setFilters] = useState<HotelFilters>(emptyFilters)
  const filteredHotels = useMemo(
    () =>
      hotels.filter((hotel) => {
        if (
          filters.maxTotalPrice !== undefined &&
          (hotel.totalPrice?.amount === undefined ||
            hotel.totalPrice.amount > filters.maxTotalPrice)
        ) return false
        if (
          filters.minTripadvisorRating !== undefined &&
          (hotel.tripadvisor?.rating === undefined ||
            hotel.tripadvisor.rating < filters.minTripadvisorRating)
        ) return false
        if (
          filters.minReviewCount !== undefined &&
          (hotel.tripadvisor?.reviewCount === undefined ||
            hotel.tripadvisor.reviewCount < filters.minReviewCount)
        ) return false
        if (
          filters.minStars !== undefined &&
          (hotel.starRating === undefined || hotel.starRating < filters.minStars)
        ) return false
        if (filters.freeCancellation && !hotel.freeCancellation) return false
        if (filters.freeWifi && !hotel.amenities?.includes('freeWifi')) return false
        if (filters.breakfast && hotel.mealPlan !== 'breakfast') return false
        return true
      }),
    [hotels, filters],
  )
  const rankedHotels = useMemo(
    () => rankHotels(filteredHotels, weights),
    [filteredHotels, weights],
  )

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Staylens home">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span>Staylens</span>
        </a>
        <div className="local-badge">
          <span className="status-dot" /> Local only
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow">Personal hotel intelligence</div>
        <h1>Search hotels.<br />Rank for <em>your</em> trip.</h1>
        <p className="hero-copy">
          Staylens searches Hopper in the background, removes the noise, and
          ranks hotels by trusted reviews, honest total price, and the places
          you actually plan to visit.
        </p>
      </section>

      <section className="workspace">
        <div className="main-column">
          <section className="panel import-panel" aria-labelledby="search-heading">
            <div className="step-number">01</div>
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Start with the stay</p>
                <h2 id="search-heading">Where are you going?</h2>
              </div>
              <span className="privacy-note">Direct Hopper search</span>
            </div>

            <form
              className="hotel-search-form"
              onSubmit={async (event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                const query: HopperSearchQuery = {
                  locationLabel: String(form.get('destination')),
                  placeId: 'ChIJu46S-ZZhLxMROG5lkwZ3D7k',
                  checkIn: String(form.get('checkIn')),
                  checkOut: String(form.get('checkOut')),
                  adults: Number(form.get('adults')),
                  rooms: Number(form.get('rooms')),
                }
                setHotels([])
                setIsSearching(true)
                setConnectorMessage('Opening local Chrome and requesting the first Hopper page…')
                try {
                  const result = await streamHopperSearch(
                    query,
                    (nextHotels, responseCount) => {
                      setHotels((current) => {
                        const merged = new Map(current.map((hotel) => [hotel.id, hotel]))
                        for (const hotel of nextHotels) merged.set(hotel.id, hotel)
                        return [...merged.values()]
                      })
                      setConnectorMessage(
                        `Loading Hopper page ${responseCount}… Results are ready to explore below.`,
                      )
                    },
                  )
                  setConnectorMessage(
                    `Complete: ${result.hotelCount} hotels from ${result.responseCount} Hopper pages${result.truncated ? ' (safety limit reached)' : ''}.`,
                  )
                } catch (error) {
                  setConnectorMessage(
                    error instanceof Error ? error.message : 'The browser bridge did not respond.',
                  )
                } finally {
                  setIsSearching(false)
                }
              }}
            >
              <label className="field destination-field">
                <span>Destination</span>
                <input name="destination" defaultValue="Rome, Italy" readOnly />
              </label>
              <label className="field">
                <span>Check in</span>
                <input name="checkIn" type="date" defaultValue="2026-08-18" />
              </label>
              <label className="field">
                <span>Check out</span>
                <input name="checkOut" type="date" defaultValue="2026-08-19" />
              </label>
              <label className="field compact-field">
                <span>Adults</span>
                <input name="adults" type="number" min="1" max="12" defaultValue="2" />
              </label>
              <label className="field compact-field">
                <span>Rooms</span>
                <input name="rooms" type="number" min="1" max="8" defaultValue="1" />
              </label>
              <button className="primary-button" type="submit" disabled={isSearching}>
                {isSearching ? 'Loading Hopper pages…' : 'Search Hopper'} <span aria-hidden="true">→</span>
              </button>
            </form>
            {connectorMessage && (
              <p className="connector-message" role="status">{connectorMessage}</p>
            )}
          </section>

          <section className="panel results-panel" aria-labelledby="results-heading">
            <div className="step-number">02</div>
            <div className="panel-heading results-heading-row">
              <div>
                <p className="section-kicker">The useful shortlist</p>
                <h2 id="results-heading">Ranked for this trip</h2>
              </div>
              {hotels.length > 0 && (
                <span className="result-count">
                  {rankedHotels.length} of {hotels.length}
                </span>
              )}
            </div>

            {hotels.length === 0 ? (
              <div className="empty-state">
                <div className="empty-orbit" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div>
                <h3>Live results will land here.</h3>
                <p>Staylens opens a dedicated local Chrome window, observes Hopper’s lodging response, and ranks the normalized results here.</p>
                <ol>
                  <li><span>1</span> Fetch Hopper inventory</li>
                  <li><span>2</span> Use Tripadvisor signals</li>
                  <li><span>3</span> Rank for your itinerary</li>
                </ol>
              </div>
            ) : rankedHotels.length === 0 ? (
              <div className="empty-state filtered-empty">
                <h3>No hotels match those filters.</h3>
                <p>Relax one of the hard filters; the full Hopper result set is still loaded.</p>
              </div>
            ) : (
              <div className="hotel-list">
                {rankedHotels.map((hotel) => (
                  <article className="hotel-row" key={hotel.id}>
                    <div className="rank-number">{String(hotel.rank).padStart(2, '0')}</div>
                    <div className="hotel-main">
                      <h3>{hotel.name}</h3>
                      <p>{hotel.reasons.join(' · ')}</p>
                      <span className="hotel-metadata">
                        {[
                          hotel.starRating ? `${hotel.starRating} star` : undefined,
                          hotel.propertyType,
                          hotel.freeCancellation ? 'free cancellation' : undefined,
                          hotel.amenities?.includes('freeWifi') ? 'free Wi-Fi' : undefined,
                          hotel.mealPlan === 'breakfast' ? 'breakfast' : undefined,
                        ].filter(Boolean).join(' · ')}
                      </span>
                      {hotel.tripadvisor && (
                        <span className="source-url">
                          Tripadvisor {hotel.tripadvisor.rating.toFixed(1)} · {hotel.tripadvisor.reviewCount.toLocaleString()} reviews
                        </span>
                      )}
                    </div>
                    <div className="hotel-score">
                      <strong>{hotel.score}</strong>
                      <span>match</span>
                    </div>
                    <div className="hotel-price">
                      <strong>{formatMoney(hotel.totalPrice?.amount, hotel.totalPrice?.currency)}</strong>
                      <span>{hotel.totalPrice ? 'captured total' : 'inspect source'}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="side-column">
          <section className="panel filters-panel" aria-labelledby="filters-heading">
            <p className="section-kicker">Hard filters</p>
            <h2 id="filters-heading">Only show…</h2>
            <div className="filter-grid">
              <label className="field">
                <span>Max stay price</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={filters.maxTotalPrice ?? ''}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    maxTotalPrice: event.target.value ? Number(event.target.value) : undefined,
                  }))}
                />
              </label>
              <label className="field">
                <span>Min Tripadvisor</span>
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  placeholder="Any"
                  value={filters.minTripadvisorRating ?? ''}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    minTripadvisorRating: event.target.value ? Number(event.target.value) : undefined,
                  }))}
                />
              </label>
              <label className="field">
                <span>Min review count</span>
                <input
                  type="number"
                  min="0"
                  placeholder="Any"
                  value={filters.minReviewCount ?? ''}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    minReviewCount: event.target.value ? Number(event.target.value) : undefined,
                  }))}
                />
              </label>
              <label className="field">
                <span>Min stars</span>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  placeholder="Any"
                  value={filters.minStars ?? ''}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    minStars: event.target.value ? Number(event.target.value) : undefined,
                  }))}
                />
              </label>
            </div>
            <div className="checkbox-list">
              {([
                ['freeCancellation', 'Free cancellation'],
                ['freeWifi', 'Free Wi-Fi'],
                ['breakfast', 'Breakfast included'],
              ] as const).map(([key, label]) => (
                <label className="checkbox-filter" key={key}>
                  <input
                    type="checkbox"
                    checked={filters[key]}
                    onChange={(event) => setFilters((current) => ({
                      ...current,
                      [key]: event.target.checked,
                    }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <button className="filter-reset" type="button" onClick={() => setFilters(emptyFilters)}>
              Clear filters
            </button>
          </section>

          <section className="panel priorities-panel" aria-labelledby="priorities-heading">
            <p className="section-kicker">Ranking recipe</p>
            <h2 id="priorities-heading">What matters?</h2>
            <p className="aside-copy">Adjust the mix. Scores recalculate instantly and remain explainable.</p>

            <div className="weight-list">
              {weightOptions.map((option) => (
                <label className="weight-control" key={option.key}>
                  <span className="weight-heading">
                    <span>
                      <strong>{option.label}</strong>
                      <small>{option.hint}</small>
                    </span>
                    <output>{weights[option.key]}%</output>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={weights[option.key]}
                    onChange={(event) =>
                      setWeights((current) => ({
                        ...current,
                        [option.key]: Number(event.target.value),
                      }))
                    }
                  />
                </label>
              ))}
            </div>
            <button
              className="text-button"
              type="button"
              onClick={() => setWeights({ quality: 40, popularity: 15, price: 25, location: 20 })}
            >
              Reset balanced recipe
            </button>
          </section>

          <section className="tip-card">
            <span className="tip-label">How it works</span>
            <p>Search once here. Staylens controls a dedicated local Chrome profile and returns only normalized hotel data.</p>
          </section>

          <section className="endpoint-card">
            <span className="tip-label">Connector status</span>
            <strong>No extension required</strong>
            <code>local Chrome · no HAR upload</code>
          </section>
        </aside>
      </section>

      <footer>
        <span>Staylens · built for one traveler</span>
        <span>Local data · independent ranking · no sponsored results</span>
      </footer>
    </main>
  )
}
