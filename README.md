# Staylens

A local-first hotel search companion that calls Hopper through a browser-connected adapter and re-ranks hotels using review confidence, total price, and itinerary fit.

## Run locally

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Verify

```bash
pnpm test
pnpm build
```

## Data safety

HAR files are one-time development artifacts used to understand Hopper's private request contract; they are not uploaded through the product. HAR files may include cookies and temporary session credentials. Raw captures, `data/`, and `research/har/` are ignored by Git and must never be committed.

The initial capture established the `/commerce-api/v1/stays/lodgings` request and response schema. Direct server replay requires browser session state, so the remaining connector work belongs in a browser bridge rather than the UI or database.

See [PRODUCT_PLAN.md](./PRODUCT_PLAN.md) for the product and delivery plan.
