# EDGE Intelligence

EDGE is a static, Australian-first market research and forecast-tracking app, backed by a Cloudflare Worker. It distinguishes official observations, venue quotes, model research and simulations. It does not place orders, connect wallets or enable real-money trading.

## Autonomous ASX trading foundation (simulation only)

The first personal-account trading foundation is implemented in `autonomous-engine.js`. It is deterministic rather than allowing an LLM to invent orders:

- Initial virtual equity: AUD 500; maximum position notional: AUD 200; minimum cash reserve: AUD 100.
- Daily swing setup: close above the 20-day average, 20-day breakout and 20-day average above the 50-day average.
- Volatility stop/target: 2 x ATR(14) stop and 4 x ATR(14) target.
- Risk budget: 1% of current net liquidation equity per candidate; whole ASX shares only. Estimated entry and stop-exit costs count against the risk budget; entry costs also count toward the position allocation cap.
- Cost model: tier-one IBKR ASX minimum commission AUD 5 plus 10% GST and configurable slippage (default 10 bps) per side. Confirm the actual account tariff and pass-through charges before relying on estimates.
- Rejects stale or future-dated individual bars (even when source-observation metadata is fresh), malformed, non-AUD or unprovenanced daily bars; rejects candidates that fail post-cost reward/risk or portfolio limits.
- Paper portfolio only. It cannot submit orders and has no broker credentials, broker connection or live execution route.

This is an engine foundation, not a live strategy. A server-side DataCedar historical daily-bar adapter and an opt-in scheduled ASX paper scanner are implemented, but provider retrieval, symbol coverage and data-use rights are not independently verified; the scanner remains disabled unless explicitly configured. A fixed-rule chronological walk-forward research module is available, but it is not a trained strategy or evidence of profitability. A broker read-only adapter is not implemented. Manual marking, paper exits and closed-trade history are implemented in a device-local browser ledger; they are not broker-reconciled or an immutable server audit. The dashboard values open positions net of estimated exit costs, preserves four-decimal share prices, and stores entry-fee components, mark-specific fee assumptions, and the exact exit-fee assumptions and components in closed-trade history. The latest mark's fee assumptions are reused for a subsequent close unless the close explicitly overrides them, and itemised fee components reconcile to the recorded total. Net-liquidation equity uses the fee assumptions retained with the latest mark. Paper opening timestamps must follow the source observation within a five-minute tolerance and cannot be future-dated. Until external data and strategy validation are completed, no genuine ASX performance claim can be made. A deterministic screen is not evidence of positive expected returns.

**Default-cost feasibility blocker:** the current 2×ATR stop and 4×ATR target produce exactly 2:1 gross reward/risk before costs, so any positive round-trip fees reduce the net ratio below the required 2:1. The AUD 500 starting portfolio's 1% risk budget is AUD 5, below the AUD 5.50 minimum commission plus GST on each side (before slippage). Default-cost candidates are therefore rejected by design. Changing capital, risk percentage, stop/target multiples, the net reward/risk threshold or cost assumptions requires an explicit operator decision; none is silently relaxed.

The default screen requires at least 2:1 reward/risk after estimated round-trip costs while its initial target is 4 x ATR against a 2 x ATR stop (approximately 2:1 before costs). This can reject otherwise qualifying small-account setups. The cost schedule and risk/target policy are deliberately not changed without confirming the user's actual brokerage tariff and risk preferences.

## ASX Autopilot paper desk

The sidebar's **ASX Autopilot · Paper** workspace accepts a multi-ticker daily OHLC CSV with `Symbol, Date, Open, High, Low, Close` headers (a separate `Adj Close` column is not substituted for `Close`). Date fields must be ISO `YYYY-MM-DD`, Australian `DD/MM/YYYY`, or ISO-8601 timestamps with an explicit `Z` or UTC offset. Slash dates are always interpreted day-first as Australian `DD/MM/YYYY` (not US `MM/DD/YYYY`), so convert non-Australian exports before importing. Timezone-less timestamps, malformed CSV quoting and unsupported date strings are rejected; all four OHLC values must be internally consistent. UTF-8 BOM headers and properly quoted fields are supported. Ambiguous duplicate aliases (for example both `Symbol` and `Ticker`) and repeated trading-session dates are rejected even when timestamp offsets produce different UTC instants. A failed replacement import clears the previous candidate list so stale candidates cannot be opened accidentally. CSV import remains blocked until the user explicitly confirms AUD denomination and data-use rights; the source label and declaration are not independently authenticated. The parser receives the explicit AUD declaration before screening each ticker. The app stores the virtual AUD portfolio in the additive browser key `edge-asx-paper-v1`. Users can open candidate positions in simulation, save timestamped manual valuation marks without changing cash or realized P&L, close positions separately, and review estimated net P&L in the local ledger. Mark refreshes ignore malformed, stale and future bars; entry fees count toward the AUD 200 allocation cap; a negative net exit after minimum fees is recorded as a loss rather than preventing closure.

CSV source labels are user-declared, not independently authenticated. Only import data you are authorised to use. The latest daily close is a reference, not an executable fill. The paper desk is not connected to a live ASX feed, broker account, or order API. Browser storage is device-local and is not a server-side audit ledger. The strategy has not been validated as profitable.

## CoinSpot crypto research and paper trading

The **CoinSpot Crypto · Paper** workspace supports public BTC/AUD and ETH/AUD quotes, one persistent deployment-wide AUD 100 paper ledger, and a separate CoinSpot read-only account adapter. The automated MTF ledger is deployment-wide, not partitioned by Cloudflare Access subject. The Worker enforces a second operator check on the global MTF ledger, shared strategy/history routes, and private CoinSpot read-only account routes: the verified Cloudflare Access email must match the `COINSPOT_MTF_OPERATOR_EMAIL` Worker secret. Missing or mismatched email/configuration is denied. Keep the Worker Access application policy restricted to the same intended operator; do not add a broad Cloudflare-account-member allow policy. The scheduled paper engine remains deployment-wide. CI also exercises the signed RS256 Access-JWT path on the global MTF ledger route: an owner-email token can read the paper-only snapshot, while valid non-owner or missing-email tokens are denied before any KV write. This does not replace a production browser-session smoke check.

- Automated MTF ledger safety: the persisted AUD paper account carries `paperOnly: true` and `liveTradingEnabled: false`. Legacy accounts without the marker are upgraded on the next scan; an explicit `paperOnly: false` value is rejected without resetting stored data.

- Public market data: CoinSpot V2 latest bid/ask/last and up to 100 recent completed trades. The public API data is not an OHLC candle history.
- CoinSpot transient-response handling: the public latest-quote GET and authenticated Read Only API each perform at most one bounded retry for malformed JSON, network/timeout failures and retryable HTTP statuses. Authenticated retries always use a fresh increasing nonce and matching HMAC signature. Invalid quote schemas, authentication/permission failures, redirects, oversized responses and repeated malformed responses remain fail-closed; failed history sync does not advance the history cursor or paper ledger.
- Paper account: AUD 100 starting capital, AUD 50 maximum position spend, one open position, AUD 3 daily realised-loss pause, 0.1% fee each side, and modelled spread/slippage. Entries use the public ask; exits use the public bid. Stops and targets are simulation-only and are evaluated when the authenticated paper-account endpoint is refreshed.
- Strategy research: `coinspot-strategy.js` is a hypothesis-only 1-hour EMA20/EMA50 trend-continuation screen with RSI and ATR filters, next-bar-open entries, conservative same-candle stop-first resolution, fee/spread/slippage costs and a chronological in-sample/out-of-sample split. It requires at least 300 validated hourly candles uploaded as CSV. The CSV source is user-supplied and not independently verified.
- The strategy assessment requires at least 30 out-of-sample trades, positive out-of-sample net P&L, profit factor above 1.2 and maximum drawdown below 10% before it can be considered for forward paper testing. Passing those thresholds is not proof of future profitability.
- The Strategy Lab also runs a fixed-rule chronological crypto walk-forward across three expanding-history folds. It requires at least 300 contiguous, completed hourly candles, rejects future or unfinished candles, models fee/spread/slippage, resolves stops before targets and fills stop gaps at the worse open. Each fold resets the same virtual 100-unit quote-currency capital and is compared with a separate 50-unit buy-and-hold reference. No parameters are fitted and no sample candles are generated.
- A separate authenticated AI research-review action asks the Worker to recompute that walk-forward and then critiques the deterministic report using a strict JSON schema. It fingerprints the 50 most recent candles and records unverified source provenance. AI can only recommend extended forward paper observation when the deterministic gate also passes; it cannot change strategy rules, costs, sizing or risk controls, and it cannot place orders or claim calibrated predictive skill.
- Private CoinSpot integration is read-only only. Configure Worker secrets `COINSPOT_READONLY_KEY` and `COINSPOT_READONLY_SECRET` using a CoinSpot Read Only API key. Also configure `COINSPOT_MTF_OPERATOR_EMAIL` as a Worker secret containing the exact email allowed by the Worker Access application policy; do not widen the policy to all Cloudflare account members. Do not enable trade, withdrawal or transfer permissions. Use the Cloudflare dashboard's Worker > Settings > Variables and Secrets interface to add these values. Never commit credentials or enter them in the browser UI, GitHub source, or ChatGPT.
- CoinSpot API V2 is documented by CoinSpot as BETA; verify API behavior and current fees before use. Market orders currently show a 0.1% fee, while instant buy/sell/swap and stop/take-profit/limit order products show different fee schedules.

No real-money order endpoint is implemented or enabled. No strategy is claimed profitable until it has been tested on a genuine, sufficiently large, independently sourced dataset and then forward-tested in paper mode. A positive backtest alone is not a guarantee.

## Architecture

- `index.html`, `app.js`, `domain.js`, `styles.css`: browser single-page app. Existing localStorage keys remain in use: `edge-intelligence-v1`, `edge-forecasts-v1`, and `edge-alert-rules-v1`.
- `index.js`: Cloudflare Worker API, Cloudflare Access JWT verification, CORS, rate limits, bounded requests, AI/provider proxying and per-user alert preferences.
- `au-sources.js`: official RBA, ABS, AEC and BOM adapters/source registry. RBA public pages and RSS are fetched by the Worker. ABS requires its registered API key. BOM display is disabled until rights are confirmed. AEC results require registered feed access and an operator-controlled HTTPS ingestion bridge.
- `domain.js`: canonical probability/quote model, currency and timezone formatting, forecast score, paper settlement and historical replay calculations.
- `autonomous-engine.js`: deterministic ASX daily trend-breakout screening, conservative costs, portfolio sizing and simulation-only position opening.
- `sw.js`, `manifest.webmanifest`, `icon.svg`, `icon-192.png`, `icon-512.png`, `_headers`: offline shell, installable PWA metadata/icons and Cloudflare Pages security headers.

## Local development

Requirements: Node.js 20.11 or newer. No npm dependencies are required.

```powershell
npm.cmd test
npm.cmd run check
npm.cmd run build:pages
python -m http.server 4173 --directory dist
```

Open `http://localhost:4173/`. The Worker requires Cloudflare bindings and Access configuration; API features will fail closed until those are configured. Never use a browser-side provider key. Do not use fabricated sample data as market evidence: Overview demo cards are illustrative, and paper positions are simulated virtual AUD units.

## Australian data and market coverage

- RBA cash-rate page and media-release RSS adapters are implemented with schema checks and source/retrieval metadata. Live requests from the deployed Worker still need verification.
- ABS Indicator API uses `CPI_H` by default. Set another documented dataflow identifier in the Australia dashboard. The registered ABS API key must be configured as the Worker secret `ABS_INDICATOR_API_KEY`.
- AEC's official Media Feed is published as EML/XML over FTP. Register with the AEC for the feed and operate an HTTPS bridge that polls FTP, parses the applicable AEC EML schema, and returns the EDGE JSON contract below. Configure `AEC_INGESTION_URL` and `AEC_INGESTION_HOST` as Worker variables and `AEC_INGESTION_TOKEN` as a Worker secret.
- BOM observations are gated pending suitable distribution rights; forecasts, warnings and climate adapters are not implemented.
- ASX data is not integrated; a separate licence and access are required.
- FEX Global is not integrated. Prediction.com venue entitlements and Australian eligibility are unverified. Manifold is play-money and MANA is not AUD. International venues are secondary and must not be treated as accessible or legally available to Australian users without verification.

## Cloudflare Worker setup

See `wrangler.toml` for required bindings and placeholders. Do not deploy until every placeholder is replaced, Access is enabled, CORS is exact and production/staging resources are isolated. Keep provider keys as Worker secrets only. `/api/health` reports configuration, not proof that external services work.

## Production and staging

Deployment steps, Worker secrets, source-ingestion contracts and manual verification remain in `smoke-checklist.md`. No production deployment is authorised by this code change.


## DataCedar ASX historical data connector

The ASX Autopilot workspace includes an optional DataCedar Explorer (free) connector for up to three tickers per request. The Worker calls the fixed DataCedar v3 batch-bars endpoint using exchange-qualified identifiers (`asx:TICKER`), daily timeframe, raw adjustment and a maximum 366-day request window. It validates the symbol identity, UTC timestamps, OHLC consistency, optional volume, duplicate dates and requested date bounds before returning AUD bars to the existing deterministic paper screen.

### Setup

1. Create a free DataCedar account and API key at https://datacedar.com/markets/australia.
2. In the Cloudflare Worker environment, add the secret `DATACEDAR_API_KEY` using the Cloudflare dashboard or `wrangler secret put DATACEDAR_API_KEY`. Never place the key in frontend code, browser storage, GitHub source or logs.
3. Deploy the Worker after reviewing the change, then open ASX Autopilot and enter up to three ASX tickers.
4. Use the status route `GET /api/asx/datacedar/status`, then request `GET /api/asx/datacedar/bars?symbols=BHP,CBA` through the authenticated Worker.

The connector uses daily historical bars only. DataCedar's documentation describes the Explorer tier as one year of daily history and seven days of minute history; EDGE deliberately does not use minute data. Provider coverage can vary by symbol. An empty series is reported as no data, never replaced with synthetic prices. The provider documentation also distinguishes its historical research bars from a consolidated real-time feed and best-execution record. Confirm the current DataCedar plan and data-use terms before relying on returned data. No automatic trade is opened: a candidate still requires a separate user action in the paper desk.

Required Worker secret: `DATACEDAR_API_KEY`. The existing localStorage key `edge-asx-paper-v1` and saved positions are unchanged.

## Live execution is not implemented (paper-only)

The proposed live account limits are AUD 100 maximum allocated capital, AUD 20 maximum realised daily loss, AUD 25 maximum individual order notional, and one open position. These are hard ceilings for the initial release, not a target allocation or a profitability claim.

`live-execution-guard.js` is a deliberately non-executing safety boundary. It validates BTC/AUD and ETH/AUD spot order intents, checks the proposed capital and loss limits, and evaluates independent release gates for explicit user activation, out-of-sample strategy validation, forward-paper approval, separately configured trading credentials, account reconciliation, and the emergency kill switch. It has no CoinSpot transport, signing, credential access, or order-submission function. Its accepted intents are still marked `executable: false`.

Live trading remains disabled. The existing `COINSPOT_READONLY_KEY` and `COINSPOT_READONLY_SECRET` remain read-only and must not be repurposed. The `coinspot-execution-coordinator.js` Durable Object is restricted to an internal global paper-history/ledger sync lease. The public Worker exposes no nonce-allocation or order-intent reservation routes, and unsupported coordinator paths return 404. The CoinSpot adapter's explicit upstream allowlist contains status, balances, open market orders and completed market history only; order placement, cancellation, withdrawals and transfers are rejected before an upstream request. The coordinator does not submit orders or reconcile exchange fills. Any future live execution would require a separate, explicitly approved design, least-privilege trading credentials, independent safety review, server-side kill switch, order-status reconciliation, balance reservation, partial-fill handling, stale-quote rejection and end-to-end tests. None of that capability is part of the current paper engine.

## Cloudflare Pages frontend deployment

The browser application is deployed independently from the existing Cloudflare Worker API:

- Pages project: `edge-intelligence`
- Expected production URL: `https://edge-intelligence-486.pages.dev`
- Production branch: `main`
- Static build command: `npm run build:pages`
- Build output directory: `dist/`
- Frontend API origin: `https://edge-intelligence-api.ttamlarson.workers.dev`

The repository is already connected to Cloudflare Pages through the Cloudflare Workers & Pages GitHub App. That integration automatically creates preview deployments for pull requests and deploys the production branch after merge. The repository's `ci.yml` independently runs `npm test`, `npm run check`, and `npm run build:pages` before changes are accepted. Keep the Cloudflare Pages build settings aligned with Node.js 22, root directory `/`, build command `npm run build:pages`, and output directory `dist`.

The existing Git-integrated Pages project must remain Git-integrated. Cloudflare does not support switching an existing Git-integrated Pages project to Wrangler Direct Upload in place. Do not add a second Direct Upload workflow or attempt to publish with Wrangler to this project. Cloudflare's GitHub App handles Pages deployment authorization; no Pages permission needs to be added to `CLOUDFLARE_API_TOKEN` for this route. The existing token remains used by the separate Worker deployment workflow.

The Worker remains a separate deployment named `edge-intelligence-api`; its source is not copied into the Pages static output. Its deployment workflow configures the allowed frontend CORS origin as `https://edge-intelligence-486.pages.dev`. Frontend-only commits do not redeploy or replace the Worker. If a custom Pages domain is added later, update the Worker `FRONTEND_ORIGINS` configuration and redeploy the Worker.

No production deployment is considered verified until the Cloudflare Pages production deployment succeeds and the deployed URL, security headers, CORS and Worker API are smoke-tested.


## Automated ASX paper autopilot (three-day delivery sprint)

The Worker now includes an opt-in scheduled ASX paper scanner in `asx-autopilot.js`. It uses the existing DataCedar daily-bar adapter and the existing deterministic ASX paper engine. It is disabled by default and only runs when all operator configuration is present:

- `ASX_AUTOPILOT_ENABLED=true`
- `ASX_AUTOPILOT_SYMBOLS=BHP,CBA,CSL` (one to three unique tickers; select only symbols covered by the account and permitted by the data licence)
- `DATACEDAR_API_KEY` Worker secret
- `EDGE_KV` Worker binding

The Worker cron invokes the scanner, with a six-hour minimum provider-call interval to avoid repeatedly downloading unchanged daily history. The scanner records source-attributed signals, marks open positions from newer daily closes, and applies daily-bar stop/target simulation using stop-first handling when both levels occur in one candle. It persists a separate operator-wide AUD 500 virtual paper account under `asx-auto-paper-v1`; this does not import, overwrite or merge the existing device-local `edge-asx-paper-v1` ledger. Authenticated status and on-demand scan routes are `GET /api/asx/autopilot` and `POST /api/asx/autopilot/scan`.

The account remains `PAPER_ONLY` and `liveTradingEnabled=false`. Daily OHLC bars are historical observations, not executable prices. Stop/target prices are simulation assumptions; same-candle ambiguity is resolved conservatively. The current AUD 500 / 1% risk / minimum commission policy can reject every otherwise qualifying setup after costs. The scanner does not relax this gate or force trades. A scheduled code path is not proof of live DataCedar access: configure the key, confirm rights, run a real symbol request and verify the returned bars before relying on it. Never put the DataCedar key in browser code or GitHub.


The automated ASX paper desk also reports realized-only performance metrics: closed trade count, win rate, gross profit/loss, profit factor, average win/loss, expectancy, and realized-equity drawdown. Metrics exclude malformed trade records and disclose the excluded count. Samples below 30 trades are labelled `INSUFFICIENT_SAMPLE`; 30–99 are labelled `EARLY_SAMPLE`; 100+ is labelled `LARGER_SAMPLE_NOT_PROOF`. These are descriptive accounting statistics, not evidence of future returns. Open/unrealized P&L is deliberately not mixed into realized performance.

Provider failures are persisted as `DATA_PROVIDER_ERROR` with a bounded, sanitized message and failure count. The last successful scan timestamp/candle cursor is not advanced on provider errors, and the dashboard shows the last provider error. A successful later scan clears the displayed error without erasing the historical failure count.

ASX daily bars are timestamped at their bar open. To avoid treating an unfinished session as a completed daily close, the autopilot converts bar timestamps and the Worker clock to `Australia/Sydney` (including daylight saving) and excludes a bar dated today until 17:00 Sydney time. It then screens the latest completed bar only. DataCedar describes `ts_ms` as the bar open time in UTC; its data is historical/source-attributed, not an execution feed.

**Execution-model limitation:** the current automated ASX paper ledger uses the last completed daily close as its entry reference. This is a transparent close-based simulation assumption, not a next-session executable fill or a live order. Before any claim of executable forward paper trading or any real-money workflow, implement and validate a next-session/intraday fill model with the appropriate licensed data.


## ASX walk-forward research and AI outcome diagnostics

The ASX desk now has an optional chronological walk-forward research pass for imported or fetched daily bars. It uses expanding prior history, fixed 20/50-day trend and 20-session breakout rules, a conservative historical bar-availability buffer, next-session open entry references, fee-aware whole-share re-sizing, the existing 1% net-equity risk cap, AUD 200 position cap and AUD 100 cash reserve. Stop/target ambiguity is resolved stop-first; a stop gap uses the worse open. Positions are liquidated at each fold boundary for accounting.

Each fold resets the same virtual AUD capital. The comparison is a separate AUD 200 allocation-capped buy-and-hold reference, not a risk-matched strategy; if no whole share fits, that fold's benchmark is unavailable rather than reported as a zero-return benchmark. Future-dated and unfinished current-session bars are rejected against the research clock. The walk-forward normalizer also rejects multiple timestamps that map to the same Australia/Sydney trading session, so timezone offsets cannot disguise duplicate daily observations. The strategy parameters are fixed; no parameter fitting or predictive-model training occurs. A minimum of 30 pooled out-of-sample trades is required before a result can be considered for extended forward paper review. Smaller samples remain explicitly insufficient. Historical results are not a profitability claim.

The AI reviewer now uses a strict JSON Schema response containing both subjective reasoning confidence and a separate uncalibrated win-probability estimate. The distinction is deliberate: subjective confidence is not a probability. The reviewer fingerprints its 30 most recent input bars with SHA-256 and records source label, AUD currency, observation time, bar coverage, model identifier and review ID. Source labels remain unverified declarations, not proof of licensing or data quality. The model can only veto or approve a deterministic paper candidate; the existing engine recalculates and enforces all price, size, fee, cash and risk controls.

Closed AI-reviewed trades retain their review metadata. Calibration diagnostics use only approved reviews that later close through the automated daily-bar stop/target path. They sort outcomes chronologically, reserve the latest 30% as a holdout, and report Brier score, reliability bins and expected calibration error. Any baseline probability is estimated from the earlier reference window only; holdout outcomes never set their own comparison baseline. Manual exits are excluded. This is an outcome audit only: it does not train or adjust the model, and it will not report a calibration status until the configured minimum out-of-sample sample is met.

No market data is generated or substituted. The walk-forward panel uses only the currently imported/fetched ASX bars and displays their source label and date range. Confirm data-use rights before using any provider dataset.


ASX autopilot candidate selection is now risk-aware and deterministic across the configured ticker set. AI-approved candidates are ranked lexicographically by higher fee-adjusted net reward/risk, higher estimated net target profit, then lower consumption of the fixed risk budget; ticker is the final tie-breaker. The uncalibrated AI win-probability estimate is deliberately excluded from ranking until a sufficiently large chronological outcome sample exists. Portfolio controls still decide whether any ranked candidate can actually open.

### ASX AI evidence and review audit — 27 November 2026

Each AI review now carries the exact DataCedar source URL and retrieval timestamp, exchange, currency, timeframe, adjustment mode, historical-data classification, configured symbol set and provider row count. The SHA-256 fingerprint binds that provider metadata to the deterministic candidate and reviewed daily bars; the full digest is required in the review ID and rechecked before a paper position is opened. This establishes an auditable input packet, not independent verification of the provider, its data accuracy or licence rights.

The audit records the requested model alias separately from the model identifier returned by the provider, the provider response ID, a review-policy version, and distinct request-start and completion timestamps. A paper position cannot be timestamped before the model review has completed. Structured reviews require substantive thesis and counter-thesis text; missing or inconsistent provider metadata fails closed.

Calibration diagnostics now keep actual model identities and review-policy versions in separate chronological cohorts. Older records are retained as an explicitly unversioned cohort. Brier scores, reliability bins and subjective-confidence bands remain descriptive outcome diagnostics only: no model is trained or recalibrated, no probability is represented as proven, and AI probability does not influence candidate ranking. All deterministic price, fee, sizing, risk and cash controls remain authoritative; no live order route is added.


## Multi-timeframe crypto breakout research candidate

`edge-mtf-breakout-strategy.js` implements a deterministic, long-only signal and risk-sizing engine for the separately documented EDGE MTF Donchian Ensemble V1. It requires verified, contiguous completed daily and four-hour OHLCV series; checks the daily EMA100 regime, four-hour EMA50/EMA200 trend and slope, two-of-three prior Donchian breakouts, spread, volume and volatility; and exposes risk sizing and exit calculations. The module is deliberately isolated from exchange execution: it creates no orders, is not wired to live trading, and returns paper-only candidate signals. Tests use synthetic fixtures solely to exercise code paths, not to claim strategy performance. Production use still requires a real multi-timeframe data adapter, fee/slippage-aware chronological backtester, CoinSpot quote/fill reconciliation and forward paper validation.


## CoinSpot-native MTF breakout data connection

The MTF Donchian research route uses CoinSpot Read Only V2 `/orders/market/completed` history for BTC/AUD and ETH/AUD, with the existing authenticated HMAC-SHA512 request path and strictly increasing nonce queue. Actual completed market orders are aggregated into UTC 4-hour and daily OHLCV bars; no empty candles are fabricated. A bounded recursive time-window fetch splits potentially truncated responses, and the scheduled Worker advances up to four validated historical UTC dates per CoinSpot slot. The authenticated status route is `GET /api/crypto/coinspot/strategy`; an authenticated manual one-day sync is `POST /api/crypto/coinspot/strategy/sync`. Signals remain withheld until sufficient fresh contiguous CoinSpot history and current public bid/ask quotes exist. This integration is research/paper-candidate only and cannot place exchange orders.


## CoinSpot multi-timeframe automated paper trading

- Paper-entry and trailing-stop history checks independently reconcile active signal-window gap evidence: missing-interval counts must equal confirmed zero-trade plus unverified counts, unverified gaps are rejected, and elapsed intervals must equal actual candles plus missing intervals. Only a contiguous window or exactly one independently reconciled zero-trade interval is accepted. Missing or inconsistent metadata fails closed; no candle is fabricated and the 210-actual-candle minimum is unchanged.

The CoinSpot AUD MTF breakout candidate is now connected to a separate automated paper ledger in `coinspot-mtf-paper.js`. It uses BTC/AUD and ETH/AUD CoinSpot read-only completed-order history, the daily/4-hour breakout strategy, and live public bid/ask quotes for simulated fills. The five-minute Worker schedule (also reflected in the dashboard's CoinSpot history notice) runs the CoinSpot engine in the eleven UTC slots :05, :10, :15, :20, :25, :30, :35, :40, :45, :50 and :55; :00 remains reserved for other scheduled engines. Each slot requests up to four historical UTC dates, subject to a 36-request scan-wide history-backfill budget and an 18-request per-market/date sync-chunk cap; dense or saturated dates may need additional slots. Under normal provider responses, the 120-day warm-up takes approximately 2 hours 45 minutes; retries and saturated windows can extend it. It evaluates the fixed strategy, updates a virtual AUD 100 account, and records simulated trades. The paper ledger uses a 0.5% equity risk budget, 25% maximum allocation, one position, 0.1% fees, 15 bps slippage, an ATR stop/trailing stop, and an AUD 3 daily loss pause. The 0.5% risk budget is additionally capped by remaining daily-loss headroom before quantity is sized; if that headroom cannot support the minimum AUD 10 paper notional, the signal remains unconsumed and is not opened. Eligible BTC/AUD and ETH/AUD candidates are ranked deterministically by risk-budget use, executable spread, modeled fee/slippage drag, breakout votes, long-trend slope and signal age. The selected rank and entry-time risk/cost evidence are retained with the paper position and closed trade. Performance feedback groups closed outcomes by entry model and reports sample size, win rate, profit factor and observed entry spread/risk usage; it is descriptive only and is not evidence of a predictive edge. The MTF AI veto cache is versioned by requested model and review policy. Each accepted review carries a full SHA-256 signal/history/spread fingerprint, model fingerprint, request/completion timestamps, provider model/response identity, quote observation time, contiguous-history and gap metrics, and an explicit unverified-source label. Stale/future quote inputs, provider/schema failures, oversized responses, cache failures and invalid provenance fail closed; changing the model or review policy invalidates the old cache. The dashboard exposes the candidate rank, risk-budget use, spread/cost drag, AI model and policy, review time, fingerprint prefix and explicit source-verification status. Every new paper entry requires a completed, structurally validated OpenAI risk review assessed as `LOW_CONCERN`; missing credentials, provider errors, malformed responses, `CAUTION` and `HIGH_CONCERN` all fail closed. AI can veto a deterministic candidate but cannot create signals or alter strategy parameters, sizing, fees, slippage or risk controls. Existing positions continue deterministic quote, stop and trend management even when a new-entry AI review is blocked. The new endpoint is `GET/POST /api/crypto/coinspot/mtf-paper`. The GET response and CoinSpot MTF dashboard expose `ledgerSyncConsistency`, comparing the persisted account key with its status snapshot. The account key is authoritative: a missing account key alongside an existing status snapshot fails closed instead of creating a fresh AUD 100 balance; a missing status snapshot is reported separately without resetting the account. The authoritative account `updatedAt` and status snapshot `updatedAt`/`lastScanAt` must all be canonical UTC ISO-8601 timestamps; a missing or non-canonical account clock produces a specific ledger error, while non-canonical status clocks are reported as `UNVERIFIABLE`. Either case blocks the next scan before history or ledger writes; an older but canonical status snapshot is surfaced so it can be rebuilt from the validated account. This is simulation only: it does not submit CoinSpot orders, and it does not prove profitability. The roughly 120-day read-only history backfill and authenticated CoinSpot history retrieval have been verified in production; forward-paper performance and strategy profitability remain unvalidated. As-of reporting withholds headline account metrics when retained closes are malformed or future-dated, and withholds rolling 24-hour/7-day/30-day P&L whenever the 200-close retention limit or an as-of integrity issue makes the window incomplete; the dashboard renders unavailable values as an em dash rather than zero.


## CoinSpot MTF paper runtime hardening

- The authenticated CoinSpot adapter now has an explicit read-only endpoint allowlist: status, balances, open market orders and completed market-order history only. Order placement, cancellation, withdrawals and transfers are rejected before any upstream request. The shared public bid/ask/last quote parser used by both the MTF engine and per-user paper mark/open/close routes accepts only finite JSON numbers or plain positive decimal strings; booleans, arrays, hexadecimal-style coercions, non-positive prices and crossed books are rejected before spread calculation or simulated fills.
- `GET /api/crypto/coinspot/readonly/status` verifies the configured Read Only key against CoinSpot's documented `/status` endpoint without returning credentials.
- Transient CoinSpot transport failures are retried once with a fresh monotonic nonce and matching HMAC-SHA512 signature. Requests have a bounded 15-second timeout and persist explicit `COINSPOT_TIMEOUT` or `COINSPOT_NETWORK_ERROR` diagnostics.
- Paper position sizing now includes both entry and stop-exit fees and modeled slippage in its risk budget. The daily-loss circuit includes open mark-to-market losses as well as realized losses and closes an open paper position when the limit is reached.
- Current BTC/AUD and ETH/AUD quotes are fetched even while historical candles are warming, so existing paper positions remain marked and stop-managed. New positions are marked to the current bid after modeled slippage and fees immediately on entry.
- A private Durable Object lease serializes the full MTF history-sync and paper-ledger operation across scheduled and manual requests. Its 20-minute expiry exceeds the bounded four-day backfill retry envelope; overlapping scheduled scans skip cleanly and duplicate manual writes return HTTP 409 without changing state.
- The engine remains restricted to BTC/AUD and ETH/AUD, AUD 100 simulated capital, one open position, 0.5% risk per trade, 25% allocation and AUD 3 daily loss. It never submits CoinSpot orders; `liveTradingEnabled` remains false.
- CI traverses the complete static import/re-export graph rooted at `index.js`, including the Durable Object export, follows comment-separated import specifiers, and rejects unresolved computed dynamic imports, transitive imports of isolated live-order modules, and CoinSpot order, cancellation, withdrawal and transfer endpoints. This guards the actual Worker module boundary rather than checking only direct imports.


### CoinSpot MTF production runtime safeguards

The scheduled paper runner is isolated from Binance, ASX and prediction-provider scans. Cloudflare cron fires every five minutes; CoinSpot MTF uses the eleven UTC slots `:05`, `:10`, `:15`, `:20`, `:25`, `:30`, `:35`, `:40`, `:45`, `:50` and `:55` each hour, while `:00` is reserved for the other scheduled workloads. The slot selector requires a positive safe-integer Cloudflare `scheduledTime` in epoch milliseconds and selects by its UTC minute; seconds within that minute are allowed, while missing, malformed or string-valued timestamps fail closed instead of falling back to wall-clock time. Each slot requests up to four historical UTC dates, but completion is bounded by a 36-request history-backfill budget per scan and an 18-request cap per market/date sync chunk. A provider partition probe is separately bounded; when one is due, follow-on backfill is limited to two history requests to preserve subrequest headroom. Under normal responses, the four-date ceiling can yield up to 44 processed dates per hour and a roughly 2-hour-45-minute 120-day warm-up; dense or saturated dates, retries and provider probes can extend that estimate. Incomplete dates retain their cursor and resume on later slots. Provider diagnostics are sampled at most once per 24 hours only while the cached probe clock is canonical UTC, matches the probe's own `checkedAt`, is not future-dated, reports authenticated read-only status, and contains exactly one BTC/AUD and one ETH/AUD result. Each result must carry a current-date full-day probe whose two canonical 12-hour partitions reconcile to the full-day trade count with zero out-of-range trades; all three timestamp-format variants must be present exactly once and the epoch-ms summary must match its raw variant. The `partitionValidation` field is derived data: the sync recomputes it from raw rows and repairs missing or stale summaries without another provider request. Future or malformed clocks, unauthenticated status, mismatched timestamps/pairs, missing variants, or unreconciled raw counts force an early read-only refresh instead of extending stale evidence. If CoinSpot returns non-empty rows that cannot be normalized into valid BTC/AUD or ETH/AUD trades, the sync fails closed and does not advance the history cursor. The error includes field-validity booleans only, never order payloads or credentials. A saturated interval that cannot be safely recovered remains a blocker; the engine will not treat a partial/truncated response as complete history.


The provider health probe checks two 12-hour windows for each market across numeric Unix seconds, stringified Unix seconds and Unix milliseconds, and reports in-range versus out-of-range trades. The selected epoch-ms partition summary must reconcile to the full-day result with zero out-of-range trades. Saturated daily responses whose child windows yield no accepted trades raise `COINSPOT_HISTORY_PARTITION_EMPTY`; out-of-window records raise `COINSPOT_HISTORY_RANGE_MISMATCH`. Neither case advances the historical cursor.


On first run after this integrity migration, legacy history state whose last batch contains raw completed orders but zero accepted trades is rewound one additional UTC day. The last-batch date is recorded as a one-time marker so provider failures cannot repeatedly move the cursor backwards. The previously skipped date and the last processed date are then replayed under the new partition and timestamp checks.


The daily diagnostic probe compares three sub-day timestamp representations—numeric Unix seconds, stringified Unix seconds and Unix milliseconds—for both 12-hour windows. These are diagnostics only: a format is not adopted for backfill until it returns valid trades inside the exact requested UTC window. The backfill remains paper-only and fails closed on empty or out-of-range partitions.


The provider probe records numeric Unix-seconds, stringified Unix-seconds and epoch-ms variants for both half-day windows. Only the epoch-ms variant is eligible for backfill, and only after its raw counts reconcile to the non-empty full-day response with zero out-of-range trades; non-empty responses from other variants are diagnostic evidence, not execution fallbacks.


Production validation on 2026-11-25 confirmed Unix milliseconds return correctly time-bounded sub-day CoinSpot records, while seconds-based formats returned empty arrays. Sub-day history uses epoch-ms only after the authenticated probe validates the partition format; seconds-based variants remain diagnostic and are never used to force history progress.

For a whole UTC day, if the date and Unix-seconds filters both return empty arrays, the history adapter splits the day into two Unix-millisecond 12-hour partitions. It accepts that fallback only when the authenticated provider probe has reconciled both epoch-ms partitions against a non-empty full-day response with zero out-of-range trades. If the probe is all-empty, mismatched or unverified, the day remains pending and no cursor, candle or signal is advanced. The two partition windows and their epoch-ms format are checkpointed across scans; epoch-ms is never used as an unverified full-day query.


Because early legacy batches may have advanced with incomplete history, the first integrity migration performs a one-time rebuild of the original 120-day window from `today - 120`. It clears only the derived CoinSpot candle cache and trade counters—not the paper account or risk settings—then replays each date using validated millisecond partitions. The migration marker is persisted before upstream calls and cannot repeat.


### CoinSpot MTF scheduled error telemetry

Successful scheduled MTF scans also log `scheduledFor` as the canonical UTC ISO timestamp from Cloudflare's `ScheduledEvent.scheduledTime`, separately from `scannedAt`. This preserves the authoritative cron cursor when execution begins several seconds after the scheduled slot.

When the MTF read-only prerequisites are configured, the reserved top-of-hour slot emits `COINSPOT_MTF_SCAN_RESERVED` with its canonical `scheduledFor` timestamp and reason `UTC_MINUTE_ZERO_RESERVED_FOR_OTHER_SCHEDULED_ENGINES`. This makes the intentional :00 MTF omission distinguishable from a missed cron event; the other scheduled workloads still run normally.

Scheduled MTF failures are emitted as one structured JSON `COINSPOT_MTF_SCAN_ERROR` event in Cloudflare Worker logs. The event records a canonical UTC `failedAt`, a bounded diagnostic message, an optional allowlisted error code and HTTP status, and explicit `paperOnly: true` / `liveTradingEnabled: false` markers. Configured CoinSpot read-only keys/secrets, bearer tokens, JWT-like strings, API-key/signature/nonce fields and long hexadecimal signatures are redacted before truncation. The propagated Cron error is also replaced with this sanitized message so platform exception logs do not re-expose the original provider error. An overlapping paper-sync lease remains a separate `COINSPOT_MTF_SCAN_SKIPPED` event rather than a scan error.


## CoinSpot MTF AUD pair validation

The automated paper engine accepts an entry only when both the market and its quote identify the exact `BTC/AUD` or `ETH/AUD` pair. Persisted open positions and closed trades must keep the same pair identity. Any mismatch is rejected without changing the paper ledger. Missing candle intervals are never filled: the strategy evaluates only the latest genuinely contiguous run, and still requires 110 daily and 210 four-hour candles in that run. Older isolated gaps therefore do not invalidate a later warmed-up run, while a recent gap exposes its exact timestamps and blocks entries until enough new contiguous data exists. Four-hour gap diagnostics reconcile the daily trade count against the sum of stored four-hour trade counts for that UTC day: an exact match identifies a zero-trade interval, while missing or mismatched counts remain unverified. For every UTC day validated on both timeframes, the daily open/high/low/close, base volume, trade count and (when supplied) AUD quote volume must also match the aggregate of its actual four-hour candles within explicit rounding tolerances; any mismatch withholds both timeframes for that day. A confirmed zero-trade interval remains valid when the daily and four-hour aggregates reconcile, and no missing bucket is bridged with synthetic OHLCV candles. Persisted daily and four-hour candles are checked for actual finite JSON-number OHLCV fields, positive trade/volume values and coherent high/low ranges before a UTC day is considered validated. Booleans, arrays, numeric strings and malformed price ranges are rejected rather than coerced into prices; the affected day is withheld from strategy inputs. This remains a simulated AUD 100 paper system; no live CoinSpot trading capability is enabled.

## AI research and paper-ledger hardening — 2026-11-26

- ASX automated and manual paper portfolios now carry an explicit `paperOnly: true` marker. Legacy ledgers without the marker are upgraded additively; an explicit false marker fails closed. Cash, positions, closed trades, scan cursors and browser storage are not reset.
- ASX AI review fingerprints bind the deterministic candidate to the reviewed daily bars. Review identifiers include a model-version fingerprint so identical evidence reviewed by different model versions is not collapsed during calibration.
- ASX calibration reports Brier score, expected calibration error, reliability-bin Wilson intervals and descriptive outcome rates grouped by subjective confidence. Confidence remains a human-readable model self-assessment, not a calibrated probability; no trained predictor or profitability claim is produced.
- The crypto strategy lab now provides a consolidated out-of-sample comparison table for the existing 1-hour and 4-hour variants. Each result retains its own chronological 70/30 split and sample window. The common screen is a research filter only; differing timeframes, holding rules and risk settings mean this is not a statistically matched head-to-head test.
- Automated USDT paper candidates are ranked deterministically by net reward/risk after modeled entry/exit fees, spread and slippage, then estimated net target profit, risk-budget use and ADX. Position quantity is sized against modeled stop-exit costs and remaining daily-loss capacity. A missing quote does not consume the signal cursor, allowing a retry; a valid priced signal blocked by an existing position or daily-loss stop is consumed to prevent stale later entry.
- The automated crypto paper panel reports closed-trade sample size, win rate, profit factor, expectancy, net return, estimated fees and realized drawdown, plus the current risk-aware candidate ranking. Metrics are descriptive and remain explicitly not proven.
- All new behavior remains simulated. The daily-loss stop uses realized paper losses; gaps can exceed the planned stop-risk estimate. No broker credentials, wallet routes, live order routes or real-money execution were added.


### CoinSpot MTF paper entry and exit discipline — 26 November 2026

- The daily regime and four-hour trend/slope filters remain mandatory. A paper entry may now be triggered by either a 2-of-3 Donchian breakout (20/55/100 completed four-hour bars) or a bullish four-hour EMA20 reclaim after the previous completed four-hour close was at/below its EMA20.
- The entry model is recorded as `DONCHIAN_BREAKOUT` or `PULLBACK_RECLAIM` in the simulated position and closed-trade ledger. A trigger alone is not sufficient: the spread, positive volume, volatility, freshness, AUD-pair, fee/slippage, position-sizing, stop and daily-loss checks still apply.
- The trailing-stop high-water mark advances only on a completed four-hour close that completed after the paper position opened. Intrabar quotes can trigger an existing stop but cannot tighten it using an unfinished candle.
- This change does not alter the A$100 starting capital, 25% allocation ceiling, 0.5% risk budget, modeled 0.1% fee, 15 bps slippage, A$3 daily-loss limit, ATR stops or 30-day maximum hold. All entries and exits remain simulated; no exchange order endpoint is used.


### CoinSpot MTF paper ledger and quote validation — 26 November 2026

- The paper execution layer independently recomputes the bid/ask spread from the quote midpoint and rejects candidates whose reported spread is missing, inconsistent or understated, even if the signal payload claims the spread is within the configured limit.
- Persisted open positions now require finite entry cost, notional, fee, stop, ATR and timestamp accounting. Closed trades require finite net P&L, fees, prices, quantity and chronological timestamps before the daily-loss circuit can use them. Invalid stored ledgers fail closed and are preserved rather than silently reset.
- The A$50 bps spread ceiling, A$100 starting capital, 25% allocation ceiling, 0.5% risk budget, 0.1% fee, 15 bps slippage, A$3 daily-loss limit, stop rules and all live-trading safety flags are unchanged. No real exchange orders, withdrawals or transfers are added.


- Closed-trade net P&L is also reconciled against quantity, executable entry/exit prices and recorded fees. The ledger rejects a finite but arithmetically inconsistent P&L, and the daily-loss field cannot be lower than the current UTC day's realized closed-trade losses.


### CoinSpot MTF daily-loss rollover and monotonic scan clock — 27 November 2026

- When the UTC day rolls while an open paper position has no valid exit quote, the ledger carries forward the last validated unrealized loss until a fresh quote recalculates it; it no longer resets the daily-loss circuit to zero during a quote outage.
- Persisted-ledger validation requires the daily-loss amount to cover current-day realized losses plus the retained open-position unrealized loss.
- Backdated or replayed scan timestamps are rejected before CoinSpot history synchronization, preventing a delayed scheduled event from rewinding history or ledger state.
- The A$100 simulated capital, fee/slippage assumptions, sizing, stops, holding period, entry gates and live-trading safety flags are unchanged. No exchange order, withdrawal or transfer is submitted.


- Legacy CoinSpot MTF ledgers without `riskAccountingVersion` are upgraded additively on the next paper scan. The version-2 ledger requires daily loss to cover realized losses plus any retained open-position unrealized loss.


### Crypto AI review and strategy-comparison audit — 27 November 2026

The crypto research reviewer now records the requested model alias separately from the provider-returned model ID, provider response ID, review-policy version, request-start time and completion time. Its review ID binds the full validated OHLCV dataset and fixed research assumptions to full SHA-256 digests for the model and policy cohort. User-supplied or external OHLCV remains explicitly unverified; this review is a research critique, not a trade instruction or a calibrated probability. Structured output requires substantive thesis and counter-thesis text, and a backdated completion clock fails closed.

Crypto strategy comparison now keeps quote-currency net P&L separate from percentage return. It uses a strategy's actual out-of-sample returnPct field when supplied and reports null when it is absent; it no longer copies a currency amount into a percentage field. Existing chronological splits, common research screen, fees, slippage and paper-only execution controls are unchanged. No profitability claim or live order route is added. The walk-forward buy-and-hold reference scales its 50% allocation with the configured starting capital and computes return percentage against that full account capital, rather than treating an absolute P&L amount as a percentage.


### CoinSpot MTF KV consistency and sync-error safety — 27 November 2026

- The scheduled paper runner now evaluates the exact in-memory history snapshot returned by its successful read-only sync batch. It no longer relies on an immediate second KV read that may observe an older Cloudflare KV edge-cache value.
- The paper status includes a compact historySyncConsistency diagnostic with the sync/strategy revision timestamps and cursor. The internal history snapshot is never copied into the public status payload.
- A missing credential, failed/invalid sync, or revision mismatch blocks new entries and AI review for that scan. Current public AUD quotes remain available so an existing simulated position can still be marked and protected by its stop and daily-loss controls.
- CoinSpot history KV writes remain serialized within each Worker isolate and now retry transient per-key HTTP 429 responses up to three times with bounded exponential backoff and jitter. Persistent quota failures still fail closed; they do not advance the cursor or reset stored history/ledger data.
- Fee/slippage assumptions, sizing, stops, loss limits and paper-only/live-trading safety flags are unchanged. No real exchange order, withdrawal or transfer is submitted.


### CoinSpot MTF history-readiness remediation

The paper scanner allocates up to 36 CoinSpot history-backfill requests per scan, with an 18-request cap per market/date sync chunk. When a provider partition probe is due, it uses its separate bounded probe allowance and reduces follow-on history backfill to two requests; the runtime status exposes the applicable budget and requests consumed. Cached candles that fail completed-order date-ledger reconciliation remain excluded from all strategy calculations and are reported in diagnostics; they no longer veto a signal once the independently validated, contiguous daily and four-hour history windows meet the strategy's minimum requirements. The 110-daily/210-four-hour warm-up, quote-spread ceiling, risk limits, paper-only execution and live-order lock remain unchanged.


### CoinSpot MTF paper-ledger identity integrity

Version-2 paper positions and closed trades must use the canonical `<coin>-<signalAt>` identity, and any stored strategy provenance must match `EDGE_MTF_DONCHIAN_ENSEMBLE_V1`. This rejects corrupted or misattributed ledger records without changing signal thresholds, fees, slippage, position sizing, stops, loss limits or paper-only execution.


### CoinSpot MTF malformed-history fail-closed handling — 28 November 2026

Completed-order normalization now rejects a BTC/AUD or ETH/AUD response when any row for the requested pair has a missing/invalid timestamp, price, amount or total, or when a row lacks its market identity. A mixed response is not silently reduced to the valid subset: the date remains pending, no daily/four-hour candles are written, and the paper runner blocks new entries and AI review for that scan. Fresh quote-driven protective management for any existing paper position remains available. Fee/slippage, sizing, stops, loss limits and live-trading safety flags are unchanged.


### CoinSpot MTF trailing-stop candle boundary — 29 November 2026

The paper ledger advances a position's trailing-stop high-water mark only from a fully completed four-hour candle whose UTC start timestamp is at or after the position's `openedAt`. A candle that straddles entry is excluded because its close can include price action from before the position existed. Fresh executable bid quotes may still trigger an existing protective stop; they do not advance the trailing high-water mark. Fees, slippage, sizing, stop distances, loss limits and paper-only execution are unchanged.


### CoinSpot coordinator paper-only boundary — 29 November 2026

The Durable Object now exposes only the internal global paper-sync lease used to serialize history and paper-ledger writes. The public Worker no longer proxies nonce allocation or order-intent idempotency operations. Regression tests require the former Worker paths and Durable Object paths to return 404 without reaching the coordinator or mutating its storage; the paper-sync lease serialization and expiry tests remain in place.


## CoinSpot MTF performance-reporting integrity

The derived MTF performance calculator requires finite, non-negative numeric entry and exit fee evidence before a retained close contributes to trade statistics, fee totals or rolling P&L. Malformed fee fields are excluded rather than silently treated as zero-cost fills; the API exposes the excluded-record count and marks the sample incomplete. Future-dated closes are excluded from the requested as-of window separately. The authoritative Worker route validates the persisted paper ledger before calculating performance. This is reporting hardening only: it does not change the strategy, ledger, simulated fills, fees, slippage, position sizing, stops, loss limits or live-trading safety flags.


## Research provenance and timestamp requirements (2026-11-30)

ASX walk-forward research accepts only explicit ISO-8601 timestamps with a known timezone (Z or a valid numeric offset). Date-only values, timezone-naive local timestamps, invalid calendar dates, unknown -00:00 offsets and offsets beyond ±14:00 are rejected before Sydney-session chronology is evaluated. Accepted offsets are normalized to UTC.

Current/versioned ASX AI calibration records must include the complete version-1 DataCedar provenance packet, canonical UTC observed/retrieved/request/review timestamps, and monotonic retrieval → request → review chronology. Legacy unversioned records retain a compatibility path but must not be interpreted as current-policy evidence. Calibration remains descriptive chronological outcome diagnostics; it does not train or calibrate a model and cannot establish profitability.

## CoinSpot MTF entry-evidence cross-checks — 30 November 2026

The paper-entry boundary now independently reconstructs the long-term EMA200 slope from the current and prior EMA200 values, Donchian votes from the three published prior highs (20/55/100 candles), and a pullback reclaim from the immediately preceding four-hour candle, its prior EMA20, the current EMA20, and the current candle's open/close. The signal module publishes those exact inputs and computes trigger booleans from the same rounded evidence. Missing, non-numeric, non-adjacent or contradictory evidence is rejected before ranking or paper execution. This adds verification only; it does not relax market gates, alter costs or risk settings, or add any live CoinSpot operation.

## Confirmed zero-trade gap and MTF trigger independence — 30 November 2026

A confirmed zero-trade four-hour interval makes the immediately preceding candle non-adjacent. That correctly disables the pullback-reclaim trigger, which requires an adjacent prior candle, but it must not invalidate an otherwise complete Donchian breakout whose 20/55/100 prior-high votes are independently reproduced. The paper boundary now applies adjacency only to pullback-reclaim candidates; both models still require validated history, complete numeric evidence, all existing market gates, a fresh executable quote and unchanged fee/risk controls.


## MTF entry evidence anchored to validated OHLCV — 30 November 2026

The paper-entry boundary now compares candidate evidence with compact anchors derived from the same validated CoinSpot history used by the strategy: the last completed daily close, current four-hour open/close, preceding actual four-hour timestamp/close, and the 20/55/100-bar prior highs. It also rejects a daily regime candle that was not complete by the four-hour signal close or is stale. Candidate daily/4-hour price and Donchian evidence must match the validated candles; internally consistent values that disagree with those source anchors are rejected. Confirmed zero-trade gaps remain explicit; only pullback reclaim requires adjacent candles. Entry gates, fees, slippage, sizing, stops, loss limits and paper-only flags are unchanged.

## CoinSpot timestamp and stored-candle canonicalization — 30 November 2026

CoinSpot trade timestamps may include a known ISO-8601 offset, but offsets outside ±14:00 and the unknown-offset marker `-00:00` are rejected. Cached OHLCV candle timestamps must already be canonical UTC `toISOString()` values; offset timestamps and non-canonical UTC spellings are rejected at the merge boundary instead of being persisted and later discarded by strategy-history validation. This is a fail-closed data-integrity change only: it does not alter market gates, fees, slippage, sizing, stops, loss limits, provider permissions or paper/live safety flags.


## CoinSpot MTF production verification — 30 November 2026

The strict timestamp/candle-cache change merged as PR [#172](https://github.com/ttamlarson/Edge-Intelligence/pull/172) at `456b25321b4d4b4ca5eb9095d2706f79697a4d13`. Main CI run [#1993](https://github.com/ttamlarson/Edge-Intelligence/actions/runs/46364250036) passed all 501 deterministic tests, syntax checks, ASX research checks and static Pages build checks. Worker deployment [#252](https://github.com/ttamlarson/Edge-Intelligence/actions/runs/46364250048) deployed Worker version `f64a36bf-9de6-4897-b20d-4ae666c624b9` (100% production; deployment `e7324c42-9708-4474-bc62-e72412ff3227`) with the existing five-minute cron. Pages production deployment `b2403193-9b2f-4963-849f-bac6857a1504` succeeded for the same main commit.

Cloudflare telemetry confirmed the first post-deployment scheduled scan at `2026-11-30T06:10:37.307Z`: outcome `ok`, wall time 4,177 ms, CPU time 59 ms, two history requests, and paper-sync Durable Object acquire/release both HTTP 200. BTC/AUD and ETH/AUD current-day batches each completed with zero partial records and zero pending windows. Both signal windows contained 240 validated actual four-hour candles; BTC had no gap, while ETH had one independently reconciled zero-trade interval. KV account/status/history clocks converged on the scan timestamp. The paper ledger remained A$100 cash/equity, A$0 realised/unrealised P&L, no open or closed trades, and paper-only true/live trading false.

Both markets remained `NO_TRADE` because daily trend, four-hour trend and positive long-term slope gates failed. ETH's pullback trigger and spread/liquidity checks passed, but the trend regime remained `NOT_BULLISH`; BTC also failed its entry trigger. No threshold was relaxed and no profitability claim is supported. The next authenticated provider reconciliation is due around `2026-11-30T13:15:37Z`. The owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an owner browser session was unavailable.


## CoinSpot MTF signal/quote spread reconciliation — 30 November 2026

The paper-entry boundary now requires the strategy's recorded signal spread to match the independently validated executable bid/ask spread for the same quote snapshot. A candidate with an understated or overstated signal spread is rejected before ranking or simulated entry, even when both reported values are individually below the existing 50 bps ceiling. The quote's bid/ask remains the source of truth for executable spread and ranking. This is evidence reconciliation only: it does not change the 50 bps limit, market gates, fee/slippage model, sizing, stops, loss limits, or paper/live safety flags.


## CoinSpot MTF signal/quote spread reconciliation — production verification, 30 November 2026

PR [#174](https://github.com/ttamlarson/Edge-Intelligence/pull/174) merged as `d92b9db750f69912a29f24ff2fa01eec13978a31`. The paper-entry boundary now requires `signal.indicators.spreadBps` to match the independently validated executable `quote.spreadBps` before ranking or simulated entry. Understated and overstated spread metadata both fail closed even when each value is individually below the existing 50 bps ceiling; the executable bid/ask remains authoritative. PR and main CI each passed 502/502 deterministic tests, with JavaScript syntax, ASX research and static Pages build checks successful.

Worker v229 (`894241d5-0066-4470-9b79-c8394bd833a6`) is deployed at 100% under deployment `a5eec280-3ec2-46f2-b80b-8867ea83c63d`. Pages production deployment `0d26f4c4-d4a8-4c96-a1dc-ee2872f2f028` succeeded for the same main commit. The first verified v229 scheduled scan completed at `2026-11-30T07:10:37.230Z` with outcome `ok`, 2,108 ms wall time, 75 ms CPU, and 2 of 36 permitted history requests. Paper-sync acquire/release both returned HTTP 200. The deployed bundle contains the spread-evidence guard and paper module, and contains neither the live execution module nor the CoinSpot withdrawal path.

BTC/AUD and ETH/AUD current-day history batches completed (364 and 68 accepted trades respectively), with zero partial records and zero pending windows. Both retain 126 daily candles and 720 four-hour slots; validated four-hour candles are BTC 716 and ETH 719. Each signal window has 240 actual candles; BTC is contiguous and ETH has one independently confirmed zero-trade interval. Account/status/history KV clocks converged at the scan timestamp with `CONSISTENT_IN_MEMORY_SNAPSHOT`. The ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, no positions or closed trades; performance remains `INSUFFICIENT_SAMPLE`.

Both markets remain `NO_TRADE` / `NOT_BULLISH`. BTC spread is 16.53 bps, but daily trend distance is -13.773%, four-hour EMA50/EMA200 spread -8.371%, long-term slope -1.015%, and breakout votes zero; daily trend, four-hour trend, positive long-term slope and entry trigger fail. ETH spread is 64.62 bps (over the 50 bps ceiling), daily trend distance -20.132%, four-hour spread -11.968%, and long-term slope -1.439%; daily/four-hour trend, positive long-term slope and liquidity fail. AI review remains `NOT_REQUIRED` because neither market has a qualifying deterministic candidate. The last authenticated read-only provider reconciliation remains BTC 858/858 and ETH 172/172 with zero out-of-range trades; next 24-hour revalidation is due around `2026-11-30T13:15:37Z`. No thresholds or risk controls were relaxed.


### Persisted CoinSpot MTF history-revision status guard

The paper runner accepts only recognized persisted history-consistency states. Missing, malformed or unsupported status metadata is treated as unverifiable rather than silently interpreted as “no previous revision.” A previous lower-bound cursor is reused only when the prior guard records a canonical validated, stale or unverifiable revision. An unverifiable status blocks historical advancement and new paper entries for that scan, but the runner still fetches fresh public BTC/AUD and ETH/AUD quotes so an existing paper position can continue deterministic protective management. The last known-good cursor is retained in the blocked status snapshot where available; a first-ever provider failure with no confirmed revision remains retryable. No entry thresholds, fees, slippage, sizing, stops, daily-loss controls or paper/live safety flags are changed.


### CoinSpot MTF spread-boundary precision

The 50 bps entry-spread ceiling remains unchanged. A shared comparison helper absorbs only an ULP-scale IEEE-754 representation difference when a mathematically exact 50 bps bid/ask quote is calculated a fraction above 50 in binary floating point. The eligibility comparison uses the full-precision input; it does not round a quote down to pass the gate, and it rejects any material excess. The same comparison is used by deterministic signal generation, paper-entry validation, AI-review provenance and shadow walk-forward research. The Worker deployment path filter also tracks every literal module imported by index.js, including both early-reversal research modules.
