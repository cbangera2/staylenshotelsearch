# Staylens

A local-first hotel search companion that calls Hopper through a browser-connected adapter and re-ranks hotels using review confidence, total price, and itinerary fit.

## Run locally

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Connect Hopper

No extension is required. Start a search in Staylens and it launches a dedicated local Chrome profile, loads the Hopper result page, and captures the first valid lodging request. Staylens then follows Hopper's `nextPageToken` chain from inside that authenticated page until Hopper has no more pages. Results stream into the interface page by page, so the first hotels are usable while the complete crawl continues. It does not depend on scrolling or on how many hotels Hopper's UI renders.

The dedicated profile is stored under gitignored `data/chrome-profile/`. Staylens normalizes prices, Tripadvisor signals, stars, amenities, meal plans, and cancellation flags for local filtering and ranking. It does not persist captured request headers, page-view identifiers, advertising identifiers, or opaque booking tokens.

## Verify

```bash
pnpm test
pnpm build
```

## Data safety

HAR files are one-time development artifacts used to understand Hopper's private request contract; they are not uploaded through the product. HAR files may include cookies and temporary session credentials. Raw captures, `data/`, and `research/har/` are ignored by Git and must never be committed.

The initial capture established the `/commerce-api/v1/stays/lodgings` request and response schema. Direct HTTP replay requires browser session state, so Staylens performs the query through a locally controlled Chrome window rather than an extension or raw server request.

See [PRODUCT_PLAN.md](./PRODUCT_PLAN.md) for the product and delivery plan.
