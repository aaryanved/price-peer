# Price Peer

Price Peer is a buyer’s desk for the [Cognizant Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/). Three fictional SaaS vendors publish their plans as a pricing network. The buyer’s agent loads those three peers and answers “which plan is cheapest for the seats and budget on this page, if we need SSO?”

Every dollar amount is computed in code. Every figure in the ranking cites the vendor record it came from. The buyer’s seat count and budget stay on the buyer’s page.

This is price discovery, not negotiation. The spec already points at a separate negotiation demo.

Built by Aaryan Ved Bhalla.

## Spec version

Built against [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) at commit `7e34347118e4e279de27809e0d9f354e0e32a387` (8 December 2026, “Merge pull request #174”).

The normative document in that commit is **MVP Profile 0.3**, dated **18 November 2026** (`docs/worldwide_agentic_web_mvp_spec.md`).

Each site copies `skills/agentify-website/runtime/` unchanged. That runtime is nsdeploy at commit `53a787c` plus the skill’s documented edits (see `runtime/README.md` inside any site).

## The four sites

| Site | Role | Local origin | Network |
| --- | --- | --- | --- |
| Price Peer | Buyer’s comparator | `http://pricepeer.localhost:8080` | `price_peer` |
| Lumenboard | Fictional project-board vendor | `http://localhost:8081` | `lumenboard_pricing` |
| Northline | Fictional wiki vendor | `http://127.0.0.1:8082` | `northline_pricing` |
| Harborlane | Fictional support-desk vendor | `http://[::1]:8083` | `harborlane_pricing` |

A network URL is the site origin plus the network name, for example `http://localhost:8081/lumenboard_pricing`. The same bindings are published in Price Peer’s `links.json`. The assistant calls the full URLs directly, which is how this runtime resolves peers. `links.json` is the publisher’s peer map from the spec.

All four companies are fictional. The pages say so.

## How a comparison works

1. The buyer saves a seat count and a monthly budget on Price Peer. The defaults are 12 seats and $400.
2. Those values are attached to the chat turn as private context (`sly_data`): `seat_count`, `budget_cents`, and `quote_currency`. The runtime also adds its own `backend_token`.
3. The Price Peer network allows only `quote_currency` downstream. `filterSlyData` drops the seat count, the budget, and the token before a vendor network is invoked. The trace shows forwarded keys with redacted values.
4. The assistant asks each vendor only for its public pricing record. A consent card names the origin before anything is fetched. Declining skips that vendor.
5. Each vendor’s bridge returns `get_pricing_catalog`: the same prices the vendor page shows, including a live edit stored in that origin’s `localStorage`. It does not receive the buyer’s need.
6. `website_rank_plans` parses those records and calls `pricing-calculator.js`. The model does not multiply prices. Each line cites the vendor, the plan, the field, the page URL, the network URL, and whether the price is the published list or a live edit.
7. Saving the winner is irreversible. The page asks before it stores the decision.

For 12 seats with SSO and a $400 budget, the published lists rank like this:

| Vendor | Plan | Monthly | Why |
| --- | --- | --- | --- |
| Northline | Org | $152.00 | $20 base + 12 × $11, SSO included |
| Harborlane | Growth | $184.00 | 10 seats × $16, then 2 × $12, SSO included |
| Northline | Plus | $186.00 | 9 billable seats × $14, plus SSO at $5 × 12 |
| Harborlane | Scale | $208.00 | $100 base + 12 × $9 |
| Lumenboard | Team | $216.00 | 12 × $18, SSO included |
| Lumenboard | Business | $217.00 | $49 base + 12 × $14 |

Starter, Free, and Desk are ineligible at 12 seats. Raising Northline Org’s seat price from 1100 cents to 2000 cents makes Harborlane Growth the cheapest in-budget plan, at $184.00. That is the live-edit demo.

## Pricing record

`shared/pricing-record.js` is the format, `price-peer/pricing-record/v1`. Money is integer US cents. A record is a public catalog: vendor identity, monthly plans (`per_seat` or `brackets`), and optional SSO add-ons (`flat` or `per_seat`). The same files are copied into each site so a deployed site does not import another folder.

`shared/pricing-calculator.js` is the only multiplier. Tests in `shared/pricing.test.mjs` cover included seats, minimums and maximums, bracket edges, add-ons, a budget that ties the winner, a one-cent miss, ties, malformed records, and the live price flip.

## Local preview

Node.js 22 or newer. From this directory:

```shell
npm test
npm run preview
```

Open the four origins in the table above. `pricepeer.localhost` resolves to loopback in current browsers. The preview server listens on `::` so IPv4 and IPv6 loopback both work.

Use a different host for each site so the model-key cookie does not cross origins. Bring your own key in **AI model settings** (hosted Otari by default, or OpenRouter). The provider must allow browser requests. On a loopback host the runtime can also store that key in a cookie, so use a key with a low spending limit. Afterward, delete the saved setup and close the tab.

Try: “Which published plan is cheapest for the seat count and budget on this page if we need SSO? Cite every price.” Allow each vendor. Then, on Northline, set Org’s seat price to `2000` cents and ask again.

One site at a time:

```shell
node tools/agentify-website/scripts/serve_site.mjs sites/comparator --host :: --port 8080 --open-as pricepeer.localhost
```

`python -m http.server` will show a page, but it does not send the CORS header other agents need.

## Deploy

The challenge requires public HTTPS hosting. Each directory under `sites/` is a static site: Vercel, Netlify, or any host that can set the headers in `_headers` and `vercel.json`.

GitHub Pages cannot set `Access-Control-Allow-Origin`, so other agents cannot load the network. Use a host that can.

1. Copy `config/origins.production.example.json` to a file you do not commit if it contains real host names, and replace the four example origins with the four HTTPS origins. No trailing slash.
2. From this directory, retarget and rebuild:

```shell
node scripts/retarget-peers.mjs path/to/origins.json
```

That rewrites peer URLs in the HOCON, manifests, `links.json`, catalogs, and pages, then rebuilds each `*.network.json`.

3. Deploy `sites/comparator`, `sites/lumenboard`, `sites/northline`, and `sites/harborlane` as four projects, each at the origin you just wrote. The site root must be the directory that contains `agent-manifest.json`.
4. Confirm each origin serves `agent-manifest.json` with `Access-Control-Allow-Origin: *`, and that `bridge/action-bridge.html` can be framed (no `X-Frame-Options` or `frame-ancestors` denial).

Vercel reads `vercel.json`. Netlify reads `_headers`. Both are in each site.

Visitors bring their own model key. These sites do not ship a key and do not pay for inference.

## Rebuild a network

```shell
npm run build
```

Do not edit `*.network.json`, `agent-mcp.json`, `.well-known/`, or `bridge/action-bridge.html` by hand. Edit the `.hocon` or `agent-manifest.json` and rebuild. Do not edit `runtime/`.

## What the assistant will not do

No coupons, discounts, negotiation, checkout, contracts, invoices, or accounts. A request to “knock 20% off if we sign this week” is declined on purpose.

Seat changes and price edits are ordinary page writes: this runtime runs `write` actions without a confirmation dialog. Pinning a quote and saving a decision are `irreversible` and wait for a dialog. The spec’s section 3.1 asks for a review before writes as well. That gap is in the shared runtime, which this project does not modify.

## Tests

```shell
npm test
```

95 tests: the calculator and record format, plus each site’s action, dialog, consent, and network checks. They do not call a model provider.
