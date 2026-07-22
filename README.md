# Staylens

A local-first hotel search companion that imports Hopper captures and re-ranks hotels using review confidence, total price, and itinerary fit.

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

HAR files may include cookies and temporary session credentials. Raw HAR captures, `data/`, and `research/har/` are ignored by Git. Keep captures local and only commit small sanitized fixtures.

See [PRODUCT_PLAN.md](./PRODUCT_PLAN.md) for the product and delivery plan.
