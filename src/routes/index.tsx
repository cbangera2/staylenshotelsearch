import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'

import type { RankingWeights } from '../domain/hotel'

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

function Home() {
  const [weights, setWeights] = useState<RankingWeights>({
    quality: 40,
    popularity: 15,
    price: 25,
    location: 20,
  })
  const [connectorMessage, setConnectorMessage] = useState<string>()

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
              onSubmit={(event) => {
                event.preventDefault()
                setConnectorMessage(
                  'The search screen is ready. One local Hopper capture is still needed to map the private request contract before this button can fetch live results.',
                )
              }}
            >
              <label className="field destination-field">
                <span>Destination</span>
                <input name="destination" defaultValue="Rome, Italy" autoComplete="off" />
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
              <button className="primary-button" type="submit">
                Search Hopper <span aria-hidden="true">→</span>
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

            <div className="empty-state">
              <div className="empty-orbit" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div>
              <h3>Live results will land here.</h3>
              <p>
                After the one-time Hopper request mapping is complete, searches
                will run directly from this screen. No HAR upload belongs in the product.
              </p>
              <ol>
                <li><span>1</span> Fetch Hopper inventory</li>
                <li><span>2</span> Join Tripadvisor signals</li>
                <li><span>3</span> Rank for your itinerary</li>
              </ol>
            </div>
          </section>
        </div>

        <aside className="side-column">
          <section className="panel priorities-panel" aria-labelledby="priorities-heading">
            <p className="section-kicker">Ranking recipe</p>
            <h2 id="priorities-heading">What matters?</h2>
            <p className="aside-copy">Adjust the mix. Scores will recalculate instantly and remain explainable.</p>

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
            <span className="tip-label">How it will work</span>
            <p>Search once here. Staylens calls Hopper locally, enriches the hotels, and returns its own independent order.</p>
          </section>

          <section className="endpoint-card">
            <span className="tip-label">Connector status</span>
            <strong>Awaiting one research capture</strong>
            <code>HAR stays local and outside Git</code>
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
