# Hotel Search, Re-ranked for the Traveler

## Working concept

Build a hotel metasearch application that answers a better question than “which property paid to appear first?”

The product combines live hotel availability and total price with strong, explainable quality signals—especially Tripadvisor rating and review volume—and itinerary-aware travel time. A traveler can say:

> I am visiting the Colosseum, the Vatican Museums, and Trastevere. Show me well-reviewed hotels under $250 per night that keep my typical transit trip under 25 minutes.

The application returns an ad-free, transparently ranked shortlist for personal use. It opens the chosen hotel on Hopper (or another booking site) so the user can verify the live offer and book normally.

## Product principles

1. **The ranking serves the traveler.** Sponsored placement never silently changes organic rank.
2. **Show the real trip cost.** Rank and filter on the bookable total, including mandatory taxes and fees when the supplier exposes them—not a teaser nightly rate.
3. **Quality needs confidence.** A 5.0 from 8 reviews should not automatically outrank a 4.8 from 4,000 reviews.
4. **Location means travel time.** Straight-line distance is useful for a quick pre-filter; walking and transit time to the user's actual destinations are the meaningful measures.
5. **Every recommendation is explainable.** Show the signals that produced the rank and let users change their importance.
6. **Expect external integrations to break.** For a personal tool, undocumented endpoints can be a pragmatic input, but they must be isolated behind adapters and easy to replace or refresh from a new HAR.

## Target user and initial scope

### Primary user

The owner of this project: an independent traveler choosing among many urban hotels who cares about price, trustworthy quality, and access to several places—not merely distance from the city center.

### Best initial dataset

Start with one real transit-rich-city search, such as the supplied Rome query. A narrow initial dataset makes property matching, transit validation, and ranking evaluation tractable.

### MVP boundaries

The personal MVP will:

- Search a city, dates, guests, and rooms.
- Search Hopper automatically through a locally controlled Chrome adapter whose request contract was discovered from a one-time HAR capture.
- Rank with the Tripadvisor rating and review count embedded in Hopper's lodging response; use the official API only if Hopper stops returning the needed fields.
- Accept up to five places the traveler expects to visit.
- Filter by price, quality, amenities, cancellation policy, property type, and travel time.
- Rank results using an explainable score.
- Display list and map views.
- Open the selected hotel on Hopper for final price verification and booking.

The MVP will not:

- Take payment or own the reservation.
- Combine separate room offers into a single booking.
- Promise real-time transit accuracy months into the future.
- Support multiple people, public deployment, payments, or commercial use.
- Attempt to defeat access controls, CAPTCHAs, request signing, or rate limits.
- Include paid placement in organic results.

## User experience

### 1. Describe the stay

The search form asks for destination, dates, guests, rooms, currency, and an optional hard budget. Price controls support both **nightly** and **whole-stay** totals and clearly state whether taxes and fees are included.

### 2. Add the itinerary

The user searches for up to five places, pins them on a map, and optionally assigns:

- Importance: low, normal, or high.
- Expected visit time: morning, afternoon, or evening.
- Preferred mode: walking, transit, cycling, or driving.
- Maximum acceptable travel time.

A simpler alternative is “stay near this area,” represented as a pin plus radius or travel-time limit.

### 3. Set priorities

Provide useful presets rather than a wall of sliders:

- **Best overall:** balanced quality, price, and access.
- **Trusted favorites:** emphasizes review confidence and rating.
- **Best location for my trip:** emphasizes weighted travel time.
- **Best value:** emphasizes quality relative to price.
- **Cheapest acceptable:** finds the lowest price after hard quality/location constraints.

An advanced drawer can expose weights. Hard filters and ranking preferences must be visually distinct: “under $250” excludes results, whereas “prefer cheaper” changes their order.

### 4. Compare results

Each card should show:

- Total stay price, effective nightly price, and fee/tax completeness.
- Tripadvisor bubble rating and review count with required attribution.
- Typical weighted travel time to the itinerary.
- The two or three strongest reasons for its position, such as “4.8 from 3,200 reviews,” “18 min average transit,” and “$34 below your target.”
- Room/rate conditions: occupancy, bed/room label, cancellation, prepayment, breakfast, and remaining-inventory claims when supplied.
- A direct “View deal” handoff and the timestamp of the price check.

The map should make bad tradeoffs obvious: hotel markers can encode total price while the side panel shows travel-time and quality. Do not obscure organic results with ad-like map pins.

### 5. Compare a shortlist

Let users select three to five hotels and compare them in a table across total price, rating confidence, travel time to each place, cancellation, breakfast, and key amenities.

## Ranking model

### Inputs

For each available property, compute:

- `rating_confidence`: a review-volume-aware Tripadvisor rating.
- `popularity`: a diminishing-returns function of Tripadvisor review count.
- `price_fit`: relationship between total price and the user's budget or comparable local inventory.
- `itinerary_fit`: weighted door-to-door travel time to the user's places.
- `rate_quality`: cancellation, payment, meal, and room-condition preferences.
- `amenity_fit`: satisfaction of preferred amenities.
- `data_confidence`: property-match confidence, price completeness, and freshness.

### Rating confidence

Use Bayesian shrinkage so small samples do not dominate:

```text
adjusted_rating = (v / (v + m)) * R + (m / (v + m)) * C
```

Where:

- `R` is the property's Tripadvisor rating.
- `v` is its review count.
- `C` is the mean rating for comparable hotels in the destination.
- `m` is the number of reviews at which the observed rating receives equal weight to the destination prior. Tune `m` from outcome and preference data; start around 100–300, not as a hidden universal truth.

Review volume remains useful after shrinkage, but with diminishing returns:

```text
popularity = log1p(review_count) / log1p(destination_p95_review_count)
```

Cap the normalized result at 1.0. This prevents a giant hotel with 20,000 reviews from winning solely on size.

### Itinerary fit

For each hotel `h` and place `i`:

```text
itinerary_minutes(h) = sum(weight_i * travel_minutes(h, i)) / sum(weight_i)
```

Also track the worst important trip. A hotel with a good average but one terrible trip to a must-visit place should be penalized or excluded when the user sets a maximum.

Use a two-stage calculation to keep local routing work bounded:

1. Use geographic distance or a street/transit-station heuristic to reduce hundreds of hotels to roughly 40–75 candidates.
2. Calculate route matrices for those candidates with a free/open local router, cache by origin/destination/mode/time bucket, then rank the final set.

For searches far in the future, label transit times as representative estimates. Transit schedules and service disruptions can change.

### Price fit

Never reward an unbookable or incomplete teaser price. Normalize the whole-stay total among comparable, available offers and add explicit penalties for missing mandatory fee information.

A useful price signal is percentile rather than raw dollars:

```text
price_fit = 1 - percentile_rank(total_stay_price)
```

When the user supplies a hard maximum, apply it before ranking. When the user supplies a soft target, use a smooth penalty above the target instead of a cliff.

### Initial overall score

Start with an interpretable weighted score and tune it from user evaluation:

```text
score = 100 * (
    0.35 * rating_confidence_normalized
  + 0.10 * popularity
  + 0.25 * price_fit
  + 0.25 * itinerary_fit_normalized
  + 0.05 * rate_and_amenity_fit
) * data_confidence
```

These weights are a hypothesis. Keep component scores and the model version with every ranked result. Tune them by noticing which hotels you shortlist or manually move up/down, not merely which link you click.

## Data-source strategy for a personal tool

### Hotel availability and price

Use Hopper as the first source because it already has the search experience and inventory we want to re-rank. The product workflow must not ask the user to upload a HAR.

The captured web flow uses `POST /commerce-api/v1/stays/lodgings`. The initial body contains a Google Place ID, dates, rooms, guests, advertising ID, and page-view ID. Responses contain paginated lodging inventory, prices, coordinates, media, amenities, and Tripadvisor rating/review data. Direct server replay currently returns `401`, indicating that Hopper's live browser session is part of the request contract.

Implement access in this order:

1. **Local Chrome adapter:** launch a dedicated persistent Chrome profile headlessly and load the Hopper result page to establish valid browser session state; close the browser after every completed or failed search.
2. **Same-origin pagination:** capture the first lodging request, then follow `nextPageToken` directly from inside the controlled Hopper page. Do not depend on scrolling or rendered result counts.
3. **Documented fallback:** if the browser bridge becomes too brittle, add a documented inventory source such as the [KAYAK Hotels API](https://affiliates.kayak.com/apis/hotels) or [Booking.com Demand API](https://developers.booking.com/demand/docs/open-api/3.2/demand-api).

Build a supplier adapter interface from day one so the product is not tied to one response schema:

```ts
interface HotelInventoryProvider {
  search(query: StayQuery): Promise<PropertyOffer[]>;
  refreshOffer(token: string): Promise<PropertyOffer>;
  createDeeplink(offer: PropertyOffer): Promise<string>;
}
```

Normalize prices, taxes, fees, cancellation windows, occupancy, room/rate identifiers, and currency without discarding the raw supplier payload needed for debugging.

### Tripadvisor quality data

For personal use, start with the lowest-effort reliable option:

1. Keep a local CSV/JSON cache containing Tripadvisor URL or location ID, rating, review count, and fetch date for matched hotels.
2. Add an enrichment command that opens unresolved hotels for quick manual confirmation and updates the cache.
3. If manual enrichment becomes annoying, use the official [Tripadvisor Content API](https://www.tripadvisor.com/business/solutions/hotels/content-api), which exposes ratings and review counts and currently advertises a free monthly allowance.

Avoid scraping hundreds of Tripadvisor pages on every search. It is slower, more brittle, and unnecessary because ratings/review counts can be cached for days or weeks for this use case.

### Places and routes

The product has a hard zero-cost constraint: do not require Google Maps billing, paid tile services, or metered routing APIs.

Render maps with MapLibre GL JS. For the early personal build, use low-volume OpenStreetMap tiles with visible attribution and a configurable tile URL; later, download destination extracts as local PMTiles if reliability or tile-policy limits become an issue. Use coordinate distance immediately. Add local walking/transit routing with OpenStreetMap plus GTFS data through an open-source router such as OpenTripPlanner only after the map and itinerary workflow prove useful. No feature may silently introduce a paid dependency or require an API key.

## Hopper HAR research workflow

Capturing a HAR is a one-time development technique, not a product feature. The goal is to identify the minimum requests and responses needed to reconstruct a result list locally.

### Goal

Understand the search request shape, pagination, property identity, price breakdown, offer tokens, rate conditions, deeplinks, and refresh behavior.

### Safe procedure

1. Use browser developer tools to record one ordinary search session using a test query and no personal/payment information.
2. Start recording before loading the result URL, wait for results, scroll enough to trigger any pagination, then stop recording.
3. Export the HAR outside the repository or place it in a gitignored `research/har/` directory.
4. Sanitize it immediately: remove cookies, authorization headers, device/session identifiers, client hints that identify a user, and any personal data before creating fixtures or committing anything.
5. Identify `fetch`/XHR responses containing arrays of properties, availability, prices, coordinates, and deeplinks.
6. Save small redacted response fixtures and write a parser for those exact shapes.
7. Keep the raw HAR local and uncommitted. Do not commit reusable tokens or full response dumps.
8. Test replay only at normal personal-use volume. Do not bypass access controls, bot defenses, rate limits, CAPTCHAs, or signature mechanisms.

### Questions the spike must answer

- Which response contains the complete property list and which contains offers/details?
- Are requests anonymous, or tied to short-lived private session/device tokens?
- Are prices complete, including taxes and mandatory fees, and in what currency?
- Does each property have a stable cross-search identifier and coordinates?
- How are rooms, rates, occupancy, cancellation, and offer expiry represented?
- Does pagination alter the result population or merely reveal more of it?
- Can the original Hopper result/property URL be reconstructed for final verification?
- How long does the same captured request continue to work before a fresh HAR is required?

### Practical decision rule

**Automate Hopper fetching** if an ordinary captured request can be replayed locally without defeating controls and is stable enough to save time.

**Use the local Chrome adapter** while requests depend on short-lived browser session state. The user still searches from Staylens; the browser window is an implementation detail.

**Switch sources** if browser-connected fetching becomes more work than the improved ranking saves. The ranking engine accepts normalized offers so Hopper is never the only possible input.

## Property identity resolution

Joining inventory to Tripadvisor is the hardest data problem after supplier access. Hotel names alone are not keys.

Create a canonical property record and retain every provider's ID:

```text
property
  id
  canonical_name
  normalized_address
  latitude / longitude
  country_code

property_source
  property_id
  provider                 # hopper, kayak, booking, tripadvisor, etc.
  provider_property_id
  provider_name
  provider_address
  provider_latitude / longitude
  match_confidence
  match_method
  reviewed_at
```

Matching pipeline:

1. Normalize name, address, coordinates, and brand.
2. Generate candidates within a small geographic radius.
3. Score name similarity, address agreement, coordinate distance, brand, and postal code.
4. Auto-accept only high-confidence matches; queue ambiguous cases for manual review.
5. Never enrich a low-confidence match with another hotel's reviews. Suppress the Tripadvisor score instead.
6. Maintain explicit merge/split history for renamed properties and multiple buildings with similar names.

Manually verify the first 25–50 matches, then grow the labeled set naturally as new searches are imported. Optimize for precision over recall; a missing rating is less harmful than the wrong rating.

## Proposed local architecture

```text
Local web app
  -> search form
  -> locally controlled Chrome -> Hopper lodging response
  -> normalized offers
  -> SQLite property + Tripadvisor cache
  -> candidate geospatial filter
  -> route matrix adapter -> maps/transit provider
  -> pure ranking function
  -> ranked list + map
  -> open original Hopper page to verify/book
```

### Suggested stack

- App: TanStack Start + React + TypeScript running on localhost. Use server functions/routes for local file, database, and external API boundaries; do not enable experimental React Server Components.
- Database: SQLite with Drizzle once persistence is needed. Store coordinates as ordinary numeric columns; the initial dataset does not require PostGIS.
- Files: gitignored `data/` for the database, raw/sanitized HAR files, and cached fixtures.
- Ranking experiments: a small TypeScript test harness; add Python only if it becomes genuinely useful.
- Diagnostics: local structured logs showing parser version, missing fields, match confidence, route failures, and component scores.
- Distribution: a single `npm run dev` initially; add Docker or a packaged desktop shell only if setup friction becomes annoying.

This is a suggested starting point, not a constraint. Keep ranking as a pure, versioned function and supplier/routing access behind adapters.

## Core data model

```text
search
  id, destination, dates, occupancy, currency, filters, ranking_profile

itinerary_place
  search_id, provider_place_id, name, lat, lng, mode, weight, time_bucket

property
  canonical identity, coordinates, address, metadata

quality_snapshot
  property_id, source, rating, review_count, rating_distribution,
  fetched_at, attribution_metadata

offer
  search_id, property_id, supplier, supplier_offer_token, room/rate labels,
  total_price, taxes, fees, currency, cancellation, payment_terms,
  occupancy, available_at, expires_at

route_snapshot
  origin, destination, mode, time_bucket, duration, distance,
  provider, fetched_at

ranked_result
  search_id, property_id, offer_id, total_score, component_scores,
  ranking_model_version, explanation

handoff_event
  search_id, property_id, offer_id, supplier, anonymous_session_id, timestamp
```

Because the app is local, accounts and anonymous sessions are unnecessary. Keep API keys and captured session material out of Git. Provide a “clear local history/cache” command and avoid syncing raw HAR files to cloud storage by default.

## Search pipeline and latency budget

1. Validate query and resolve destination/places.
2. Ask the Chrome adapter to establish session state, capture the initial search exchange, and paginate directly until `nextPageToken` is absent.
3. Normalize and deduplicate available offers; choose a representative offer per property while retaining alternatives.
4. Join to canonical properties and Tripadvisor snapshots.
5. Apply hard filters and a cheap geospatial candidate pass.
6. Calculate missing local route matrix cells for the remaining candidates.
7. Compute component scores, rank, and generate explanations.
8. Render the ranked page; optionally refine route-based ranks as route calls finish.
9. Refresh an offer before handoff so stale prices are caught visibly.

There is no need for a strict multi-user latency target. Aim for a useful result within a few seconds, cache route and Tripadvisor data aggressively, and show progress. If a dependency fails, display results without that signal and label it unavailable; do not silently substitute zero.

## API sketch

```text
POST /api/hopper/search              # local browser bridge transport
POST /api/searches
GET  /api/searches/{id}/results?cursor=...
POST /api/searches/{id}/places
PATCH /api/searches/{id}/ranking-profile
POST /api/offers/{id}/refresh        # optional once request replay works
GET  /api/offers/{id}/open-hopper
GET  /api/properties/{id}
```

The search response should include component scores, explanation text, data freshness, and attribution metadata—not only a single opaque rank.

## Delivery plan

### Phase 0 — inspect one real search (complete)

- Record the Rome Hopper search as a HAR and keep the original gitignored.
- Find the response(s) containing properties and offers.
- Create a small sanitized fixture with 10–20 hotels.
- Write down the exact fields available: IDs, names, coordinates, images, total/nightly prices, taxes/fees, room/rate conditions, pagination, and URLs.

**Exit gate:** complete. The lodging endpoint, pagination fields, price shape, coordinates, and embedded Tripadvisor data are identified.

### Phase 1 — useful ranking script (1–3 days)

- Write the Hopper response parser and normalized `PropertyOffer` schema.
- Use Tripadvisor rating and review count already embedded in Hopper's lodging response.
- Implement Bayesian rating confidence, popularity, price score, hard filters, and a readable ranked table.
- Manually verify the top 10 against Hopper and Tripadvisor.

**Exit gate:** the script produces a shortlist that is more useful than Hopper's default order.

### Phase 2 — local web interface (3–7 days)

- Add a local Chrome-controlled adapter for automatic Hopper searches.
- Build filters, ranked cards, score explanations, and compare view.
- Paginate the complete filtered result set and expose Hopper amenity groups with live result counts.
- Add itinerary place input and a map.
- Integrate free/open walking and transit routing with local caching.
- Add a manual property-match correction screen.
- Open the original Hopper listing/search for final verification and booking.

**Exit gate:** one real trip can be researched end-to-end without editing code.

### Phase 3 — convenience automation (optional)

- Attempt same-origin requests through the bridge to avoid waiting for Hopper's result UI.
- Add Tripadvisor API enrichment only if Hopper stops including the needed review signals.
- Add saved searches, ranking presets, or more cities only when personally useful.

## Testing strategy

### Contract and normalization tests

- Store sanitized provider fixtures and verify every adapter maps them to the canonical schema.
- Alert when required supplier fields disappear or change type.
- Test tax/fee and currency edge cases, multi-room occupancy, sold-out states, offer expiry, and cancellation time zones.

### Property-match tests

- Maintain a human-labeled gold set.
- Measure precision and recall by confidence band.
- Include renamed hotels, chain siblings, apartments, multiple buildings, accented names, and coordinate errors.

### Ranking tests

- Golden scenarios assert stable ordering or score ranges for fixed inputs.
- Property-based tests ensure a hotel cannot improve by becoming more expensive with all else equal, or by receiving a worse rating with all else equal.
- Sensitivity tests ensure small input changes do not produce chaotic rankings.
- Fairness checks ensure property size/review volume does not overwhelm rating, price, and access.

### End-to-end tests

- Search, filter, add places, compare, refresh an offer, and create a valid deeplink.
- Verify displayed prices and conditions against Hopper before booking.
- Test degraded behavior for supplier, Tripadvisor, routing, and cache outages.

## Success criteria

This does not need growth or conversion metrics. It succeeds if:

- Starting a Hopper search from Staylens takes less than a minute and requires no file handling.
- The top results feel materially better than Hopper's default order.
- Tripadvisor matching is correct; uncertain matches are visible and fixable.
- Whole-stay price and fee completeness are clear.
- Itinerary travel-time calculations change decisions in a useful way.
- A stale/broken Hopper integration is diagnosable with a fresh local HAR without exposing it or changing the product workflow.
- Map, place, and routing features have zero service cost and require no paid API key.

## Major risks and mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| Undocumented Hopper access | Endpoints can change or session state can expire | Keep the parser versioned and the transport in a replaceable browser bridge |
| Sensitive HAR contents | HARs can contain cookies, tokens, and identifying headers | Gitignore raw captures, sanitize fixtures, never upload them, provide a sanitizer command |
| Tripadvisor enrichment disappears | Hopper may stop returning review signals | Add the official Tripadvisor API or a small manual cache only if needed |
| Incorrect property matching | Shows another property's reputation and destroys trust | Confidence thresholds, manual review, precision-first suppression |
| Incomplete or stale pricing | Makes rankings misleading | Rank whole-stay totals, label completeness, refresh before handoff |
| Local routing latency | Hotel × place matrices grow quickly | Geographic pre-filter, batching, time-bucket cache, and persisted local results |
| Future transit uncertainty | Schedules can change | Label representative times and allow walking/distance fallback |
| Overbuilding | A personal utility turns into a months-long platform project | Ship the CLI/table first, then add only UI that saves real trip-planning time |
| Local privacy | HARs and itineraries reveal browsing and travel intent | Local-only storage, gitignore, clear-cache command, no analytics |

## Product decisions to make next

The current recommendation is shown first for each question.

1. **Browser transport:** use a dedicated Chrome process controlled by the local app; no extension or HAR upload is required.
2. **Interface:** keep the local webpage as the primary search and ranking surface.
3. **Tripadvisor input:** start with the rating and review count Hopper already returns; add direct Tripadvisor access only if needed later.
4. **Location model:** prioritize transit and walking, or include driving from day one? Urban transit/walking is the sharper differentiator.
5. **Ranking controls:** presets plus advanced weights, or only a single opinionated rank? Presets make experimentation easier without much complexity.
6. **Price promise:** require tax-and-fee-inclusive totals, or allow incomplete prices with labels? Prefer complete totals and visibly penalize incomplete ones.

## Immediate next actions

1. Extend the implemented Hopper destination autocomplete with recent and saved destinations if the workflow needs them.
2. Replace the implemented straight-line itinerary score with local walking/transit travel-time matrices.
3. Persist normalized search snapshots and routing results in SQLite.
4. Add a compare view alongside the implemented map of the full filtered result set.
5. Add itinerary transit/walking time after validating the current place-and-map workflow.
