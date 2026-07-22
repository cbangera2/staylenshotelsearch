import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import type { HotelOffer, RankingWeights } from '../domain/hotel'
import { rankHotels } from '../domain/ranking'
import {
  buildHopperSearchUrl,
  type HopperSearchQuery,
} from '../integrations/hopper'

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

function formatMoney(amount?: number, currency = 'USD') {
  if (amount === undefined) return 'Price unavailable'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

async function waitForHopperCapture(after: number) {
  for (let attempt = 0; attempt < 75; attempt += 1) {
    const response = await fetch(`/api/hopper-capture?after=${after}`)
    const data = (await response.json()) as {
      capture?: { page?: { hotels?: HotelOffer[] } } | null
    }
    const hotels = data.capture?.page?.hotels
    if (hotels?.length) return hotels
    await new Promise((resolve) => window.setTimeout(resolve, 800))
  }

  throw new Error(
    'No Hopper result arrived. Make sure the Staylens Hopper Bridge extension is loaded, then try again.',
  )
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
  const rankedHotels = useMemo(
    () => rankHotels(hotels, weights),
    [hotels, weights],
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
                const searchStartedAt = Date.now()
                const hopperWindow = window.open(
                  buildHopperSearchUrl(query),
                  '_blank',
                  'noopener,noreferrer',
                )
                if (!hopperWindow) {
                  setConnectorMessage('Your browser blocked the Hopper tab. Allow popups and try again.')
                  return
                }

                setHotels([])
                setIsSearching(true)
                setConnectorMessage('Hopper is searching in the new tab. Waiting for its first result page…')
                try {
                  const nextHotels = await waitForHopperCapture(searchStartedAt)
                  setHotels(nextHotels)
                  setConnectorMessage(
                    `Received ${nextHotels.length} hotels. More results are combined as Hopper loads additional pages.`,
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
                {isSearching ? 'Waiting for Hopper…' : 'Search Hopper'} <span aria-hidden="true">→</span>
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
            </div>

            {rankedHotels.length === 0 ? (
              <div className="empty-state">
                <div className="empty-orbit" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div>
                <h3>Live results will land here.</h3>
                <p>Staylens opens Hopper, observes its lodging response through the local browser bridge, and ranks the normalized results here.</p>
                <ol>
                  <li><span>1</span> Fetch Hopper inventory</li>
                  <li><span>2</span> Use Tripadvisor signals</li>
                  <li><span>3</span> Rank for your itinerary</li>
                </ol>
              </div>
            ) : (
              <div className="hotel-list">
                {rankedHotels.slice(0, 30).map((hotel) => (
                  <article className="hotel-row" key={hotel.id}>
                    <div className="rank-number">{String(hotel.rank).padStart(2, '0')}</div>
                    <div className="hotel-main">
                      <h3>{hotel.name}</h3>
                      <p>{hotel.reasons.join(' · ')}</p>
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
            <p>Search once here. Hopper loads in your normal browser session and the local bridge returns only normalized hotel data.</p>
          </section>

          <section className="endpoint-card">
            <span className="tip-label">Connector status</span>
            <strong>Browser bridge ready to install</strong>
            <code>extension/ · no HAR upload</code>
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
