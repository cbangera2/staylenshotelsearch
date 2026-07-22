import { useEffect, useRef, useState } from 'react'
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  Marker,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

import type { RankedHotel } from '../domain/hotel'
import type { ItineraryPlace } from '../domain/place'

type MapLibreModule = typeof import('maplibre-gl')

function hotelGeoJson(hotels: RankedHotel[]) {
  return {
    type: 'FeatureCollection' as const,
    features: hotels.flatMap((hotel) => {
      if (hotel.latitude === undefined || hotel.longitude === undefined) return []
      return [{
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [hotel.longitude, hotel.latitude],
        },
        properties: {
          id: hotel.id,
          name: hotel.name,
          score: hotel.score,
          price: hotel.totalPrice
            ? `${hotel.totalPrice.currency} ${Math.round(hotel.totalPrice.amount)}`
            : 'Price unavailable',
        },
      }]
    }),
  }
}

function syncMap(
  map: MapLibreMap,
  maplibre: MapLibreModule,
  hotels: RankedHotel[],
  places: ItineraryPlace[],
  placeMarkers: Marker[],
  fitBounds: boolean,
) {
  const source = map.getSource('hotels') as GeoJSONSource | undefined
  source?.setData(hotelGeoJson(hotels))

  for (const marker of placeMarkers) marker.remove()
  placeMarkers.length = 0
  places.forEach((place, index) => {
    const element = document.createElement('div')
    element.className = 'itinerary-map-marker'
    element.textContent = String(index + 1)
    element.setAttribute('aria-label', place.label)

    const popupContent = document.createElement('div')
    popupContent.className = 'map-popup'
    const title = document.createElement('strong')
    title.textContent = `Place ${index + 1}`
    const label = document.createElement('span')
    label.textContent = place.label
    popupContent.append(title, label)

    placeMarkers.push(
      new maplibre.Marker({ element })
        .setLngLat([place.longitude, place.latitude])
        .setPopup(new maplibre.Popup({ offset: 18 }).setDOMContent(popupContent))
        .addTo(map),
    )
  })

  if (!fitBounds) return
  const coordinates = [
    ...hotels.flatMap((hotel) =>
      hotel.latitude !== undefined && hotel.longitude !== undefined
        ? [[hotel.longitude, hotel.latitude] as [number, number]]
        : [],
    ),
    ...places.map((place) => [place.longitude, place.latitude] as [number, number]),
  ]
  if (coordinates.length === 1) {
    map.easeTo({ center: coordinates[0], zoom: 13 })
  } else if (coordinates.length > 1) {
    const bounds = new maplibre.LngLatBounds(coordinates[0], coordinates[0])
    coordinates.slice(1).forEach((coordinate) => bounds.extend(coordinate))
    map.fitBounds(bounds, { padding: 55, maxZoom: 14, duration: 500 })
  }
}

export function HotelMap({
  hotels,
  places,
  focusedHotelId,
  focusRequestId,
}: {
  hotels: RankedHotel[]
  places: ItineraryPlace[]
  focusedHotelId?: string
  focusRequestId?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap>()
  const moduleRef = useRef<MapLibreModule>()
  const placeMarkersRef = useRef<Marker[]>([])
  const hotelsRef = useRef(hotels)
  const placesRef = useRef(places)
  const focusedHotelIdRef = useRef(focusedHotelId)
  const fittedRef = useRef(false)
  const placeKeyRef = useRef('')
  const [mapError, setMapError] = useState<string>()
  const [selectedHotelId, setSelectedHotelId] = useState<string>()
  const selectedHotel = hotels.find(({ id }) => id === selectedHotelId)
  hotelsRef.current = hotels
  placesRef.current = places
  focusedHotelIdRef.current = focusedHotelId

  useEffect(() => {
    let active = true
    void import('maplibre-gl')
      .then((maplibre) => {
        if (!active || !containerRef.current) return
        moduleRef.current = maplibre
        const map = new maplibre.Map({
          container: containerRef.current,
          center: [12.4964, 41.9028],
          zoom: 11,
          style: {
            version: 8,
            sources: {
              osm: {
                type: 'raster',
                tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                tileSize: 256,
                attribution:
                  '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>',
              },
            },
            layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
          },
        })
        mapRef.current = map
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right')
        map.on('load', () => {
          map.addSource('hotels', {
            type: 'geojson',
            data: hotelGeoJson(hotelsRef.current),
            cluster: true,
            clusterMaxZoom: 14,
            clusterRadius: 45,
          })
          map.addLayer({
            id: 'hotel-clusters',
            type: 'circle',
            source: 'hotels',
            filter: ['has', 'point_count'],
            paint: {
              'circle-color': '#15332c',
              'circle-radius': ['step', ['get', 'point_count'], 17, 25, 21, 100, 26],
              'circle-stroke-color': '#fffdf8',
              'circle-stroke-width': 2,
            },
          })
          map.addLayer({
            id: 'hotel-cluster-count',
            type: 'symbol',
            source: 'hotels',
            filter: ['has', 'point_count'],
            layout: {
              'text-field': ['get', 'point_count_abbreviated'],
              'text-size': 11,
            },
            paint: { 'text-color': '#fffdf8' },
          })
          map.addLayer({
            id: 'hotel-points',
            type: 'circle',
            source: 'hotels',
            filter: ['!', ['has', 'point_count']],
            paint: {
              'circle-color': [
                'interpolate',
                ['linear'],
                ['get', 'score'],
                50,
                '#d9b07b',
                75,
                '#ec5f3b',
                95,
                '#2a8b66',
              ],
              'circle-radius': 7,
              'circle-stroke-color': '#fffdf8',
              'circle-stroke-width': 2,
            },
          })

          map.on('click', 'hotel-clusters', async (event) => {
            const feature = event.features?.[0]
            const clusterId = feature?.properties?.cluster_id as number | undefined
            if (clusterId === undefined || feature?.geometry.type !== 'Point') return
            const source = map.getSource('hotels') as GeoJSONSource
            const zoom = await source.getClusterExpansionZoom(clusterId)
            map.easeTo({
              center: feature.geometry.coordinates as [number, number],
              zoom,
            })
          })
          map.on('click', 'hotel-points', (event) => {
            const feature = event.features?.[0]
            if (!feature || feature.geometry.type !== 'Point') return
            setSelectedHotelId(String(feature.properties?.id ?? ''))
            map.easeTo({
              center: feature.geometry.coordinates as [number, number],
              zoom: Math.max(map.getZoom(), 14),
            })
          })
          for (const layer of ['hotel-clusters', 'hotel-points']) {
            map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer' })
            map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = '' })
          }

          fittedRef.current = true
          placeKeyRef.current = placesRef.current.map(({ id }) => id).join('|')
          syncMap(
            map,
            maplibre,
            hotelsRef.current,
            placesRef.current,
            placeMarkersRef.current,
            true,
          )
          const focusedHotel = hotelsRef.current.find(
            ({ id }) => id === focusedHotelIdRef.current,
          )
          if (
            focusedHotel?.latitude !== undefined &&
            focusedHotel.longitude !== undefined
          ) {
            setSelectedHotelId(focusedHotel.id)
            map.jumpTo({
              center: [focusedHotel.longitude, focusedHotel.latitude],
              zoom: 15,
            })
          }
        })
      })
      .catch(() => setMapError('The interactive map could not start in this browser.'))

    return () => {
      active = false
      for (const marker of placeMarkersRef.current) marker.remove()
      placeMarkersRef.current = []
      mapRef.current?.remove()
      mapRef.current = undefined
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const maplibre = moduleRef.current
    if (!map || !maplibre || !map.isStyleLoaded()) return
    const placeKey = places.map(({ id }) => id).join('|')
    const shouldFit = !fittedRef.current || placeKey !== placeKeyRef.current
    fittedRef.current = true
    placeKeyRef.current = placeKey
    syncMap(map, maplibre, hotels, places, placeMarkersRef.current, shouldFit)
  }, [hotels, places])

  useEffect(() => {
    if (!focusedHotelId) return
    const map = mapRef.current
    const hotel = hotels.find(({ id }) => id === focusedHotelId)
    if (
      !map ||
      !map.isStyleLoaded() ||
      hotel?.latitude === undefined ||
      hotel.longitude === undefined
    ) return
    setSelectedHotelId(hotel.id)
    map.flyTo({
      center: [hotel.longitude, hotel.latitude],
      zoom: 15,
      duration: 700,
    })
  }, [focusRequestId, focusedHotelId, hotels])

  if (mapError) return <div className="map-error">{mapError}</div>

  return (
    <div className="hotel-map-shell">
      <div className="hotel-map-canvas">
        <div
          className="hotel-map"
          ref={containerRef}
          role="region"
          aria-label="Map of filtered hotels and itinerary places"
        />
        <div className="map-legend" aria-hidden="true">
          <span><i className="hotel-key" /> Hotels</span>
          <span><i className="place-key" /> Your places</span>
        </div>
      </div>
      {selectedHotel && (
        <article className="map-hotel-detail" aria-live="polite">
          <button
            className="map-detail-close"
            type="button"
            aria-label="Close hotel details"
            onClick={() => setSelectedHotelId(undefined)}
          >
            ×
          </button>
          <div className="map-detail-rank">#{selectedHotel.rank} · {selectedHotel.score} match</div>
          <h3>{selectedHotel.name}</h3>
          <div className="map-detail-facts">
            {selectedHotel.starRating && <span>{selectedHotel.starRating} star</span>}
            {selectedHotel.propertyType && <span>{selectedHotel.propertyType}</span>}
            {selectedHotel.tripadvisor && (
              <span>{selectedHotel.tripadvisor.rating.toFixed(1)} Tripadvisor · {selectedHotel.tripadvisor.reviewCount.toLocaleString()} reviews</span>
            )}
            {selectedHotel.itineraryDistanceKm !== undefined && (
              <span>{selectedHotel.itineraryDistanceKm.toFixed(1)} km average to your places</span>
            )}
          </div>
          <div className="map-detail-bottom">
            <div>
              <strong>
                {selectedHotel.totalPrice
                  ? new Intl.NumberFormat('en-US', {
                      style: 'currency',
                      currency: selectedHotel.totalPrice.currency,
                      maximumFractionDigits: 0,
                    }).format(selectedHotel.totalPrice.amount)
                  : 'Price unavailable'}
              </strong>
              <span> stay total</span>
            </div>
            {selectedHotel.sourceUrl && (
              <a href={selectedHotel.sourceUrl} target="_blank" rel="noreferrer">
                View on Hopper →
              </a>
            )}
          </div>
        </article>
      )}
    </div>
  )
}
