import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useRef, useState } from 'react'

import type { HarAnalysis } from '../domain/har'
import { parseHarText } from '../domain/har'
import type { RankingWeights } from '../domain/hotel'
import { rankHotels } from '../domain/ranking'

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
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString()}`
  }
}

function compactUrl(value: string) {
  try {
    const url = new URL(value)
    return `${url.hostname}${url.pathname}`
  } catch {
    return value
  }
}

function Home() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [analysis, setAnalysis] = useState<HarAnalysis>()
  const [fileName, setFileName] = useState<string>()
  const [status, setStatus] = useState<string>()
  const [isDragging, setIsDragging] = useState(false)
  const [weights, setWeights] = useState<RankingWeights>({
    quality: 40,
    popularity: 15,
    price: 25,
    location: 20,
  })

  const rankedHotels = useMemo(
    () => rankHotels(analysis?.hotels ?? [], weights),
    [analysis, weights],
  )

  async function importHar(file?: File) {
    if (!file) return
    setStatus('Reading the local capture…')
    setFileName(file.name)

    try {
      const nextAnalysis = parseHarText(await file.text())
      setAnalysis(nextAnalysis)
      setStatus(undefined)
    } catch (error) {
      setAnalysis(undefined)
      setStatus(error instanceof Error ? error.message : 'Could not read this HAR file.')
    }
  }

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
        <h1>Search Hopper.<br />Rank for <em>your</em> trip.</h1>
        <p className="hero-copy">
          Bring the inventory. Staylens removes the noise and ranks hotels by
          trusted reviews, honest total price, and the places you actually plan to visit.
        </p>

        <div className="search-context" aria-label="Current example search">
          <div>
            <span className="context-label">Destination</span>
            <strong>Rome, Italy</strong>
          </div>
          <div>
            <span className="context-label">Dates</span>
            <strong>Aug 18–19, 2026</strong>
          </div>
          <div>
            <span className="context-label">Travelers</span>
            <strong>2 guests · 1 room</strong>
          </div>
        </div>
      </section>

      <section className="workspace">
        <div className="main-column">
          <section className="panel import-panel" aria-labelledby="import-heading">
            <div className="step-number">01</div>
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Bring your search</p>
                <h2 id="import-heading">Import a Hopper capture</h2>
              </div>
              <span className="privacy-note">Never leaves this device</span>
            </div>

            <button
              className={`drop-zone${isDragging ? ' is-dragging' : ''}`}
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragEnter={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setIsDragging(false)
                void importHar(event.dataTransfer.files[0])
              }}
            >
              <span className="upload-glyph" aria-hidden="true">↥</span>
              <span className="drop-title">
                {fileName ?? 'Drop your .har file here'}
              </span>
              <span className="drop-copy">
                {analysis
                  ? `${analysis.entryCount.toLocaleString()} requests inspected · ${analysis.hotels.length.toLocaleString()} hotel candidates found`
                  : 'or choose a file · raw captures are ignored by Git'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              className="visually-hidden"
              type="file"
              accept=".har,application/json"
              onChange={(event) => void importHar(event.target.files?.[0])}
            />
            {status && <p className="import-message" role="status">{status}</p>}

            {analysis && (
              <div className="capture-summary">
                <div>
                  <strong>{analysis.jsonResponseCount}</strong>
                  <span>JSON responses</span>
                </div>
                <div>
                  <strong>{analysis.candidateEntries.length}</strong>
                  <span>candidate endpoints</span>
                </div>
                <div>
                  <strong>{analysis.hotels.length}</strong>
                  <span>unique candidates</span>
                </div>
              </div>
            )}
          </section>

          <section className="panel results-panel" aria-labelledby="results-heading">
            <div className="step-number">02</div>
            <div className="panel-heading results-heading-row">
              <div>
                <p className="section-kicker">The useful shortlist</p>
                <h2 id="results-heading">Ranked for this trip</h2>
              </div>
              {rankedHotels.length > 0 && (
                <span className="result-count">{rankedHotels.length} hotels</span>
              )}
            </div>

            {rankedHotels.length === 0 ? (
              <div className="empty-state">
                <div className="empty-orbit" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div>
                <h3>Your honest shortlist starts here.</h3>
                <p>Import a capture and we’ll identify likely hotel records, normalize prices, and score the first results.</p>
                <ol>
                  <li><span>1</span> Inspect network responses</li>
                  <li><span>2</span> Find and normalize properties</li>
                  <li><span>3</span> Explain every ranking</li>
                </ol>
              </div>
            ) : (
              <div className="hotel-list">
                {rankedHotels.slice(0, 20).map((hotel) => (
                  <article className="hotel-row" key={`${hotel.id}-${hotel.name}`}>
                    <div className="rank-number">{String(hotel.rank).padStart(2, '0')}</div>
                    <div className="hotel-main">
                      <h3>{hotel.name}</h3>
                      <p>{hotel.reasons.join(' · ')}</p>
                      <span className="source-url">{hotel.sourceUrl ? compactUrl(hotel.sourceUrl) : 'Hopper capture'}</span>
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
            <p className="aside-copy">Adjust the mix. Scores recalculate instantly and always remain explainable.</p>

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
            <span className="tip-label">Capture tip</span>
            <p>In Hopper, start recording before the result page loads and scroll until more hotels stop appearing.</p>
          </section>

          {analysis?.candidateEntries[0] && (
            <section className="endpoint-card">
              <span className="tip-label">Best endpoint lead</span>
              <strong>{analysis.candidateEntries[0].candidateCount} candidates</strong>
              <code>{compactUrl(analysis.candidateEntries[0].url)}</code>
            </section>
          )}
        </aside>
      </section>

      <footer>
        <span>Staylens · built for one traveler</span>
        <span>Local data · independent ranking · no sponsored results</span>
      </footer>
    </main>
  )
}
