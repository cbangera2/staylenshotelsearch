import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { SearchCombobox, type SearchOption } from '../components/search-combobox'
import {
  amenityFilterDefinitions,
  emptyHotelFilters,
  filterHotels,
  hotelMatchesAmenity,
  paginateHotels,
  type AmenityFilterKey,
} from '../domain/filtering'
import { HotelMap } from '../components/hotel-map'
import type { DestinationOption } from '../domain/destination'
import type { HotelOffer, RankingWeights } from '../domain/hotel'
import { addItineraryDistances } from '../domain/itinerary'
import type { ItineraryPlace } from '../domain/place'
import { createRandomStaySearch } from '../domain/random-search'
import { rankHotels } from '../domain/ranking'
import type { HopperSearchQuery } from '../integrations/hopper'

export const Route = createFileRoute('/')({ component: Home })

const defaultDestination: DestinationOption = {
  placeId: 'ChIJu46S-ZZhLxMROG5lkwZ3D7k',
  label: 'Rome',
  searchTerm: 'Rome, Metropolitan City of Rome Capital, Italy',
  subLabel: 'Italy (Metropolitan City of Rome Capital)',
  placeTypes: ['locality'],
}

async function searchDestinations(query: string, signal: AbortSignal) {
  const response = await fetch(`/api/destination-search?q=${encodeURIComponent(query)}`, { signal })
  const result = await response.json() as {
    destinations?: DestinationOption[]
    error?: string
  }
  if (!response.ok) throw new Error(result.error ?? 'Destination search failed.')
  return (result.destinations ?? []).map((destination): SearchOption<DestinationOption> => ({
    key: destination.placeId,
    label: destination.label,
    description: destination.subLabel ?? destination.searchTerm,
    value: destination,
  }))
}

const weightOptions: Array<{
  key: keyof RankingWeights
  label: string
  hint: string
}> = [
  { key: 'quality', label: 'Review quality', hint: 'Confidence-adjusted rating' },
  { key: 'popularity', label: 'Popularity', hint: 'Review volume, logarithmically' },
  { key: 'price', label: 'Price', hint: 'Whole-stay value' },
  { key: 'location', label: 'Trip location', hint: 'Average distance to your places' },
]

function formatMoney(amount?: number, currency = 'USD') {
  if (amount === undefined) return 'Price unavailable'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount)
}

function getPaginationItems(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])
  const sortedPages = [...pages]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b)
  const items: Array<number | 'ellipsis'> = []
  sortedPages.forEach((page, index) => {
    if (index > 0 && page - sortedPages[index - 1] > 1) items.push('ellipsis')
    items.push(page)
  })
  return items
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
  const searchFormRef = useRef<HTMLFormElement>(null)
  const [weights, setWeights] = useState<RankingWeights>({
    quality: 40,
    popularity: 15,
    price: 85,
    location: 20,
  })
  const [connectorMessage, setConnectorMessage] = useState<string>()
  const [hotels, setHotels] = useState<HotelOffer[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [maxHopperPages, setMaxHopperPages] = useState(25)
  const [focusedHotelId, setFocusedHotelId] = useState<string>()
  const [mapFocusRequestId, setMapFocusRequestId] = useState(0)
  const [destination, setDestination] = useState<DestinationOption | undefined>(defaultDestination)
  const [destinationQuery, setDestinationQuery] = useState(defaultDestination.searchTerm)
  const [filters, setFilters] = useState(() => ({
    ...emptyHotelFilters,
    amenities: [...emptyHotelFilters.amenities],
    starRatings: [...emptyHotelFilters.starRatings],
  }))
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [rankingExpanded, setRankingExpanded] = useState(false)
  const [itineraryPlaces, setItineraryPlaces] = useState<ItineraryPlace[]>([])
  const [placeQuery, setPlaceQuery] = useState('')
  const [placeMessage, setPlaceMessage] = useState<string>()
  const searchPlaces = useCallback(async (query: string, signal: AbortSignal) => {
    const params = new URLSearchParams({
      q: query,
      destination: destination?.searchTerm ?? destinationQuery,
    })
    const response = await fetch(`/api/geocode?${params.toString()}`, { signal })
    const result = await response.json() as {
      places?: ItineraryPlace[]
      error?: string
    }
    if (!response.ok) throw new Error(result.error ?? 'Place search failed.')
    return (result.places ?? []).map((place): SearchOption<ItineraryPlace> => {
      const [label, ...rest] = place.label.split(',').map((part) => part.trim())
      return {
        key: place.id,
        label,
        description: rest.join(', '),
        value: place,
      }
    })
  }, [destination?.searchTerm, destinationQuery])
  const hotelsWithItinerary = useMemo(
    () => addItineraryDistances(hotels, itineraryPlaces),
    [hotels, itineraryPlaces],
  )
  const filteredHotels = useMemo(
    () => filterHotels(hotelsWithItinerary, filters),
    [hotelsWithItinerary, filters],
  )
  const hasItineraryData = hotelsWithItinerary.some(
    ({ itineraryMinutes, itineraryDistanceKm }) =>
      itineraryMinutes !== undefined || itineraryDistanceKm !== undefined,
  )
  const effectiveWeights = useMemo(
    () => ({ ...weights, location: hasItineraryData ? weights.location : 0 }),
    [weights, hasItineraryData],
  )
  const rankedHotels = useMemo(
    () => rankHotels(filteredHotels, effectiveWeights),
    [filteredHotels, effectiveWeights],
  )
  const pagination = useMemo(
    () => paginateHotels(rankedHotels, currentPage, pageSize),
    [rankedHotels, currentPage, pageSize],
  )
  const propertyTypes = useMemo(
    () => [...new Set(hotels.map(({ propertyType }) => propertyType).filter(Boolean))].sort(),
    [hotels],
  ) as string[]
  const amenityCounts = useMemo(
    () => Object.fromEntries(
      amenityFilterDefinitions.map(({ key }) => [
        key,
        hotels.filter((hotel) => hotelMatchesAmenity(hotel, key)).length,
      ]),
    ) as Record<AmenityFilterKey, number>,
    [hotels],
  )
  const starCounts = useMemo(
    () => Object.fromEntries(
      [5, 4, 3, 2, 1].map((rating) => [
        rating,
        hotels.filter(({ starRating }) =>
          starRating !== undefined && Math.round(starRating) === rating,
        ).length,
      ]),
    ) as Record<number, number>,
    [hotels],
  )
  const activeFilterCount = [
    filters.maxTotalPrice,
    filters.minTripadvisorRating,
    filters.minReviewCount,
    filters.propertyType,
    filters.freeCancellation || undefined,
    filters.payAtCheckIn || undefined,
    filters.breakfast || undefined,
    ...filters.starRatings,
    ...filters.amenities,
  ].filter((value) => value !== undefined && value !== '').length

  useEffect(() => {
    setCurrentPage(1)
  }, [filters, pageSize])

  useEffect(() => {
    if (currentPage !== pagination.page) setCurrentPage(pagination.page)
  }, [currentPage, pagination.page])

  const changePage = (page: number) => {
    setCurrentPage(page)
    document.getElementById('results-heading')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Staylens home">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span>Staylens</span>
        </a>
        <details className="settings-menu">
          <summary aria-label="Open settings">
            <span aria-hidden="true">⚙</span> Settings
          </summary>
          <div className="settings-popover">
            <p className="section-kicker">Search settings</p>
            <label className="field">
              <span>Hopper pages per search</span>
              <input
                type="number"
                min="1"
                max="250"
                value={maxHopperPages}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  if (Number.isFinite(value)) {
                    setMaxHopperPages(Math.min(250, Math.max(1, value)))
                  }
                }}
              />
            </label>
            <small>One page is one inventory request. More pages find more hotels but take longer.</small>
          </div>
        </details>
      </header>

      <section className="hero">
        <div className="eyebrow">Personal hotel intelligence</div>
        <h1>
          <span>Search hotels.</span>
          <span className="hero-rank">Rank for <em>your</em> trip.</span>
        </h1>
        <p className="hero-copy">
          Staylens searches Hopper in the background, removes the noise, and
          ranks hotels by trusted reviews, honest total price, and the useful
          filters Hopper leaves buried.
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
              ref={searchFormRef}
              className="hotel-search-form"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!destination) {
                  setConnectorMessage('Choose a destination from the search suggestions first.')
                  return
                }
                const form = new FormData(event.currentTarget)
                const query: HopperSearchQuery = {
                  locationLabel: destination.searchTerm,
                  placeId: destination.placeId,
                  checkIn: String(form.get('checkIn')),
                  checkOut: String(form.get('checkOut')),
                  adults: Number(form.get('adults')),
                  rooms: Number(form.get('rooms')),
                  maxPages: maxHopperPages,
                }
                setHotels([])
                setCurrentPage(1)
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
                        `Loading Hopper page ${responseCount} of up to ${query.maxPages}… Results are ready to explore below.`,
                      )
                    },
                  )
                  setConnectorMessage(
                    `Complete: ${result.hotelCount} hotels from ${result.responseCount} Hopper pages${result.truncated ? ' (your page limit was reached)' : ''}.`,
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
                <SearchCombobox
                  name="destination"
                  query={destinationQuery}
                  selectedKey={destination?.placeId}
                  placeholder="Search a city, region, or landmark…"
                  search={searchDestinations}
                  onQueryChange={(value) => {
                    setDestinationQuery(value)
                    if (value !== destination?.searchTerm) setDestination(undefined)
                  }}
                  onSelect={({ value }) => {
                    setDestination(value)
                    setDestinationQuery(value.searchTerm)
                    setHotels([])
                    setItineraryPlaces([])
                    setPlaceMessage(undefined)
                    setConnectorMessage(`${value.label} selected. Choose dates, then search Hopper.`)
                  }}
                />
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
              <div className="search-actions">
                <button className="primary-button" type="submit" disabled={isSearching}>
                  {isSearching ? 'Loading Hopper pages…' : 'Search Hopper'} <span aria-hidden="true">→</span>
                </button>
                <button
                  className="lucky-button"
                  type="button"
                  disabled={isSearching}
                  onClick={() => {
                    const form = searchFormRef.current
                    if (!form) return
                    const randomSearch = createRandomStaySearch()
                    const values: Record<string, string> = {
                      checkIn: randomSearch.checkIn,
                      checkOut: randomSearch.checkOut,
                      adults: String(randomSearch.adults),
                      rooms: String(randomSearch.rooms),
                    }
                    for (const [name, value] of Object.entries(values)) {
                      const input = form.elements.namedItem(name)
                      if (input instanceof HTMLInputElement) input.value = value
                    }
                    form.requestSubmit()
                  }}
                >
                  <span aria-hidden="true">✦</span> I’m feeling lucky
                </button>
              </div>
            </form>
            {connectorMessage && (
              <p className="connector-message" role="status">{connectorMessage}</p>
            )}
          </section>

          <section className="panel itinerary-panel" aria-labelledby="itinerary-heading">
            <div className="step-number">02</div>
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Build your trip</p>
                <h2 id="itinerary-heading">Places you’ll visit</h2>
              </div>
              <span className="privacy-note">Free OpenStreetMap lookup</span>
            </div>
            <p className="itinerary-copy">
              Add landmarks, neighborhoods, or stations. We’ll pin them on the map and favor hotels closer to your whole trip.
            </p>
            <div className="place-search-form">
              <label className="field">
                <span>Search near {destination?.label ?? 'your destination'}</span>
                <SearchCombobox
                  query={placeQuery}
                  placeholder="Museum, landmark, neighborhood, or station…"
                  search={searchPlaces}
                  onQueryChange={setPlaceQuery}
                  onSelect={({ value: place }) => {
                    if (itineraryPlaces.length >= 5) {
                      setPlaceMessage('Remove a place before adding another (five maximum).')
                      return
                    }
                    if (itineraryPlaces.some(({ id }) => id === place.id)) {
                      setPlaceMessage('That place is already in your trip.')
                      return
                    }
                    setItineraryPlaces((current) => [...current, place])
                    setPlaceQuery('')
                    setPlaceMessage(`${place.label.split(',')[0]} added. The map and ranking are updated.`)
                  }}
                />
              </label>
              <div className="place-search-guidance">
                <strong>Select the exact match</strong>
                <span>Results include the full address so similarly named places are easy to tell apart.</span>
              </div>
            </div>
            {placeMessage && <p className="place-message" role="status">{placeMessage}</p>}
            {itineraryPlaces.length > 0 && (
              <ol className="place-chips" aria-label="Places in your trip">
                {itineraryPlaces.map((place, index) => (
                  <li className="place-chip" key={place.id} title={place.label}>
                    <span className="place-number">{index + 1}</span>
                    <span className="place-name">{place.label.split(',')[0]}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${place.label}`}
                      onClick={() => {
                        setItineraryPlaces((current) => current.filter(({ id }) => id !== place.id))
                        setPlaceMessage(`${place.label.split(',')[0]} removed.`)
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <p className="osm-attribution">
              Place data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>. Current trip fit uses straight-line distance; transit routing comes next.
            </p>
          </section>

          <section className="panel results-panel" aria-labelledby="results-heading">
            <div className="step-number">03</div>
            <div className="panel-heading results-heading-row">
              <div>
                <p className="section-kicker">The useful shortlist</p>
                <h2 id="results-heading">Ranked for this trip</h2>
              </div>
              {hotels.length > 0 && (
                <span className="result-count">
                  {pagination.start}–{pagination.end} of {rankedHotels.length}
                </span>
              )}
            </div>

            {hotels.length === 0 ? (
              <div className="empty-state">
                <div className="empty-orbit" aria-hidden="true"><span>1</span><span>2</span><span>3</span></div>
                <h3>Live results will land here.</h3>
                <p>Staylens searches Hopper invisibly, streams every result page, and ranks the normalized hotels here.</p>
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
              <>
                <div className="results-toolbar">
                  <span>
                    {rankedHotels.length === hotels.length
                      ? `${hotels.length} ranked hotels`
                      : `${rankedHotels.length} matches from ${hotels.length} hotels`}
                  </span>
                  <label>
                    <span>Results per page</span>
                    <select
                      value={pageSize}
                      onChange={(event) => setPageSize(Number(event.target.value))}
                    >
                      <option value="25">25</option>
                      <option value="50">50</option>
                      <option value="100">100</option>
                    </select>
                  </label>
                </div>
                <div className="map-section" id="hotel-map-section">
                  <div className="map-heading">
                    <div>
                      <span>Map view</span>
                      <strong>{rankedHotels.length} filtered hotels</strong>
                    </div>
                    <p>
                      {itineraryPlaces.length > 0
                        ? `${itineraryPlaces.length} trip ${itineraryPlaces.length === 1 ? 'place' : 'places'} pinned`
                        : 'Add places above to compare location'}
                    </p>
                  </div>
                  <HotelMap
                    hotels={rankedHotels}
                    places={itineraryPlaces}
                    focusedHotelId={focusedHotelId}
                    focusRequestId={mapFocusRequestId}
                  />
                  <p className="map-help">Click a cluster to zoom in. Click a hotel dot for price, reviews, trip distance, and its Hopper page.</p>
                </div>
                <div className="hotel-list">
                {pagination.items.map((hotel) => (
                  <article className="hotel-row" key={hotel.id}>
                    <div className="rank-number">{String(hotel.rank).padStart(2, '0')}</div>
                    <div className="hotel-main">
                      <h3>
                        {hotel.sourceUrl ? (
                          <a href={hotel.sourceUrl} target="_blank" rel="noreferrer">
                            {hotel.name}
                          </a>
                        ) : hotel.name}
                      </h3>
                      <span className="hotel-metadata">
                        {[
                          hotel.starRating ? `${hotel.starRating} star` : undefined,
                          hotel.propertyType,
                          hotel.freeCancellation ? 'free cancellation' : undefined,
                          hotel.payAtCheckIn ? 'pay at property' : undefined,
                          hotel.amenities?.includes('airConditioning') ? 'air conditioning' : undefined,
                          hotel.amenities?.includes('freeWifi') ? 'free Wi-Fi' : undefined,
                          hotel.mealPlan === 'breakfast' ? 'breakfast' : undefined,
                        ].filter(Boolean).join(' · ')}
                      </span>
                      {hotel.tripadvisor && (
                        <span className="review-summary">
                          <strong>{hotel.tripadvisor.rating.toFixed(1)}</strong> Tripadvisor · {hotel.tripadvisor.reviewCount.toLocaleString()} reviews
                        </span>
                      )}
                      {hotel.latitude !== undefined && hotel.longitude !== undefined && (
                        <button
                          className="show-on-map-button"
                          type="button"
                          onClick={() => {
                            setFocusedHotelId(hotel.id)
                            setMapFocusRequestId((requestId) => requestId + 1)
                            document.getElementById('hotel-map-section')?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            })
                          }}
                        >
                          <span aria-hidden="true">⌖</span> Show on map
                        </button>
                      )}
                    </div>
                    <div className="hotel-score">
                      <strong>{hotel.score}</strong>
                      <span>match</span>
                    </div>
                    <div className="hotel-price">
                      <strong>{formatMoney(hotel.totalPrice?.amount, hotel.totalPrice?.currency)}</strong>
                      <span>{hotel.totalPrice ? 'stay total' : 'inspect source'}</span>
                    </div>
                  </article>
                ))}
                </div>
                {pagination.totalPages > 1 && (
                  <nav className="pagination" aria-label="Hotel result pages">
                    <button
                      type="button"
                      disabled={pagination.page === 1}
                      onClick={() => changePage(pagination.page - 1)}
                    >
                      Previous
                    </button>
                    <div className="pagination-pages">
                      {getPaginationItems(pagination.page, pagination.totalPages).map((item, index) =>
                        item === 'ellipsis' ? (
                          <span className="pagination-ellipsis" key={`ellipsis-${index}`} aria-hidden="true">…</span>
                        ) : (
                          <button
                            className={item === pagination.page ? 'active' : undefined}
                            type="button"
                            aria-current={item === pagination.page ? 'page' : undefined}
                            aria-label={`Page ${item}`}
                            key={item}
                            onClick={() => changePage(item)}
                          >
                            {item}
                          </button>
                        ),
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={pagination.page === pagination.totalPages}
                      onClick={() => changePage(pagination.page + 1)}
                    >
                      Next
                    </button>
                  </nav>
                )}
              </>
            )}
          </section>
        </div>

        <aside className="side-column">
          <section className="panel filters-panel" aria-labelledby="filters-heading">
            <div className="filters-heading-row">
              <div>
                <p className="section-kicker">Hard filters</p>
                <h2 id="filters-heading">Only show…</h2>
              </div>
              <button
                className="filters-toggle"
                type="button"
                aria-expanded={filtersExpanded}
                aria-controls="hotel-filter-controls"
                onClick={() => setFiltersExpanded((expanded) => !expanded)}
              >
                {filtersExpanded ? 'Hide filters' : 'Show filters'}
                {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
              </button>
            </div>
            <div
              className={`filters-body${filtersExpanded ? ' expanded' : ''}`}
              id="hotel-filter-controls"
            >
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
                <span>Property type</span>
                <select
                  value={filters.propertyType ?? ''}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    propertyType: event.target.value || undefined,
                  }))}
                >
                  <option value="">Any type</option>
                  {propertyTypes.map((propertyType) => (
                    <option value={propertyType} key={propertyType}>
                      {propertyType.replace(/([A-Z])/g, ' $1')}
                    </option>
                  ))}
                </select>
              </label>
              </div>
              <fieldset className="star-filters">
                <legend>Hotel class</legend>
                <div className="star-filter-grid">
                  {[5, 4, 3, 2, 1].map((rating) => {
                    const checked = filters.starRatings.includes(rating)
                    const count = starCounts[rating]
                    return (
                      <label className="star-filter" key={rating}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={hotels.length > 0 && count === 0}
                          onChange={() => setFilters((current) => ({
                            ...current,
                            starRatings: checked
                              ? current.starRatings.filter((star) => star !== rating)
                              : [...current.starRatings, rating],
                          }))}
                        />
                        <span>{rating} star{rating === 1 ? '' : 's'}</span>
                        {hotels.length > 0 && <small>{count}</small>}
                      </label>
                    )
                  })}
                </div>
              </fieldset>
              <div className="checkbox-list">
              {([
                ['freeCancellation', 'Free cancellation'],
                ['payAtCheckIn', 'Pay at property'],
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
              <fieldset className="amenity-filters">
              <legend>Amenities from Hopper</legend>
              <div className="amenity-grid">
                {amenityFilterDefinitions.map(({ key, label }) => {
                  const checked = filters.amenities.includes(key)
                  const count = amenityCounts[key]
                  return (
                    <label className="amenity-filter" key={key}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={hotels.length > 0 && count === 0}
                        onChange={() => setFilters((current) => ({
                          ...current,
                          amenities: checked
                            ? current.amenities.filter((amenity) => amenity !== key)
                            : [...current.amenities, key],
                        }))}
                      />
                      <span>{label}</span>
                      {hotels.length > 0 && <small>{count}</small>}
                    </label>
                  )
                })}
              </div>
              </fieldset>
              <button
                className="filter-reset"
                type="button"
                onClick={() => setFilters({
                  ...emptyHotelFilters,
                  amenities: [],
                  starRatings: [],
                })}
              >
                Clear filters
              </button>
            </div>
          </section>

          <section className="panel priorities-panel" aria-labelledby="priorities-heading">
            <div className="priorities-heading-row">
              <div>
                <p className="section-kicker">Ranking recipe</p>
                <h2 id="priorities-heading">What matters?</h2>
              </div>
              <button
                className="ranking-toggle"
                type="button"
                aria-expanded={rankingExpanded}
                aria-controls="ranking-controls"
                onClick={() => setRankingExpanded((expanded) => !expanded)}
              >
                {rankingExpanded ? 'Hide weights' : 'Tune ranking'}
              </button>
            </div>
            <div
              className={`ranking-body${rankingExpanded ? ' expanded' : ''}`}
              id="ranking-controls"
            >
              <p className="aside-copy">Adjust the mix. Scores recalculate instantly and remain explainable.</p>

              <div className="weight-list">
              {weightOptions.map((option) => (
                <label
                  className={`weight-control${option.key === 'location' && !hasItineraryData ? ' disabled' : ''}`}
                  key={option.key}
                >
                  <span className="weight-heading">
                    <span>
                      <strong>{option.label}</strong>
                      <small>
                        {option.key === 'location' && !hasItineraryData
                          ? 'Add itinerary places to enable'
                          : option.key === 'location'
                            ? 'Average straight-line distance to places'
                            : option.hint}
                      </small>
                    </span>
                    <output>
                      {option.key === 'location' && !hasItineraryData
                        ? 'N/A'
                        : `${weights[option.key]}%`}
                    </output>
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    disabled={option.key === 'location' && !hasItineraryData}
                    value={option.key === 'location' && !hasItineraryData ? 0 : weights[option.key]}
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
                onClick={() => setWeights({ quality: 40, popularity: 15, price: 85, location: 20 })}
              >
                Reset balanced recipe
              </button>
            </div>
          </section>

          <section className="tip-card">
            <span className="tip-label">How it works</span>
            <p>Search once here. Staylens runs a temporary browser invisibly, streams normalized hotel data, then closes it.</p>
          </section>

          <section className="endpoint-card">
            <span className="tip-label">Connector status</span>
            <strong>No extension required</strong>
            <code>local Chrome · no HAR upload</code>
          </section>
        </aside>
      </section>

      <footer>
        <span>Local data · independent ranking · no sponsored results</span>
      </footer>
    </main>
  )
}
