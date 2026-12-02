# EDGE task register — remediation status

Updated for the autonomous ASX trading foundation. “Complete” describes code and deterministic tests only; it does not establish live data access, broker connectivity, legal eligibility or profitability.

## Autonomous trading — $500 AUD personal account

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Deterministic daily swing strategy foundation | Complete | 20/50-day trend filter, 20-session breakout, ATR-based stop/target; candidate only. Not validated as profitable. |
| $500 portfolio risk configuration | Complete | 1% of current net liquidation equity after estimated exit costs; fee-inclusive stop risk, AUD 200 maximum position, AUD 100 minimum reserve, two concurrent positions and whole-share sizing. |
| ASX transaction-cost model | Complete | IBKR tier-one AUD 5 minimum commission, GST assumption and configurable slippage per side. Verify account tariff and pass-through charges. Fee assumptions are retained with each paper position for consistent marking and closing. |
| Data provenance and freshness gate | Complete | Requires named source, AUD currency, observed timestamp and latest individual daily bar within 36 hours, latest bar no more than five minutes after the source observation, and 51 valid daily OHLC bars. |
| Simulation-only position opening and closing | Complete | Paper portfolio fixed to AUD and liveTradingEnabled=false; candidate shape, provenance and freshness validated; opening timestamps must follow the source observation within five minutes and cannot be future-dated; entry fees count toward the AUD 200 allocation cap; negative net exit proceeds are recorded when minimum fees exceed exit value; only currently open positions count toward concurrency limits. |
| Default-cost candidate feasibility | Blocked pending operator decision | A 2×ATR stop and 4×ATR target are exactly 2:1 gross; positive round-trip fees make net reward/risk lower than the required 2:1. AUD 500 × 1% = AUD 5 risk budget versus AUD 5.50 minimum commission plus GST per side. Capital, risk, target and threshold assumptions remain unchanged. |
| Licensed ASX daily data integration | Adapter implemented; rights and retrieval unverified | Server-side DataCedar v3 daily-bar adapter is present. Data-use rights, symbol coverage and an actual provider response remain operator-gated; the scheduled paper scanner is disabled unless explicitly configured. |
| CSV-universe ASX scanning | Complete | Imports multi-ticker daily OHLC CSV only after an explicit AUD/data-rights user attestation; supports quoted fields, UTF-8 BOM headers, ISO dates and Australian DD/MM/YYYY; rejects malformed quoting, adjusted-close-only files, inconsistent OHLC, duplicate sessions (including mixed timezone encodings) and ambiguous required-column aliases. Failed replacement imports clear stale candidates. The separate server-side scheduled paper scanner is implemented but remains opt-in and rights-gated. |
| Broker read-only account/portfolio adapter | Not implemented | IBKR account and API permissions not configured or verified. |
| Manual mark-to-market, paper exits and closed-trade ledger | Complete | User-entered mark/exit price and local browser ledger; net liquidation equity deducts estimated exit fees using the latest mark assumptions; closes reuse those assumptions unless explicitly overridden; itemised fee components reconcile to the total charged; four-decimal prices reconcile marks, closes and cash. No broker reconciliation or immutable server audit. |
| Out-of-sample backtest and walk-forward validation | Implemented as fixed-rule research; evidence pending | Expanding-history chronological folds, next-session-open entries, fee/slippage-aware sizing, conservative stop/gap handling and a buy-and-hold reference are tested. Adequate source-verified observations and trade counts are still required; no profitability claim. |
| Live order execution | Disabled by design | No order routes, credentials or broker integration. Do not enable in this phase. |

Updated after local implementation and automated verification on `edge-production-remediation`. “Complete” means the code and its deterministic tests establish the stated behavior. It does not mean an external account, production deployment, legal status or provider service was live-verified.

## P0 — Security and data integrity

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Keep provider/API secrets server-side | Complete | Worker reads secrets only from bindings; no credential values are committed. `.dev.vars` and `.env` are ignored. |
| Authenticate Worker APIs | Complete | Cloudflare Access context or RS256 Access JWT validation against team JWKs; fails closed if missing/malformed. Tests include a valid signed JWT. Production Access policy still requires account setup. |
| Restrict CORS and add API security headers | Complete | Exact HTTPS allowlist via `FRONTEND_ORIGINS`, credentialed CORS, safe preflight headers, CSP and other headers. Pages `_headers` added. |
| Rate limit API routes | Complete | All read/write routes, including health, source registry, alert reads and cached opportunities, use data/AI/write bindings. User/route keys are SHA-256 hashed and bounded. Production namespace IDs must be unique; limits are approximate and region-local. |
| Bound input and external response sizes | Complete | Streaming body/provider caps, field bounds, strict schemas, timeout and redirect-host checks. |
| Keep alert settings private per user | Complete | KV keys hashed from authenticated subject; alert rules are separately loaded and applied to shared public candidate snapshots; tests verify cross-user filters. Scheduled webhook rules remain deployment-level, not personalized. |
| Preserve browser data and old storage keys | Complete | Existing keys retained; corrupt JSON falls back without the parser overwriting it. No reset/migration was run against browser data. |
| Canonical probability, quote, amount and currency handling | Complete | Numeric and fractional quotes, bid/ask, native currency, source, timestamps and freshness kept separate. Unknown amounts are never forced into AUD; MANA is labelled play money. No FX conversion feed configured. |
| Keep real-money trading disabled | Complete | No order, wallet, deposit or withdrawal routes; API health reports `realMoneyTrading:false`; paper settlement is explicitly simulated. |
| Correct provider market normalization | Complete | Worker and browser handle numeric price fields and canonical Worker payloads; deterministic regression tests added. |
| Sanitize AI report and citations | Complete | Evidence schema and probabilities validated; supplied market quote is the displayed quote; research edge is calculated by EDGE; citations must use HTTPS. |

## P1 — Existing functionality and data flows

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Prediction.com market search, arbitrage candidates and historical price replay | Requires external access or approval | Worker code paths fixed and tested against mocked payloads. Requires provider API key, plan entitlement and deployed live verification. No candidate can be marked executable. |
| Manifold search and pagination | Complete | Uses documented public search endpoint and `beforeTime` pagination; play-money/MANA labels and mock adapter test. Live API response and Australian user access not verified. |
| Arbitrage net calculation against complete fees, spread, depth and executable quotes | Incomplete | Candidate output now explicitly states provider-reported ROI; fee schedule, bid/ask, complete depth, slippage and net returns are not verified/calculated. Candidates stay `RESEARCH_ONLY` and `executable:false`. |
| Screenshot and URL AI analyzer | Complete | Frontend now sends screenshot, question, URL, supplied venue and quote; Worker validates and sends image to configured OpenAI Responses endpoint. Mock schema test exists; requires key and live verification. |
| AI research with source citations | Complete | UI, Worker prompt/schema validation and HTTPS citations are wired. Live OpenAI/web-search access and citation quality still need deployment verification. |
| Backtesting UI/API | Complete | Price-history route uses the shared bounded replay calculation and explicit exclusions. Provider history plan and live data remain unverified. |
| Forecast tracking and Brier score | Complete | Add, resolve, calibration display and Brier calculation are implemented and tested. Resolutions are user-entered; verify source evidence manually. |
| Paper trading | Complete | Existing records remain stored; NO price complements YES quote; manual resolution calculates simulated payout/P&L. No real money. |
| Watchlist | Complete | Existing localStorage persistence retained; add/remove helper has regression tests. |
| Alert configuration | Complete | User-scoped rules, bounds and manual scan UI are connected. No personal outbound delivery; cron webhook remains deployment-level. |
| API health screen | Complete | Authenticated screen reports configuration separately from source verification; it does not claim a live integration from configured secrets. |
| UI demo/data claims | Complete | Sample radar labelled illustrative; UI separates model estimates, observed quotes, provider estimates and simulated results. International access/jurisdiction explicitly unverified. |
| Currencies and financial value formatting | Complete | AUD only used for virtual paper units when declared; USD provider size labelled USD; MANA is labelled play money. Stale, missing and unknown FX never silently convert. |
| Australian date/time localization | Complete | Locale `en-AU`, browser timezone preference, explicit Australian IANA timezone choices including Perth AWST, Sydney/Melbourne daylight saving, Adelaide and other zones; UTC timestamps retained. |
| API pagination/search usability | Complete | Next-page control sends provider/Manifold cursor and query filters. Search remains subject to provider limits. |

## P1 — Australian-first sources, markets and regulation

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| RBA cash-rate page and media-release adapters | Incomplete | Official URL adapters, parsing/schema checks, source/retrieval/period metadata and mocked tests. Worker has not been deployed to verify live retrieval; RBA exchange rates and broader statistics are not included. |
| ABS Indicator API | Requires external access or approval | Official adapter accepts validated dataflow IDs and parses SDMX observations. A registered API key and applicable terms are required; no live request was run. CPI_H default. |
| AEC historical/election results | Requires external access or approval | Worker bridge adapter now validates the EDGE HTTPS JSON contract, bearer secret, bounded payload, official AEC URLs and required timestamps. Register for the official FTP feed and operate the EML-to-JSON bridge; no bridge credentials/data are configured and provenance/finality require independent verification. |
| BOM observations | Requires external access or approval | Perth and Sydney official observation feeds identified and UTC/source-local timestamps supported. Runtime is gated until suitable distribution rights are confirmed. The live Worker adapter has not run. |
| BOM forecasts, warnings and climate | Requires external access or approval | Not implemented. Official products and RSS have product-specific restrictions; registered access/licensing and a validated product adapter are required. Emergency warning use is out of scope. |
| ASX market data | Requires external access or approval | No ASX market observations are fetched. Separate licence and access required. |
| Australian prediction-market operators / FEX Global | Requires external access or approval | No operator API was invented. FEX is displayed as not integrated; verify active event products, resumed trading, API documentation, permissions and data access before any adapter. |
| Prediction-market jurisdiction/product type | Incomplete | Market output reports play-money where known, otherwise venue/currency/jurisdiction unverified. Each operator/product's Australian eligibility is not legally established. |
| Australian regulatory review before trading | Complete | Real-money trading remains disabled. Future activation requires product-specific legal, licensing, operator, customer eligibility, exchange access and data-rights review. |
| Australian research dashboard | Incomplete | Dashboard combines available RBA, ABS, AEC, BOM, ASX and FEX status/records with local-time display and source-to-research handoff. Several source records are gated/not integrated, and no historical cross-indicator chart is implemented. |
| Australian commodity/energy indicators | Not implemented | No verified source product/licence/data adapter is configured. |

## P2 — PWA, tests, hosting and deployment

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Correct PWA icon/manifest paths | Complete | Existing SVG retained; stable manifest ID and 192/512 PNG install icons added and dimensions validated. |
| Service-worker install cache/offline shell | Complete | Restored `sw.js`; cache includes actual HTML/CSS/module/icons/manifest; offline navigation fallback and API network exclusion; deterministic install/activation tests pass. A clean-profile HTTPS browser test remains a release check. |
| Service-worker updates | Incomplete | Update prompt is shown and message handling now waits for activation, covered by a deterministic message test. Local Chromium installed a waiting worker but did not complete activation after selecting Update; verify the full lifecycle on a clean HTTPS profile before release. |
| Automated unit/Worker/source/interface tests | Complete | Dependency-free Node tests cover auth/JWT, CORS, source validation, market/currency normalization, dates, forecasting, paper settlement, backtest, watchlists, alerts, local storage, PWA install/update handling and ASX CSV, signal, fee-inclusive opening, marking, negative-proceeds closing, cash reconciliation and trade-history edge cases. Adapter tests are deterministic/mocked; they are not live API tests. |
| Frontend browser smoke | Incomplete | Local desktop (1440px) and mobile (390px) exercised all 13 navigation screens with no horizontal overflow. Offline reload, 192/512 PNG icon fetches and `beforeinstallprompt` were observed locally. Actual standalone install and successful update activation remain unverified. |
| Cloudflare Worker production configuration | Requires external access or approval | Wrangler bindings and setup docs added. KV ID, unique rate-limit namespaces, Access team/audience, exact frontend origin and provider secrets must be configured in the Cloudflare account. Wrangler is not installed/authenticated here; no deploy was run. |
| Cloudflare Pages build | Complete | Dependency-free build copies only public app assets and `_headers` into `dist/`; deploy command documented. |
| GitHub Pages deployment | Not implemented | Repository has no Pages workflow/settings. GitHub Pages will not apply Cloudflare `_headers`; no publishing configuration was added. |
| Deployment/live integration verification | Requires external access or approval | No secrets/accounts/permissions were supplied; no production deploy or live Worker API tests were performed. |
| PR creation | Requires external access or approval | Branch remains local; push/PR publication needs remote access and the user's required approval. No merge or deploy was performed. |

## Prior requirements recovered from repository evidence

- `smoke-checklist.md` covers Pages/PWA install, Worker health/bindings, market search, cited research, AI analysis, manual/scheduled scans, alert transitions, historical replay, forecasts/Brier score, secret hygiene, and production CORS/auth/rate limiting.
- The prior implementation had no test command, missing `assets/icon.svg` references, browser normalization that dropped numeric provider prices, Worker provider calls missing `env`, app.js handlers whose HTML controls were absent, broken health formatting, no static security headers, a hardcoded date banner, and globally shared alert rules.
- The prior audit found the Worker KV namespace ID was a placeholder; this remains an account setup step.
- No extra issues, deployment domain, Access team/audience, API keys, licences, or legal approvals could be recovered from repository history. See README for exact configuration steps.


## 2026-11-15 source recovery verification

- Reconstructed the application modules from the supplied `EDGE-source-for-trading.zip` archive into the project root.
- Restored the missing `sw.js` service worker and `scripts/build-pages.js` Pages build script.
- Verified `npm test`: 49 passed, 0 failed.
- Verified `npm run check`: passed.
- Verified `npm run build:pages`: passed and emitted the static Pages assets to `dist/`.
- These are local deterministic checks only. No Cloudflare account configuration, live provider request, data entitlement, deployment, or live trading was verified.

## DataCedar ASX connector

- [x] Add a server-side DataCedar v3 adapter for ASX daily bars, with bounded tickers/date windows and strict response validation.
- [x] Add authenticated Worker status and daily-bars routes; API key is read only from Worker secret `DATACEDAR_API_KEY`.
- [x] Add ASX Autopilot UI controls to fetch up to three tickers and screen them with the existing paper-only engine.
- [x] Add deterministic adapter tests and document secret setup and smoke checks.
- [ ] Operator action required: create a free DataCedar API key and configure Cloudflare Worker secret `DATACEDAR_API_KEY`.
- [ ] After the secret is configured, exercise a real ASX symbol request and verify current provider coverage before describing the integration as live.

## Cloudflare Pages frontend deployment (2026-11-19)

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Preserve the existing Cloudflare Pages Git integration | Complete | Cloudflare's GitHub App successfully deployed PR #12 to a branch preview at `https://edge-production-remediation-dwko.edge-intelligence-486.pages.dev`, confirming the repository is connected to the `edge-intelligence` Pages project. The Pages domain suffix is `edge-intelligence-486.pages.dev`. |
| Ensure the repository validates the static frontend before merge | Complete | Existing `ci.yml` runs tests, syntax checks and `npm run build:pages`; CI passed on the initial PR commit. |
| Keep the existing Worker backend and configure Pages CORS origin | Implemented on feature branch; production verification pending | Worker workflow retains `edge-intelligence-api` and sets its allowed frontend origin to `https://edge-intelligence-486.pages.dev`. Worker redeploy occurs separately after merge. |
| Remove conflicting GitHub Pages / Direct Upload publishing workflow | Implemented on feature branch | Pages is already Git-integrated. Do not switch it to Wrangler Direct Upload; Cloudflare's GitHub App performs preview and production deployments. |
| Verify production Pages URL, headers, CORS and Worker API | Requires external access or approval | Complete the Cloudflare Pages and Worker smoke checks after merge and successful production deployment. |
| Cloudflare API token Pages permission | Not required for current deployment path | Pages deployment is authorized by the Cloudflare GitHub App. Existing `CLOUDFLARE_API_TOKEN` remains dedicated to the Worker deployment workflow. |


## ASX paper workflow integrity hardening (2026-11-23)

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Reject ambiguous or inconsistent CSV import shape | Implemented on feature branch | CSV import now rejects empty/duplicate headers and rows whose field count differs from the header, preventing ignored extra values or silently missing declared fields. Regression tests cover missing optional values, unlabelled extra cells and ambiguous headers. |
| Preserve positive cent-denominated paper capital | Implemented on feature branch | Portfolio creation now rejects positive inputs that round to AUD 0.00, rather than creating a zero-cash account. Regression tests cover sub-cent and one-cent inputs. |
| Repository verification and release | Pending | Branch CI must pass tests, syntax checks and Pages build before merge. No live trading or external data access is introduced. |


## Three-day ASX automation sprint (2026-11-23)

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Scheduled server-side ASX daily scanner | Implemented on `edge-production-remediation-3day` | Opt-in Worker cron path uses the existing DataCedar adapter; symbols limited to 1–3; six-hour provider-call throttle; each new daily bar is processed once. |
| Automated server-side paper account | Implemented on feature branch | Separate operator-wide AUD 500 paper ledger in KV; daily OHLC mark updates and conservative stop-first stop/target exits; no merge with device-local `edge-asx-paper-v1`. |
| On-demand scan and status API | Implemented on feature branch | Authenticated `GET /api/asx/autopilot` and `POST /api/asx/autopilot/scan`, with rate limits. |
| ASX Autopilot UI | Implemented on feature branch | Status, last scan, open paper position count, recent signal outcomes and manual scan trigger. |
| Safety and deterministic regression tests | Implemented on feature branch; CI pending | Disabled-by-default, missing key/storage, secret stays server-side, persistence, idempotent daily bars, corrupt-ledger non-overwrite and default-cost rejection. |
| Live DataCedar verification | Blocked on operator configuration | Must configure Worker secret, symbols, KV and data-use rights; then verify an actual API response. |
| Economically viable paper position sizing | Blocked pending operator decision | Existing AUD 500 capital, 1% risk and minimum AUD 5.50 commission plus GST per side remain unchanged. No strategy/risk gates were weakened. |
| Production deployment | Pending explicit approval | Feature branch only; no merge or deployment performed. |


| Realized paper performance dashboard | Implemented on feature branch | Reports net realized P&L, win rate, profit factor, expectancy, average win/loss, realized drawdown and evidence-sample status; does not imply profitability. |
| Net reward/risk target correction | Implemented on feature branch | Targets are solved to meet the 2:1 net reward/risk gate after modeled entry/exit fees; strategy version is now `ASX_DAILY_TREND_BREAKOUT_NET_RR_V2`. |
| Conservative daily-bar exits | Implemented on feature branch | Stop gaps use the worse daily open, stop wins ambiguous stop/target candles, and the same symbol cannot re-enter on that candle. |

| Completed-session data guard | Implemented on feature branch | Uses exchange-local Sydney date/time, excludes the current session's daily candle until 17:00 Sydney time, and records the last completed bar only. |
| Provider failure visibility | Implemented on feature branch | Bounded DataCedar error and failure count are persisted; failed requests do not advance the successful scan cursor. |

| Next-session/intraday entry fill model | Outstanding | Current paper entry reference is the last completed daily close. It is not an executable next-session fill; implement and validate an intraday/next-session model before treating results as executable forward paper trading. |
| Walk-forward ASX out-of-sample validation | Outstanding | Collect source-verified history and run chronological out-of-sample tests with fees, slippage, corporate-action handling and adequate trade counts; no profitability claim until evidence supports it. |


## 2026-11-25 — AI-assisted ASX research advancement

- Added strict JSON Schema output for the ASX AI reviewer, separate subjective confidence from an uncalibrated win-probability estimate, and SHA-256 provenance fingerprints for the reviewed daily bars.
- Persisted approved review metadata on paper positions and closed trades. Automated daily-bar exits now carry a distinct exit type so calibration diagnostics can exclude manual exits.
- Added chronological holdout Brier/reliability diagnostics. This is evaluation only; no model is trained or automatically recalibrated, and small samples remain insufficient.
- Added fixed-rule expanding-history ASX walk-forward validation using next-session open entries, fee-aware sizing, unchanged portfolio risk limits, conservative stop/gap handling, fold resets and a buy-and-hold reference.
- Added browser research panel and CI syntax checks for the new research modules. All flows remain simulated and source labels remain unverified.
- Operational blocker: the production Worker has DataCedar and OpenAI secret bindings, but the ASX autopilot enable flag and ticker-universe variables are not configured. Confirm DataCedar data-use rights and the intended ticker universe before enabling scheduled scans. API key bindings alone do not prove successful provider retrieval or model invocation.


- Added deterministic cross-ticker candidate ranking by net reward/risk, net target profit and risk-budget utilisation. Uncalibrated AI win probability is deliberately not used as a ranking signal.


## 2026-11-25 — Multi-timeframe crypto breakout engine

- Added isolated `edge-mtf-breakout-strategy.js` with completed-candle daily/four-hour trend filters, three-lookback Donchian breakout voting, spread/volume/volatility gates, risk-based position sizing and deterministic exit calculations.
- Added synthetic-fixture unit tests for signal eligibility, incomplete/gapped data rejection, liquidity/spread fail-closed behaviour, sizing caps and exit rules. Synthetic tests validate implementation only; they are not market performance evidence.
- Added syntax check and README documentation. Engine is not connected to exchange execution, does not generate orders, and remains live-disabled.
- Outstanding before operational paper promotion: verified CoinSpot AUD multi-timeframe data adapter, fee/spread/slippage-aware chronological backtester, execution/fill reconciliation, and forward paper validation.


## 2026-11-25 — CoinSpot-native MTF data connection

- Added CoinSpot Read Only V2 completed market-order history adapter for BTC/AUD and ETH/AUD, using HMAC-SHA512 authenticated requests and the existing serialized nonce queue.
- Aggregates actual CoinSpot completed orders into UTC daily and 4-hour OHLCV bars. Missing intervals remain missing and the strategy rejects non-contiguous history.
- Adds bounded recursive splitting for potentially truncated history windows, per-run request budget, KV persistence, one-day scheduled backfill progression, and authenticated strategy status/manual sync endpoints.
- Strategy status uses current CoinSpot public bid/ask quotes to calculate spread and evaluates only closed, fresh bars. No order is placed; live execution remains disabled.
- Outstanding: run deployed Worker against the actual Read Only key; verify CoinSpot endpoint permissions, historical coverage and rate/volume; complete warm-up; integrate strategy candidates into an isolated paper ledger and validate fee/slippage/fill handling.


## 2026-11-25 — CoinSpot MTF paper runtime remediation

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Production runtime audit | Verified | GitHub CI and Pages production deployment were green on main commit `c031332`; the Worker had the latest backend code from `3cdf9dc` and a 15-minute cron. |
| CoinSpot historical sync | Blocked by provider transport | Production KV showed the history cursor at 2026-08-07, zero accepted BTC/AUD and ETH/AUD candles, and `DATA_OR_SYNC_WARNING`. The stored transport message was generic, so the actual timeout/network cause was not yet distinguishable. |
| Read-only credential verification | Implemented on `edge-production-remediation-coinspot-20261125` | Adds an authenticated `/api/crypto/coinspot/readonly/status` check and restricts the internal adapter to read-only endpoints only. |
| Transport resilience and diagnostics | Implemented on feature branch | One bounded retry uses a fresh nonce/signature; 15-second request timeout and explicit transport error codes. |
| Paper risk controls | Implemented on feature branch | Round-trip fee/slippage-aware stop-risk sizing, immediate bid-side mark-to-market after entry, and daily-loss accounting that includes open mark-to-market losses. |
| Warm-up position management | Implemented on feature branch | Current BTC/AUD and ETH/AUD quotes are fetched even before candle warm-up completes, so existing paper positions can still be marked and stopped; regression tests cover this path. |
| Live trading safety | Preserved | No order, cancel, withdrawal or transfer route is added. No live-trading safety flag or secret is changed. |
| Runtime promotion | Pending branch CI and deployment verification | Do not claim CoinSpot retrieval is operational until the read-only status check succeeds and KV contains validated, non-empty BTC/AUD and ETH/AUD history. |


## 2026-11-25 — CoinSpot MTF subrequest and history-integrity remediation

- Production KV confirms the CoinSpot Read Only `/status` probe authenticates and recent live BTC/AUD and ETH/AUD order history is available. The scheduled paper runner was exceeding Cloudflare's per-invocation subrequest ceiling while attempting four UTC backfill days per scan.
- Reduced scheduled work to one UTC backfill day per 15-minute invocation (approximately 30 hours for a 120-day warm-up before retries), capped recursive history requests at 16 per market/day, and reduced redundant provider probes to once per 24 hours.
- Added a fail-closed schema diagnostic: a non-empty provider response that yields zero valid normalized trades now blocks the sync instead of silently advancing the history cursor. Diagnostics expose only field-validity booleans.
- Regression coverage verifies one-day progression, bounded call counts, non-advancement on invalid non-empty rows, and paper-only safety.
- Remaining blocker: production history still contains sparse candles and historical responses require fresh runtime verification after this branch is tested and deployed. No strategy signal or paper entry is permitted until each market has the required fresh, contiguous history.


## 2026-11-25 — CoinSpot partition-window integrity

- The first post-deployment production scan advanced one day without exceeding the Worker subrequest ceiling, but it still accepted zero historical trades for both markets despite raw completed-order responses. The full-day responses were at/near the 500-per-side cap, while recursive epoch sub-day windows yielded no accepted trades.
- Added a two-window 12-hour epoch probe for each market, including in-range and out-of-range trade counts. The probe is forced once after deployment, then remains on the 24-hour cadence.
- Added fail-closed checks for saturated daily windows whose child partitions produce no accepted trades (`COINSPOT_HISTORY_PARTITION_EMPTY`) and for responses containing trades outside the requested UTC window (`COINSPOT_HISTORY_RANGE_MISMATCH`). The date cursor cannot advance in either case.
- Reduced the per-market/day recursive request ceiling to 15 to reserve subrequest headroom for the once-daily partition probe and existing scheduled services.
- Remaining blocker: the next production scan must show non-empty, correctly time-bounded epoch partitions before any historical candles can be considered complete. Strategy signals and paper entries remain blocked until the full 110 daily / 210 four-hour candle requirements are met.


## 2026-11-25 — Recovery of legacy skipped history dates

- Production state showed the 2026-08-19 and 2026-08-20 batches had non-empty raw CoinSpot order arrays but zero accepted trades. The first remediation had already advanced the cursor through those dates, so simply fixing future partitions would leave a historical gap.
- Added a one-time legacy-state migration: when an old batch has raw rows but zero accepted trades and no `lastBatchDate` marker, rewind the cursor to the day before the last processed date. This replays the suspect date and the previously skipped final date in order.
- Persist a rewind marker before any provider request so a timeout cannot repeatedly move the cursor backwards. Every successful sync now records `lastBatchDate`.
- Added regression coverage for the exact production-shaped legacy state and verified the cursor replays 2026-08-19 first without enabling live trading.


## 2026-11-25 — Isolate CoinSpot scheduled workload

- The 10:00 UTC production scan confirmed the daily partition probe plus Binance's ten-symbol scan could still exceed the Worker invocation's 50-subrequest ceiling. The probe recorded BTC/AUD's full-day history as valid but both 12-hour epoch windows as empty; ETH/AUD diagnostics were interrupted by the same subrequest limit.
- Isolated scheduled workloads: UTC :00 runs Binance/ASX/prediction scans; UTC :15, :30 and :45 run CoinSpot MTF alone. This preserves the other research engines while giving CoinSpot three daily-backfill slots per hour (one UTC day per 20-minute average slot; ~40 hours for 120 days, ~32.3 hours for the current 97-day backlog).
- Added deterministic dispatch tests for all quarter-hour slots and missing CoinSpot credentials.
- Remaining data blocker: numeric epoch sub-day filters returned zero rows despite valid full-day BTC/AUD history. Next diagnostic pass must test string-epoch and millisecond-epoch representations before accepting any historical candles.

- Added diagnostic comparisons for numeric epoch seconds, stringified epoch seconds and epoch milliseconds across both 12-hour windows. These alternate representations are not used for candle generation until a probe confirms in-range trades.

- Backfill now retries empty numeric-epoch partitions with stringified epoch seconds and millisecond epoch values, accepting only non-empty responses whose normalized trades all fall inside the exact requested UTC interval.

- Production probe confirmed millisecond epoch windows return in-range trades for BTC/AUD and ETH/AUD; numeric and string seconds returned empty. Sub-day backfill now uses milliseconds first, with seconds-based fallbacks retained only for empty responses.


## 2026-11-25 — Full-window history integrity rebuild

- The 10:30 UTC production scan proved millisecond epoch partitions work: BTC/AUD recovered 1,642 valid trades and created one daily plus six four-hour candles; ETH/AUD recovered 602 trades and created one daily plus six four-hour candles. The cursor advanced to 2026-08-20 with no sync error.
- Earlier four-day legacy batches had run under the defective parent-partition logic, so reprocessing only 2026-08-19 and 2026-08-20 could leave older gaps. Added a one-time full rebuild from the original `today - 120` start date (2026-07-28 for this run).
- The migration clears only derived BTC/ETH candles and history trade counters, preserves the paper ledger and all safety controls, persists its marker before network requests, and replays from the start date. Expected maximum cadence: ~40 hours for the 121 inclusive dates at three CoinSpot slots/hour.
- Regression test verifies the full rebuild starts at 2026-07-28, clears stale derived history, and leaves `liveTradingEnabled=false`.


## 2026-11-26 — Explicit paper-only marker for the automated CoinSpot MTF ledger

- Added a persisted `paperOnly: true` marker to new and updated AUD MTF paper accounts.
- Legacy accounts with no marker remain readable and are upgraded on the next scan; an explicit false marker is rejected without resetting the ledger.
- The existing `liveTradingEnabled: false` requirement is unchanged. No CoinSpot order, withdrawal or transfer route, credential or safety flag was added or enabled.
- Regression coverage verifies account creation, legacy migration and rejection of a false paper-only marker.


## 2026-11-26 — Enforce exact CoinSpot AUD pair identity

- Paper entries and open-position marks now require matching market and quote pair identifiers for BTC/AUD or ETH/AUD.
- Persisted open positions and closed trades with a non-AUD pair label fail ledger validation rather than being accepted or reset.
- Added regressions for BTC/USDT and ETH/USDT pair mismatches. Fees, slippage, sizing, stops, loss limits and live-trading safety flags remain unchanged.

## 2026-11-26 — ASX/crypto research and paper-ledger hardening

- Added explicit paper-only markers to ASX and automated crypto paper ledgers. Legacy missing markers are upgraded additively without resetting portfolio state; explicit false markers are rejected without overwriting the stored ledger.
- Bound ASX AI review fingerprints to candidate metrics plus reviewed daily bars, and made review IDs model-version-specific to prevent calibration samples from being merged across model versions.
- Added Wilson 95% uncertainty intervals to ASX probability calibration and descriptive subjective-confidence bands. Confidence bands are not treated as probability calibration.
- Added a consolidated out-of-sample strategy comparison for the existing crypto EMA, adaptive-regime, breakout and trend-following variants. The common screen is a research filter, not a profitability claim; timeframes and risk settings differ.
- Reworked automated USDT paper candidate ranking to use modeled net stop risk and net target reward after fees, spread and slippage, with sizing constrained by both per-trade risk and remaining daily-loss capacity.
- Missing candidate prices now remain retryable; valid priced candidates blocked by an existing position or daily-loss stop are consumed to prevent stale entry. Added closed-trade feedback metrics and surfaced ranking/feedback in the crypto panel.
- Added regression tests for migration safety, model-version identity, calibration uncertainty, strategy comparison, risk sizing, missing-price retries, feedback metrics and the Worker API/asset paths.
- Production merge/deploy remains gated on the full GitHub CI test, syntax and Pages build checks.


## 2026-11-26 — CoinSpot MTF zero-trade gap diagnostics

- Production history reconciliation found the ETH/AUD four-hour interval 2026-11-22 16:00–20:00 UTC absent from the candle series while the 22 November daily trade count exactly matched the sum of all stored four-hour trade counts (144).
- Added explicit `CONFIRMED_NO_TRADES` versus `UNVERIFIED_GAP` diagnostics. A confirmed zero-trade interval is not a missing provider batch, but it still breaks the fixed four-hour time series.
- Kept the 210-contiguous-four-hour-candle readiness gate unchanged. No carry-forward, interpolation or synthetic OHLCV candle is created.
- Added regression coverage for exact daily/four-hour trade-count reconciliation and for gaps with insufficient metadata. Paper execution and all live-trading safety flags remain unchanged.


## 2026-11-26 — CoinSpot MTF pullback entry and completed-candle stop timing

- Added a second deterministic entry path: a bullish four-hour EMA20 reclaim following a completed close at/below the prior EMA20. The daily trend, four-hour EMA50/EMA200 trend, positive long-term slope, spread, positive volume and volatility checks remain mandatory.
- Kept the Donchian breakout path and record the selected entry model in the paper position and closed-trade ledger.
- Corrected trailing-stop high-water tracking so it advances only from a completed four-hour close after the simulated position opened; live quotes can trigger but cannot tighten the stop using an unfinished candle.
- Added regression tests for pullback entries, invalid trigger flags, and completed-candle stop timing. Fee/slippage assumptions, position sizing, daily loss limit and all live-trading safety flags remain unchanged.


## 2026-11-26 — CoinSpot MTF quote and ledger integrity

- Added a second execution-layer spread check that recomputes the executable bid/ask spread from the midpoint instead of trusting the signal payload. Understated, missing or inconsistent spread metadata is rejected before sizing.
- Strengthened persisted-ledger validation for open-position cost/fee reconciliation, positive stop and ATR values, high-water/trailing-stop consistency, ISO timestamps, and closed-trade net P&L/fee/price/quantity fields.
- Invalid KV ledger records remain fail-closed and are not reset. No entry thresholds, fee/slippage assumptions, position sizing, stops, daily-loss limit or live-trading safety flags were relaxed or changed.
- Added regression tests for spoofed spread metadata and malformed persisted position/closed-trade accounting.


## 2026-11-26 — CoinSpot MTF realized P&L reconciliation

- Closed-trade net P&L must reconcile to quantity, executable entry/exit prices and recorded fees within cent-rounding tolerance. Finite but inconsistent ledger values fail closed.
- The persisted daily-loss value must cover all realized losses from the ledger's current UTC day, preventing a malformed KV record from understating the daily-loss circuit.
- No strategy thresholds, simulated capital, fees, slippage, allocation, stops, loss limit or live-trading safety flags were changed.

- The ledger UTC day must match its update timestamp before daily-loss reconciliation; mismatched day metadata fails closed.


## 2026-11-27 — CoinSpot MTF daily-loss rollover and monotonic scan clock

- [x] Preserve the last validated open-position unrealized loss across UTC midnight when a quote is unavailable; recalculate from the next valid quote.
- [x] Validate persisted daily loss against current-day realized losses plus the retained open-position unrealized loss.
- [x] Reject backdated paper scan clocks before CoinSpot history synchronization, preserving the existing history cursor, ledger and status records.
- [x] Add regression tests for stale-quote day rollover, understated daily-loss metadata, direct backdated ledger processing and scheduled-runner no-write behavior.
- Risk limits, capital, fees, slippage, position sizing, stops, entry gates and all live-trading safety flags remain unchanged. This remains simulated paper trading only.


- Legacy MTF ledgers without a risk-accounting version are migrated additively on the next scan; version 2 requires persisted daily loss to cover realized and retained open-position losses. No cash, position or trade history is reset.


## 2026-11-27 — ASX AI provenance, model identity and calibration hardening

- [x] Bind each ASX AI review to the DataCedar source URL, retrieval timestamp, ASX/AUD denomination, daily timeframe, raw adjustment mode, historical-data classification, symbol universe and provider row count.
- [x] Include provider metadata, deterministic candidate metrics and the reviewed daily bars in the SHA-256 evidence fingerprint; require the full fingerprint in the review ID and at paper-position opening.
- [x] Record requested model alias separately from the provider-returned model ID, the provider response ID, review-policy version, request-start time and completion time. Paper opening cannot be backdated to the beginning of a slow model call.
- [x] Separate chronological calibration cohorts by both actual model identity and review-policy version. Legacy records remain explicitly grouped as unversioned; no mixed-cohort metric is pooled.
- [x] Require substantive thesis and counter-thesis text in strict structured AI output. Invalid source metadata, missing provider rows or malformed analysis fail closed before a paper candidate can be approved.
- Deterministic risk, fee, sizing, cash-reserve, price and paper-only controls remain authoritative. AI probability remains uncalibrated and is not a ranking input. Provider source verification and data-use rights remain unverified; scheduled ASX paper scanning stays disabled unless the operator has explicitly configured and authorised it.
- [x] Extend the same model-version and review-policy audit to crypto research reviews: retain the full validated-dataset SHA-256, requested alias, provider-returned model ID, response ID and request/completion timestamps. User-supplied/external OHLCV provenance remains explicitly unverified.
- [x] Correct crypto strategy comparison so netPnlQuote remains a quote-currency amount and returnPct comes only from the strategy percentage metric; missing percentage data remains null rather than being mislabeled as P&L.
- [x] Scale the crypto walk-forward buy-and-hold reference allocation with starting capital and calculate account-level percentage return against that capital, keeping benchmark quote P&L and percentage return in separate units.


## 2026-11-27 — MTF risk ranking, AI provenance and ASX session integrity

- [x] Cap each CoinSpot MTF entry's fee/slippage-adjusted stop-risk budget by both the existing 0.5% equity budget and the remaining AUD 3 daily-loss headroom. A candidate that cannot support the AUD 10 minimum notional is blocked without consuming its signal.
- [x] Replace breakout-vote-only ordering with deterministic risk-budget-use, executable-spread, modeled-cost, breakout-vote, long-trend and signal-age ranking. Persist the scan-relative rank and entry-time risk/cost evidence additively in the paper ledger and closed trades.
- [x] Add descriptive paper-trade feedback grouped by entry model, including sample size, win rate, profit factor, average spread, risk-budget use and retained-history completeness. Small samples remain explicitly insufficient; no predictive edge or profitability is inferred.
- [x] Version the CoinSpot MTF AI veto by requested model and review-policy version. Bind reviews to SHA-256 signal, history-completeness and quote-spread evidence; retain provider model/response identity, request/completion times, quote observation time and explicit unverified-source status. Cached records are checked against current evidence.
- [x] Fail closed on stale/future signal or quote clocks, missing contiguous-history counts, malformed provider identity, invalid structured output, oversized response, timeout, cache failure or invalid provenance. The AI review is qualitative/advisory and cannot set probabilities or override deterministic controls.
- [x] Expose candidate rank/risk/cost evidence, AI model/policy/fingerprint/source status and entry-model feedback in the dashboard.
- [x] Reject duplicate Australia/Sydney session dates in ASX walk-forward input, even where timestamps differ.
- Regression tests added for daily-loss headroom, risk/spread ranking, feedback completeness, MTF AI review cache/provenance/failure paths, missing history counts and duplicate Sydney sessions.
- Validation boundary: latest Pages preview deployment succeeded, but the Pages project has an empty build command. GitHub Actions workflow-run retrieval returned no records, so npm test, npm run check and npm run build:pages are not verified. PR #81 remains draft/unmerged; no Worker or production Pages deployment was made.
- All trading remains simulated. No broker credentials, live order routes, real-money execution or user-data resets were introduced.


## 2026-11-27 — CoinSpot MTF KV read-after-write consistency

- [x] Pass the validated in-memory history state from the completed read-only sync batch directly into strategy evaluation, avoiding an immediate KV re-read that can observe an older edge-cache value.
- [x] Add historySyncConsistency telemetry so the runtime reports whether the strategy consumed the same sync timestamp and cursor.
- [x] Fail closed for new entries and AI review when history sync is missing, invalid, unsuccessful or inconsistent. Continue retrieving public AUD quotes so existing paper positions retain quote/stop/daily-loss management.
- [x] Add regression tests for the single-read snapshot handoff, sync-error blocking and protective exits while entry creation is disabled.
- [x] Keep the A$100 paper ledger, validated BTC/AUD and ETH/AUD inputs, fee/slippage assumptions, position sizing, stops, daily-loss cap and live-trading safety flags unchanged.
- Validation: awaiting GitHub CI and post-merge Worker/Pages deployment verification. No real CoinSpot order, withdrawal or transfer was submitted.


## 2026-11-27 — CoinSpot MTF KV 429 retry resilience
- [x] Replace the single transient 429 retry with three bounded exponential backoff retries (1.2s, 2.4s and 4.8s plus jitter) while retaining per-isolate write serialization and the minimum per-key write interval.
- [x] Keep persistent quota failures fail-closed; no history cursor, paper ledger or risk settings are reset and no new entry or AI review is permitted on a sync error.
- [x] Add regression coverage for repeated transient 429s, serialized writes and persistent quota failures.
- Production telemetry recorded one KV PUT 429 scan at 2026-11-27 04:30 UTC. Subsequent scans at 07:15, 07:30 and 07:45 UTC completed four-day batches without a sync error. This retry change improves resilience but does not claim Cloudflare's external write quota is eliminated.


## 2026-11-27 — CoinSpot MTF global sync lease duration

- [x] Increase the private Durable Object paper-sync lease from 10 to 20 minutes. The configured four-day backfill can issue up to 24 read-only requests; two bounded 15-second attempts per request yield a 12-minute worst-case retry envelope, so the previous lease could expire while a slow scan still held pending history/ledger writes.
- [x] Add a regression test proving the lease remains exclusive beyond 15 minutes, becomes reclaimable after 20 minutes, and an expired owner cannot release a successor's lease.
- [x] Preserve owner-only release, scheduled overlap skip, manual HTTP 409 behavior, paper-only execution, and all existing risk controls.
- Validation: GitHub Actions branch CI passed on commit `8e3b144c` (deterministic tests, JavaScript syntax, ASX module checks and Pages build). Production deployment verification pending.
- Production runtime at 2026-11-27 10:15 UTC: backfill advanced through 2026-10-05, with 70/110 validated daily candles for each market; 53 daily and 54 four-hour cached dates remain unverified. The history/strategy snapshot timestamps and cursors match. BTC spread was 20.45 bps; ETH spread was 64.39 bps, above the unchanged 50 bps entry ceiling. The A$100 ledger remained flat with zero positions and zero completed trades.



## 2026-11-27 — CoinSpot MTF readiness remediation

- Increase the bounded paper-scan history request allowance from 20 to 30 total requests (still capped at 15 per AUD market) to reduce repeated scans on saturated CoinSpot history days.
- Keep the provider-probe reduced-budget guard intact.
- Continue excluding cached candles that do not reconcile to the completed-order date ledger, but do not let excluded stale cache tails block signals built solely from validated contiguous candles.
- Keep the 110 daily / 210 four-hour warm-up, spread ceiling, sizing, daily loss limit, paper-only ledger and live-order lock unchanged.
- Regression coverage added for sufficient validated history with stale unverified cache tails.


## 2026-11-28 — CoinSpot MTF canonical ledger identity

- [x] Require open-position IDs to equal the canonical `<coin>-<signalAt>` identity generated by the paper engine.
- [x] Require closed-trade IDs to retain the same canonical market/signal identity; reject malformed or missing IDs.
- [x] Reject a closed trade whose optional strategy provenance names a strategy other than `EDGE_MTF_DONCHIAN_ENSEMBLE_V1`.
- [x] Add regression coverage for corrupted open-position IDs, closed-trade IDs and strategy attribution.
- Risk settings, signal thresholds, fee/slippage assumptions, stops, loss limits and live-trading safety flags are unchanged.


## 2026-11-28 — CoinSpot MTF ledger tenancy documentation

- [x] Correct README: the scheduled MTF paper account is deployment-wide/global, not partitioned by Cloudflare Access subject.
- [x] Add an operational smoke-check item to prevent accidental multi-user assumptions.
- [ ] If multi-user access is required, design and test subject-scoped paper ledgers and locks before widening the Cloudflare Access policy. Keep the scheduled paper engine and every account paper-only.


## 2026-11-28 — CoinSpot global-ledger operator isolation

- [x] Confirmed the scheduled MTF ledger and authenticated history/status are deployment-wide global KV records, not per-Access-user accounts.
- [x] Added a fail-closed Worker operator gate requiring verified Access email to match the `COINSPOT_MTF_OPERATOR_EMAIL` secret for global MTF ledger, shared strategy/history, and private CoinSpot account routes.
- [x] Added regression coverage for missing configuration, missing/mismatched identities, operator access, and paper-only ledger preservation.
- [x] Verified the production Worker Access application no longer allows all Cloudflare account members; its remaining allow policies are restricted to the owner email. The Pages Access application is also owner-email-only.
- [x] Verified the production Worker exposes the `COINSPOT_MTF_OPERATOR_EMAIL` secret binding (the secret value is not readable and was not exposed).
- [ ] Exercise the production Worker routes with an authenticated operator JWT and a mismatched identity to verify the Worker-level email comparison and HTTP 403 behaviour end-to-end.
- Paper-only execution, read-only CoinSpot credentials, fee/slippage, sizing, stops, loss limits and live-trading safety flags are unchanged.


## 2026-11-28 — Fail closed on mixed malformed CoinSpot history rows

- [x] Reject malformed BTC/AUD or ETH/AUD completed-order rows even when the same response also contains valid rows; do not silently turn a partial provider response into a completed history day.
- [x] Reject rows without a usable market identity so an unclassified record cannot enter the AUD trade tape.
- [x] Add unit and end-to-end scheduled-paper regression coverage proving the history cursor remains on the affected date, no derived candles are written, new entries/AI review are blocked for that scan, and paper-only/live-disabled flags remain intact.
- This hardening does not alter strategy thresholds, fees, slippage, position sizing, stops or loss limits. Existing-position quote-driven protective management remains available during a history-sync warning.


## 2026-11-28 — Reconcile CoinSpot MTF cron documentation with production

- [x] Confirmed the deployed Worker cron is `*/5 * * * *`; the scheduler runs CoinSpot MTF at UTC minutes :05 through :55 in five-minute increments and reserves :00 for the other scheduled engines.
- [x] Verified production telemetry for Worker version 175: the 07:05 UTC scheduled invocation completed `COINSPOT_MTF_SCAN` successfully; the 07:00 UTC cron tick did not start an MTF scan.
- [x] Updated the operational README and smoke checklist to describe eleven MTF slots per hour and the four-day-per-slot maximum (up to 44 history dates per hour).
- [x] Added a regression test that keeps the operational schedule documentation aligned with the tested scheduler predicate.
- The schedule, history request limits, strategy gates, fees, slippage, sizing, stops, daily-loss circuit and paper-only/live-disabled flags are unchanged.


## 2026-11-28 — Persisted CoinSpot MTF candle numeric integrity

- [x] Validate persisted daily and four-hour OHLCV values as actual finite JSON numbers with positive prices/volume, positive integer trade counts and coherent high/low ranges before a UTC date is marked validated.
- [x] Reject booleans, arrays and numeric strings instead of allowing JavaScript `Number()` coercion to turn malformed cached values into market prices.
- [x] Apply the same strict numeric boundary to the deterministic Donchian and early-reversal shadow strategy validators.
- [x] Add regression coverage for malformed daily and four-hour cached candles while preserving matching date trade counts; affected dates are withheld and cannot generate signals.
- No history is synthesized or repaired by coercion. No strategy thresholds, entry gates, fee/slippage assumptions, sizing, stops, daily-loss limits or live-trading safety flags are changed. Paper-only execution remains enforced.


## 2026-11-28 — CoinSpot MTF public quote numeric integrity

- [x] Replace broad JavaScript `Number()` coercion for CoinSpot public bid/ask/last with a strict parser accepting finite JSON numbers or plain positive decimal strings only.
- [x] Reject booleans, arrays, hexadecimal-style values and non-positive quote prices before spread calculation; a malformed quote cannot create a deterministic candidate or paper entry.
- [x] Add regression coverage for decimal-string compatibility and malformed quote rejection while keeping the quote unavailable and live trading disabled.
- Public quote validation is separate from historical OHLCV validation. No strategy thresholds, fee/slippage assumptions, sizing, stops, daily-loss limits or live-trading safety flags are changed. No real order, withdrawal or transfer is submitted.


## 2026-11-28 — Shared CoinSpot quote validation across paper routes

- [x] Centralize strict bid/ask/last validation and use it in the automated MTF strategy plus per-user paper mark, open and close routes.
- [x] Reject malformed or crossed books before a simulated fill, stop check or account mark; preserve the existing paper ledger when the quote is invalid.
- [x] Add regression coverage for decimal strings, coercible values, non-positive prices, arrays and inverted bid/ask books.
- No exchange order route, trading credential, strategy threshold, fee/slippage assumption, sizing rule, stop or daily-loss limit is added or changed. Live trading remains disabled and CoinSpot credentials remain read-only.


## 2026-11-29 — Canonical authoritative CoinSpot MTF ledger clock diagnostics

- [x] Distinguish a missing or non-canonical authoritative account `updatedAt` from general ledger corruption before any scheduled history sync or ledger write.
- [x] Return an explicit HTTP 409 ledger-clock diagnostic from the paper GET and scheduled scan paths while preserving all existing KV values.
- [x] Add integration regression tests for both GET and scheduled execution using parseable RFC-style timestamps that JavaScript `Date.parse` accepts but the canonical UTC clock policy rejects.
- [x] Extend the operator smoke checklist to cover authoritative account clocks separately from status-snapshot clocks.
- No market-data, signal, AI, fee, slippage, sizing, stop, daily-loss or live-trading safety setting was changed. Paper-only remains enforced.


## 2026-11-29 — Signed Cloudflare Access JWT coverage for the CoinSpot MTF operator gate

- [x] Extend the generated-RSA/JWK integration fixture to call the actual Worker GET /api/crypto/coinspot/mtf-paper route without injecting ctx.access.
- [x] Verify a correctly signed owner-email JWT (case-insensitive comparison) can read the AUD 100 paper-only snapshot, while valid non-operator and missing-email JWTs receive HTTP 403.
- [x] Verify wrong-audience and invalid-signature JWTs receive HTTP 401, oversized subjects fail closed, and read/denied requests do not mutate KV.
- [x] Inspect Cloudflare Access application policies: Worker and Pages apps are owner-email-only; no broad account-member allow policy exists. The Worker app has two equivalent owner-only allow policies (one reusable).
- [ ] Complete the production browser-session GET check during an authenticated owner session; no Access JWT is captured or persisted by automation.
- No strategy thresholds, history, provider credentials, fees, slippage, sizing, stops, daily-loss limits, or live-trading safety flags were changed. Paper-only remains enforced.


## 2026-11-29 — Exclude four-hour candles that straddle MTF paper entry

- [x] Tighten trailing-stop high-water updates so only a completed four-hour candle with its UTC start boundary at or after the position's `openedAt` can advance the high-water mark.
- [x] Add a regression test proving a candle that starts before entry and closes after entry is ignored, while the next fully post-entry candle can update the trailing stop.
- [x] Document the candle-boundary rule and add production smoke checks for protective-stop independence.
- No entry thresholds, AI gates, historical-data rules, fees, slippage, position sizing, stop distances, daily-loss limits or live-trading safety flags were changed. Paper-only remains enforced.


## 2026-11-29 — Align CoinSpot MTF dashboard schedule copy

- [x] Replace the stale 15-minute history-panel cadence with the deployed five-minute MTF slots (:05 through :55 UTC); :00 remains reserved for other scheduled engines.
- [x] Add an interface regression test that scopes the assertion to the CoinSpot MTF history panel and rejects the old 15-minute wording.
- [x] Add an operator smoke-check item for the visible schedule notice.
- The Worker scheduler and its cadence were not changed. No strategy, AI gate, data-validation rule, fee/slippage assumption, position sizing, stop, daily-loss limit, ledger value or live-trading safety flag was changed. Paper-only remains enforced.


## 2026-11-29 — Remove unused CoinSpot order-coordination surface

- [x] Removed the public Worker routes for per-user nonce allocation and order-intent idempotency; the MTF history/ledger sync lease remains the only public-code use of the Durable Object binding.
- [x] Removed the Durable Object nonce and order-intent reservation/completion handlers. The coordinator now supports only its internal paper-sync acquire/release paths; all other paths fail closed.
- [x] Added regression tests proving the retired Worker and Durable Object paths return 404, do not call the coordinator, and do not mutate coordinator storage. Existing global sync-lease serialization, ownership and expiry tests remain.
- [ ] Verify GitHub CI, Cloudflare Worker/Pages deployments, scheduled MTF runtime, CoinSpot history and KV/ledger consistency after merge.
- No CoinSpot orders, withdrawals or transfers were submitted; no live-trading safety flags or read-only credentials were changed.


## 2026-11-29 — ASX walk-forward temporal and risk-evidence hardening

- [x] Timestamp each historical signal as available only after 17:00 Australia/Sydney on its session date, using timezone-aware conversion across daylight-saving changes; require that the next-bar timestamp follows that close and record the signal-availability timestamp with each simulated trade.
- [x] Reject coerced OHLC values in walk-forward input. Only finite JSON numbers are accepted; numeric strings, booleans and arrays cannot silently become market prices.
- [x] Correct close-to-close drawdown accounting so a candle close after an intraday stop/target fill cannot create a fictitious equity peak.
- [x] Add conservative high-to-low adverse drawdown using OHLC ranges, modeled exit costs and stop-first/gap-aware simulated fills; use adverse drawdown in the research-screen assessment.
- [x] Make the research screen use the worst fold's adverse drawdown (not only the mean) and require positive returns in at least two-thirds of folds before a strategy can advance.
- [x] Require a valid buy-and-hold benchmark in every fold before publishing a mean benchmark return or allowing the strategy comparison screen to advance. Partial benchmark coverage is explicitly reported and forces a NOT_PROVEN assessment once the minimum trade count is met.
- [x] Display benchmark coverage, close-mark drawdown and adverse drawdown in the ASX research UI.
- Regression tests added for Sydney 17:00 close timing in standard/daylight time, malformed numeric OHLC, incomplete benchmark coverage, post-exit close accounting and adverse drawdown ordering.
- Validation boundary: source changes are isolated on `edge-asx-walkforward-integrity-20261129`; CI, syntax checks and Pages build must pass before merge or deployment. No source/licensing verification or profitability claim is implied.
- All changes are historical research and simulated paper-only behavior. Existing localStorage keys, portfolio ledgers and Worker KV records are not reset or migrated.
- [x] Cloudflare Pages project build configuration is persisted as `npm run build:pages` with `dist` as the output directory; the next branch preview must confirm the Cloudflare-side build. Production branch remains `main`.


## 2026-11-29 — Crypto walk-forward capital and timing integrity

- [x] Pass each configured fold's virtual starting capital into the deterministic simulator; scale the 1% equity risk budget, 3% daily realised-loss pause, 50% allocation cap and 50% cash reserve to that capital instead of silently using AUD/quote 100 defaults.
- [x] Calculate fold return and drawdown from the same configured starting equity and preserve exact realized P&L before display rounding.
- [x] Defer the entry mark until the next hourly candle opens; a signal candle cannot show a position that has not yet been entered.
- [x] Record signal time, hourly signal-availability time and next-hour entry time on each simulated trade.
- [x] Reject non-numeric OHLCV coercions and require contiguous hourly data for both the 70/30 backtest and chronological walk-forward.
- [x] Require complete buy-and-hold benchmark coverage, positive returns in at least two-thirds of folds and worst-fold drawdown below the 10% research screen before advancing.
- [x] Expose configured capital, benchmark coverage, positive-fold count and worst-fold drawdown in the crypto research UI.
- Regression tests added for custom capital accounting, strict candle types, missing hourly intervals, signal/entry chronology and UI diagnostics.
- Validation pending CI and Pages preview. No data source is newly connected or independently verified; no profitability claim is made.
- All crypto behavior remains deterministic historical simulation and paper-only research. No broker credentials, live order routes or real-money execution were added.


## 2026-11-29 — Strict timestamp and numeric validation for crypto research imports

- [x] Require explicit ISO-8601 timestamps with a timezone designator for direct crypto research candle arrays and timestamp-based CSV imports; reject locale-style, timezone-less, impossible calendar, invalid clock and invalid offset values.
- [x] Normalize accepted explicit-offset timestamps to canonical UTC before chronological and contiguous-hourly checks.
- [x] Restrict CSV numeric cells to finite decimal tokens; reject hexadecimal-style coercions rather than treating them as OHLCV prices.
- [x] Add regression tests for rejected ambiguous timestamps, valid UTC-offset equivalence and malformed numeric tokens.
- Research and CSV ingestion only: no MTF entry thresholds, paper ledger, fee/slippage settings, sizing, stops, loss limits, live-execution settings or credentials are changed.
- [x] GitHub CI after merge passed: 461 tests, zero failures; JavaScript syntax checks and static Pages build passed.
- [x] Cloudflare Worker deployment #222 succeeded for commit `8e55b49c3703b76c351c655dd5227f9515223b60`; Worker v198 (`34aac602-9bbb-4543-8650-70aca4c46641`) received 100% production traffic.
- [x] Cloudflare Pages production deployment `4088e9a7-9069-4c3d-867d-1469c0616740` completed successfully for the same commit.
- [x] Verified a real scheduled MTF execution on Worker v198 at `2026-11-29T01:15:40.102Z`: outcome `ok`, 2,846 ms wall time, 63 ms CPU, two history requests, `COLLECTING_LIVE_DAY`, and no runtime error.
- [x] Verified persisted paper account/status reconciliation: 17 fields compared, zero mismatches; history and strategy revisions match exactly.
- The first paper trade remains correctly blocked by bearish daily/four-hour trends, negative long-term slopes and absent entry triggers on both BTC/AUD and ETH/AUD. No profitability claim is made.


## 2026-11-29 — Structured CoinSpot MTF scheduled failure telemetry

- [x] Replace the unstructured scheduled-scan error string with a JSON `COINSPOT_MTF_SCAN_ERROR` event carrying a canonical UTC failure timestamp, bounded message, optional allowlisted error code and HTTP status, and explicit paper-only/live-disabled markers.
- [x] Keep overlapping Durable Object lease contention as the distinct `COINSPOT_MTF_SCAN_SKIPPED` event; rethrow genuine scan failures so Cloudflare Cron Events still mark the invocation as failed.
- [x] Add a regression test that injects a KV read failure, validates the structured event and proves the configured CoinSpot read-only key and secret are absent from the log payload.
- [x] Document the Cloudflare Observability event and operator smoke-check.
- This is observability-only. It does not change history retrieval, signal evaluation, AI approval, paper ledger contents, fee/slippage, position sizing, stops, loss limits, CoinSpot permissions or live-trading safety flags.


## 2026-11-29 — CoinSpot MTF scheduled error redaction

- [x] Redact configured CoinSpot read-only credentials and common bearer/API-key/signature/nonce/JWT/long-hex token patterns from scheduled scan diagnostics.
- [x] Propagate only a sanitized Error to Cloudflare Cron Events while preserving the failure outcome and allowlisted code/status.
- [x] Add a regression test proving both structured telemetry and the propagated Cron error omit injected key, secret, HMAC-signature and bearer-token values.
- No history, strategy, AI, ledger, fee/slippage, sizing, stop, loss-limit, exchange permission or live-trading safety setting was changed.


## 2026-11-29 — Harden CoinSpot MTF performance fee evidence

- [x] Require finite, non-negative numeric entry and exit fee evidence before a retained close contributes to MTF trade statistics, fee totals or rolling P&L.
- [x] Exclude malformed fee records instead of coercing them to zero-cost fills; expose invalid and future-dated close counts and an explicit performance-data integrity status.
- [x] Mark descriptive feedback and rolling/statistical samples incomplete when malformed retained closes are excluded.
- [x] Update the dashboard note so excluded malformed or future-dated records are not described as an ordinary 200-trade retention limit.
- [x] Add regression coverage for string/array fee coercion and future-dated as-of filtering.
- Reporting-only hardening. No strategy thresholds, history requirements, paper-ledger mutation, execution costs, position sizing, stops, loss limits, CoinSpot permissions or live-trading safety flags were changed. No live orders, withdrawals or transfers were submitted.


## 2026-11-29 — MTF rolling-window completeness and deployment trigger

- [x] Make rolling 24-hour, 7-day and 30-day P&L unavailable whenever the retained close set is capped at 200 records or contains malformed/future-dated records; do not publish a partial window as a valid total.
- [x] Add regression assertions for capped and future-dated retained close sets, alongside existing malformed-fee and as-of snapshot tests.
- [x] Ensure the dashboard renders unavailable rolling P&L as an em dash and withholds headline account metrics for incomplete as-of snapshots.
- [x] Add `coinspot-mtf-performance.js` to the Worker deployment path filter so future reporting-only changes cannot be merged without triggering a Worker deployment.
- The change is reporting/deployment integrity only. Strategy gates, CoinSpot data selection, fees, slippage, sizing, stops, daily loss limits, paper-ledger writes and live-trading safety flags are unchanged. No real orders, withdrawals or transfers are submitted.

## 2026-11-29 — Paper-only CoinSpot Worker deployment boundary

- [x] Extend Durable Object negative-route tests to reject order placement, withdrawal and transfer paths without mutating coordinator storage.
- [x] Extend public Worker route tests to reject CoinSpot live-order, order, withdrawal and transfer paths without invoking the Durable Object.
- [x] Extend the deployment-boundary regression test to recursively traverse local static imports, re-exports and literal dynamic imports from Wrangler's production entrypoint; require the MTF paper/history modules and reject any reachable dormant live CoinSpot helper. Keep the private API allowlist pinned to read-only endpoints.
- [x] GitHub EDGE CI run #1730: 470 tests passed, zero failures; JavaScript syntax checks, ASX research checks, Pages build and artifact upload passed. (PR-head run verified from GitHub Actions.)
- Test-only hardening. No production source, secrets, bindings, CoinSpot permissions, paper ledger, strategy thresholds, fees, slippage, sizing, stops, loss limits or live-trading safety flags changed. No real orders, withdrawals or transfers were submitted.
- No Worker or Pages deployment was required because the production application bundle was unchanged; the existing production Worker remains on its verified paper-only entrypoint.


## 2026-11-29 — Transitive paper-only Worker import boundary

- [x] Replace the direct-entrypoint-only assertion with a bounded recursive scan of the production Worker’s local static imports, re-exports and literal dynamic imports.
- [x] Require the reachable graph to include the CoinSpot MTF paper engine and validated history module, while rejecting `coinspot-live.js` and `live-execution-guard.js` anywhere in that graph.
- [x] GitHub EDGE CI run #1737: 470 tests passed, zero failures; JavaScript syntax checks, ASX research checks and Pages build/artifact checks passed. Cloudflare Pages preview for commit `03f30262de6b6be31c0a1e11f46eb5a471b511bd` deployed successfully.
- Safety hardening. No trading strategy, CoinSpot permissions, paper ledger, execution costs, sizing, stops, loss limits or live-trading safety flags changed. The Worker deployment path filter is tightened so test-only changes do not redeploy the runtime; this workflow-file change itself remains an explicit deployment trigger. No real orders, withdrawals or transfers are submitted.


## 2026-11-29 — Keep test-only commits out of Worker deployment

- [x] Remove the broad `tests/**` path from the production Worker deployment workflow; deterministic tests remain mandatory in GitHub CI, but changes confined to tests no longer redeploy an unchanged Worker bundle.
- [x] Retain explicit production runtime, Wrangler configuration, package and deployment-workflow triggers; add a regression assertion that the MTF performance module remains included and `tests/**` remains excluded.
- [x] GitHub EDGE CI run #1743 passed: 470 tests, zero failures; syntax checks, ASX research checks, Pages build and deployment artifact upload all succeeded. The transitive paper-only import test and test-only deployment-filter regression both passed.
- [x] Cloudflare Pages production deployment `31b9489c-be4b-4aee-9785-d958acd63c2e` succeeded for merge commit `24c693a10a310731ba988c1acc209b84a8c3eb50`.
- [x] The workflow-file change caused one production Worker deployment: deployment `b5d87d42-a26e-4b24-bd82-9c37fcb4a0d9`, version `4ccb556d-65df-499a-b7f2-5cd838df67be`, 100% traffic. The five-minute cron remains `*/5 * * * *`.
- [x] Verified a real scheduled MTF scan on the new Worker version at `2026-11-29T11:20:37.216Z`: `COLLECTING_LIVE_DAY`, 8 of 36 history requests, no last error; persisted history/status revisions match and `CONSISTENT_IN_MEMORY_SNAPSHOT` is reported.
- [x] Verified no `COINSPOT_MTF_SCAN_ERROR` or `COINSPOT_MTF_SCAN_SKIPPED` telemetry in the post-merge 11:15–11:22 UTC window.
- The only runtime-facing change is to CI deployment selection. Worker application code, credentials, bindings, CoinSpot permissions, history, signals, paper ledger, fees, slippage, sizing, stops, loss limits and live-trading safety flags remain unchanged.


## 2026-11-29 — Validate CoinSpot OHLCV before history merge

- [x] Harden `mergeCoinSpotCandles` so only timezone-bearing ISO timestamps with valid calendar dates, positive finite OHLC values, coherent high/low ranges and positive finite volume can enter retained history. Validate optional AUD quote-volume and trade-count fields when present.
- [x] Add regression coverage for numeric and timezone-less timestamps, impossible calendar dates, inconsistent OHLC, zero/negative volume, zero trade counts and non-finite quote volume. Correct the existing merge fixture so its high includes its updated close.
- [x] PR #149 merged as `85ae3fbf068070ccd300e16a6b805b5d8777b797`. GitHub EDGE CI run #1753 passed: 471 tests, zero failures; syntax, ASX research, Pages build and artifact checks passed.
- [x] Cloudflare Worker deployment #231 succeeded: deployment `ae40e7bb-2536-42f0-bc43-98fbab611dae`, Worker version 207 `e7f418ff-35fa-497d-ab7d-4a04e0f19156`, 100% production traffic. Five-minute cron remains `*/5 * * * *`.
- [x] Cloudflare Pages production deployment `65eccf66-b228-4238-b325-db558824e410` succeeded for the merged commit.
- [x] Verified an actual scheduled scan on Worker v207 at `2026-11-29T12:15:37.291Z`: `COLLECTING_LIVE_DAY`, 8 of 36 history requests, no scan error or sync skip. BTC batch: 774 accepted trades; ETH batch: 166; both complete, zero partial trades and zero pending windows (7 and 1 provider calls respectively).
- [x] Verified persisted paper-account, status and history revisions all match at `2026-11-29T12:15:37.291Z`; synchronisation reports `CONSISTENT_IN_MEMORY_SNAPSHOT`.
- [x] Both markets retain 125 validated daily candles. BTC has 718 validated four-hour candles and a contiguous 240-candle signal window. ETH has 715 validated four-hour candles and a 240-interval signal window with one independently confirmed zero-trade interval; no synthetic candle is created. Both report zero unverified history days.
- [x] Last authenticated provider reconciliation remains validated: BTC 866 full-day/partition trades, ETH 150/150, zero out-of-range records. Next 24-hour revalidation is due around `2026-11-29T13:15:37Z`.
- [x] Both markets remain `NO_TRADE`: BTC spread 9.45 bps; ETH spread 51.22 bps. Both fail daily trend, four-hour trend, positive long-term slope and entry trigger; ETH also fails liquidity. AI review remains not required and the shadow backtest remains deferred during scheduled scans.
- [x] Production paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position, zero closed trades and A$0 fees. Performance integrity is `VALIDATED_RETAINED_CLOSES`.
- Data-integrity hardening only. Existing fee/slippage model, 0.5% risk budget, 25% allocation ceiling, A$3 daily loss limit, ATR stops, strategy thresholds, read-only CoinSpot permissions and all live-trading safety flags remain unchanged. Paper-only remains true; no real orders, cancellations, withdrawals or transfers were submitted.

## 2026-11-29 — Preserve indistinguishable CoinSpot fill multiplicity

- [x] Reconcile identical completed-order signatures across CoinSpot's buy/sell arrays as multisets, counting the larger side multiplicity so a mirrored fill is counted once without collapsing multiple indistinguishable fills to one.
- [x] Add regression coverage for repeated identical rows on both sides, uneven side counts, single mirrored fills and resulting OHLCV trade-count/volume aggregation.
- This is historical-data integrity only. BTC/AUD and ETH/AUD allowlists, signal gates, AI review, fee/slippage assumptions, position sizing, stops, loss limits, paper ledger and live-trading safety flags are unchanged.
- No live CoinSpot orders, withdrawals or transfers are submitted.


## 2026-11-29 — Preserve CoinSpot fill multiplicity through history-window finalization

- [x] Found and removed a second-stage signature `Map` deduplication in `fetchCoinSpotHistoryProgress`. The normalizer already reconciles mirrored buy/sell rows as multisets, and each accepted trade is range-checked against disjoint UTC windows; a second signature deduplication could still collapse distinct indistinguishable fills.
- [x] Added strict normalized-trade validation and timestamp sorting that preserves equal rows, with regression coverage through OHLCV trade-count, base-volume and AUD quote-volume aggregation.
- [x] PR #151 merged as `3838fdca899ae9887e28885ff2398d999cfbcaf0`. EDGE CI run #1765 passed: 473 tests, zero failures; JavaScript syntax, ASX research, Pages build and static artifact checks passed.
- [x] Cloudflare Worker v209 deployed 100%: version `05dda913-b8ca-4a43-b725-a60a05d1ae65`, deployment `bee2f6bc-031e-4ec9-a4d4-0ea66031f5da`. Five-minute cron remains `*/5 * * * *`.
- [x] Verified the deployed Worker source contains the multiplicity-preserving finalizer, retains the read-only CoinSpot endpoint allowlist, and has no reachable `coinspot-live.js` or `live-execution-guard.js` import.
- [x] Verified an actual scheduled v209 scan at `2026-11-29T14:25:37.208Z`: `COLLECTING_LIVE_DAY`, 8 of 36 history requests, no scan error. BTC batch: 922 accepted trades; ETH: 180; both complete with zero partial trades and zero pending windows.
- [x] Authenticated provider reconciliation remains `VALIDATED`: BTC 858 full-day/partition trades, ETH 172/172, zero out-of-range trades. Both markets retain 125 daily candles and 720 stored four-hour slots; 718 BTC and 715 ETH four-hour candles are validated for strategy use, with the ETH zero-trade gap explicitly confirmed and no synthetic candles.
- [x] Account, status and history KV timestamps all match at `2026-11-29T14:25:37.208Z`; 17 account/status fields compared, zero mismatches; status is `CONSISTENT_IN_MEMORY_SNAPSHOT`.
- [x] Both markets remain `NO_TRADE`: BTC spread 30.98 bps and ETH 48.04 bps, both within the spread ceiling, but both fail daily trend, four-hour trend, positive long-term slope and entry trigger. AI review remains `NOT_RUN` / `NOT_REQUIRED`; the three-fold shadow backtest remains deferred on scheduled scans.
- [x] Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position, zero closed trades and A$0 fees. Performance remains `INSUFFICIENT_SAMPLE`.
- Historical-data integrity only. BTC/AUD and ETH/AUD allowlists, strategy thresholds, AI gates, 0.1% fee-per-side and 15 bps slippage model, 0.5% risk budget, 25% allocation ceiling, A$3 daily loss limit, ATR stops, read-only CoinSpot credentials and all live-trading safety flags remain unchanged. Paper-only remains true; no real orders, cancellations, withdrawals or transfers were submitted.

## 2026-11-29 — Revalidate CoinSpot provider-probe clocks and market coverage

- [x] Found that a future-dated `lastProviderProbeAt` could make the 24-hour age calculation negative and suppress provider reconciliation, while an empty, incomplete or duplicate `providerProbe.markets` array could be treated as fresh.
- [x] Require a canonical, non-future UTC probe clock and exactly one BTC and one ETH result; each market must retain two 12-hour partitions with exactly one each of `epoch`, `epoch-string` and `epoch-ms`, plus consistent selected summaries. Explicitly mismatched AUD pair metadata forces a refresh.
- [x] Expose the pure freshness predicate to the regression suite and cover fresh valid evidence, future/non-canonical clocks, empty/missing/duplicate market coverage, mismatched pairs, incomplete partitions, missing/duplicate timestamp variants and the 24-hour boundary.
- [x] PR #152 merged into `main` as `2b680b07729ffa6a66d47689faea2ca6ceb30bee`.
- [x] Main GitHub EDGE CI run #1786 passed: 474 tests, zero failures; JavaScript syntax, ASX research, Pages build and deployment artifact checks passed. PR CI #1785 also passed.
- [x] Cloudflare Worker deployment #234 succeeded: version 210 (`5c27146b-29fe-4b33-a385-947308b7f901`), deployment `0a80b199-9ba4-4e1c-828f-a942619b83d4`, 100% production allocation; cron remains `*/5 * * * *`.
- [x] Cloudflare Pages production deployment `c8d7255e-74da-48cf-83dd-0e8e1394ba1c` succeeded for the merged main commit.
- [x] Deployed Worker v210 completed an actual scheduled MTF scan at `2026-11-29T15:20:37.212Z`: `COLLECTING_LIVE_DAY`, no error, 8 of 36 history requests used; BTC/AUD 942 accepted trades and ETH/AUD 182, zero partial records and zero pending windows.
- [x] A second Worker v210 scheduled scan completed at `2026-11-29T15:25:37.267Z` with the same complete BTC/ETH batches (942/182 accepted trades), zero partial/pending records and no scan error; it reused the authenticated 13:15 provider probe rather than making unnecessary reconciliation calls.
- [x] Deployed Worker source contains the future-clock and exact-coverage guards, retains the completed-orders read-only endpoint, and contains no live CoinSpot module/guard imports or order, withdrawal or transfer endpoint markers.
- [x] Authenticated CoinSpot provider reconciliation remains valid: BTC 858 full-day vs 858 partition trades; ETH 172 vs 172; zero out-of-range records. Last probe `2026-11-29T13:15:37.222Z`; next 24-hour revalidation due `2026-11-30T13:15:37Z`.
- [x] Direct KV cross-read after the v210 scan confirmed account, status and history timestamps all equal `2026-11-29T15:20:37.212Z`; `CONSISTENT_IN_MEMORY_SNAPSHOT`, zero scan errors, zero sync skips and zero active Worker issues.
- [x] Production signals remain `NO_TRADE`: BTC fails daily trend, four-hour trend, positive long-term slope and entry trigger; ETH fails those same gates plus liquidity. BTC spread 27.71 bps; ETH spread 81.71 bps. AI review correctly remains `NOT_REQUIRED`; both shadow models report `NO_SETUP`.
- [x] Actual paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, zero open/closed trades and A$0 fees; performance `INSUFFICIENT_SAMPLE`.
- [ ] Production browser-session Cloudflare Access smoke test remains outstanding; Access policies were inspected as operator-email-only, but no authenticated owner browser session was available to this run.
- No history, candles, signal thresholds, AI gates, fee/slippage assumptions, position sizing, stops, loss limits, paper ledger or live-trading safety flags were changed. All exchange permissions remain read-only; no real orders, cancellations, withdrawals or transfers are submitted.


## 2026-11-29 — Strict numeric parsing for CoinSpot public market data

- [x] Replace permissive JavaScript `Number()` coercion in `coinspot.js` with a strict finite JSON-number / decimal-string parser. Boolean, array, object, whitespace-only, hexadecimal and non-finite values are rejected for bid/ask/last, spread calculations and completed-trade numeric fields.
- [x] Keep valid decimal strings supported; malformed recent completed-trade rows are excluded instead of being converted into misleading prices, quantities or AUD totals.
- [x] Add regression tests for invalid quote fields, invalid spread inputs, malformed trade fields and valid decimal strings.
- [x] PR #154 merged as `12505dcae8c8cb545d9d5a69a826f3bf52c8efe6`.
- [x] Main GitHub EDGE CI run #1799 passed: 476 tests, zero failures; JavaScript syntax, ASX research, Pages build and deployment artifact checks passed. PR-head CI also passed all 476 tests.
- [x] Cloudflare Worker deployment #235 succeeded: deployment `b88f1f16-9a95-476a-92ba-f88e3152c19f`, version `70518517-4a32-4fab-a7e3-3ab7927303e2`, 100% production allocation; five-minute cron remains `*/5 * * * *`.
- [x] Cloudflare Pages production deployment `76c61c03-0513-47f7-811a-95c59b6475ba` succeeded for the merged main commit.
- [x] Inspected the deployed Worker bundle: strict CoinSpot numeric parser is present; no `coinspot-live.js` or `live-execution-guard.js` module is included.
- [x] Verified an actual scheduled scan on the deployed Worker version at `2026-11-29T16:10:37.193Z`: `COLLECTING_LIVE_DAY`, 8 of 36 history requests, and no last error. Cloudflare telemetry identifies the invocation's script version as `70518517-4a32-4fab-a7e3-3ab7927303e2`; zero `COINSPOT_MTF_SCAN_ERROR` and zero `COINSPOT_MTF_SCAN_SKIPPED` events were observed in the checked 16:00–16:20 UTC window.
- [x] Latest completed CoinSpot history batches: BTC/AUD 946 accepted trades and ETH/AUD 184; both complete with zero partial records and zero pending windows. Retained history has 125 daily candles per market, 719 validated BTC four-hour candles and 715 validated ETH four-hour candles; both signal windows contain 240 actual intervals. BTC is contiguous; ETH has one confirmed zero-trade interval in its signal window. Unverified daily/four-hour history days: zero.
- [x] Authenticated provider reconciliation remains valid from `2026-11-29T13:15:37.222Z`: BTC 858 full-day/partition trades, ETH 172/172, zero out-of-range records. Next 24-hour revalidation is due around `2026-11-30T13:15:37Z`.
- [x] Account, status and history KV timestamps match at `2026-11-29T16:10:37.193Z`; status reports `CONSISTENT_IN_MEMORY_SNAPSHOT`, zero pending history windows and no last error.
- [x] Both markets remain `NO_TRADE`: BTC spread 9.64 bps but fails daily trend, four-hour trend and positive long-term slope; ETH spread 78.58 bps (above the 50 bps ceiling) and fails those same trend gates plus liquidity. AI review remains `NOT_REQUIRED`; scheduled three-fold shadow research remains deferred.
- [x] Paper ledger remains A$100.00 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position, zero closed trades and A$0 fees. Performance integrity is `VALIDATED_RETAINED_CLOSES`; sample remains insufficient.
- Numeric-normalization hardening only. No CoinSpot permissions, strategy thresholds, AI gates, fee/slippage assumptions, position sizing, stops, loss limits, paper ledger, or live-trading safety flags were changed. Paper-only remains true; no real orders, cancellations, withdrawals or transfers were submitted.


## 2026-11-29 — Withhold fee totals for incomplete MTF as-of ledgers

- [x] Found that malformed retained closes correctly withheld cumulative fee totals, but a future-dated retained close only withheld headline account values and rolling P&L; `feesPaidAud` still returned the partial sum of past closes.
- [x] Changed `calculateMtfPaperPerformance` to withhold cumulative fees whenever the as-of ledger is incomplete due to either malformed or future-dated close evidence.
- [x] Extended the future-dated close regression test to require `feesPaidAud: null`; PR #155 merged as `cd8fa3491082ce4c0b9ac8c5a08a9db8aa891f7e`.
- [x] EDGE CI run #1804 passed: 476 tests, zero failures; syntax checks, ASX research checks, Pages build and deployment artifact checks passed.
- [x] Cloudflare Worker v212 deployed at 100%: version `5dd1bb0f-2cff-4977-a7c3-5d5098a5070e`, deployment `b394cbb6-6b47-458e-a369-5211742fa133`. Deployed bundle inspection confirmed the new incomplete-as-of fee guard, the read-only CoinSpot allowlist, and no live-execution module or order/withdrawal/transfer endpoint markers.
- [x] Cloudflare Pages production deployment `282ce0de-9e20-4c14-bbff-121eeb8b8528` completed successfully for the merged commit.
- [x] Verified an actual scheduled Worker v212 MTF scan at `2026-11-29T17:10:37.247Z`: `COLLECTING_LIVE_DAY`, 8 of 36 history requests, BTC 958 accepted trades and ETH 184, both batches complete with zero partial records and zero pending windows; no scan error.
- [x] Persisted account, status and history timestamps all match at `2026-11-29T17:10:37.247Z`; KV sync timestamps reconcile exactly.
- [x] Both markets retain 125 validated daily candles and 720 stored four-hour slots. BTC has 719 validated four-hour candles and a contiguous 240-candle signal window. ETH has 715 validated four-hour candles and a 240-candle signal window with one independently confirmed zero-trade interval. Both have zero unverified daily/four-hour history days.
- [x] Last authenticated provider reconciliation remains within its 24-hour freshness window: BTC 858 full-day/partition trades, ETH 172/172, zero out-of-range trades. Next revalidation is due around `2026-11-30T13:15:37Z`.
- [x] Both markets remain `NO_TRADE`: BTC spread 37.61 bps but fails daily trend, four-hour trend and positive long-term slope; ETH spread 80.70 bps and fails the same trend gates plus liquidity. AI review remains not required because neither market has a deterministic qualifying candidate.
- [x] Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position and zero closed trades. No profitability is claimed.
- Performance reporting only. The 0.1% fee-per-side model, 15 bps slippage, 0.5% equity risk budget, 25% allocation ceiling, A$3 daily loss limit, ATR stops, BTC/AUD and ETH/AUD allowlists, read-only CoinSpot permissions and all live-trading safety flags remain unchanged. Paper-only remains true; no real orders, cancellations, withdrawals or transfers were submitted.

## 2026-11-29 — Withhold incomplete MTF closed-trade statistics

- [x] Found that the MTF performance calculator excluded malformed and future-dated closed trades from the as-of subset, but still exposed partial win/loss aggregates and per-entry-model outcomes from the remaining valid subset while headline account P&L was withheld.
- [x] Added `closedTradeStatisticsAvailable`; when any retained close is malformed or future-dated, withhold winning/losing counts, win rate, average win/loss, gross profit/loss, profit factor and per-entry-model outcome groups. Preserve the count of valid retained closes for diagnostics.
- [x] Preserve descriptive statistics for a clean capped 200-close retained sample; its statistics remain explicitly identified as the latest retained sample and `tradeStatisticsComplete` remains false.
- [x] Added regression assertions for malformed closes, future-dated closes and clean capped ledgers. PR #159 merged as `d1f723ec920e22603b77d08ac258675c5e56235d`.
- [x] PR-head EDGE CI run #1829 passed: 479 tests, zero failures; JavaScript syntax, ASX research, Pages build and deployable artifact checks passed.
- [x] Cloudflare Pages production deployment `1f779f93-39c8-4270-9e24-b77a7cdc03f2` completed successfully for the merged main commit.
- [x] Cloudflare Worker v216 deployed at 100%: version `6faf56f9-c530-4980-b836-822b5b950a61`, deployment `95167421-2b73-4fda-b277-46328cb3cb81`; five-minute cron remains `*/5 * * * *`.
- [x] Inspected the deployed Worker bundle: the new closed-trade statistics guard is present; the CoinSpot read-only allowlist remains `/status`, `/orders/market/completed`, `/my/balances` and `/my/orders/market/open`; neither `coinspot-live.js` nor `live-execution-guard.js` is included.
- [x] Verified an actual scheduled Worker v216 invocation at `2026-11-29T20:10:43.967Z`: outcome `ok`, wall time 6,750 ms, CPU 62 ms. The MTF scan completed with `COLLECTING_LIVE_DAY`, 8 of 36 history requests, no last error and no error-level telemetry in the checked interval. Durable Object paper-sync acquire/release both returned HTTP 200.
- [x] Direct KV cross-read after the scan confirmed account, status and history timestamps all equal `2026-11-29T20:10:37.232Z`; `CONSISTENT_IN_MEMORY_SNAPSHOT`, zero pending history windows and no last error.
- [x] Latest completed history batches: BTC/AUD 1,048 accepted trades and ETH/AUD 190; both complete with zero partial records and zero pending windows. Retained history has 125 daily candles and 720 four-hour slots per market; 719 BTC and 717 ETH four-hour candles are validated. Each signal window has 240 actual candles; BTC is contiguous, while ETH has one independently confirmed zero-trade interval. No synthetic candles or unverified history were used.
- [x] The authenticated provider probe remains valid from `2026-11-29T13:15:37.222Z`: BTC 858 full-day/partition trades and ETH 172/172, zero out-of-range records. Next 24-hour revalidation is due around `2026-11-30T13:15:37Z`.
- [x] Both markets remain `NO_TRADE`. BTC fails daily trend (close 14.89% below EMA100), four-hour trend (EMA50/EMA200 spread -8.49%), positive long-term slope (-1.05%) and entry trigger; spread is 17.36 bps. ETH fails daily trend (-20.75%), four-hour trend (-12.09%), positive long-term slope (-1.47%), entry trigger and liquidity; spread is 62.70 bps, above the 50 bps ceiling. Both deterministic shadow signals are `NO_SETUP`; AI review correctly remains `NOT_REQUIRED`.
- [x] Actual paper ledger remains A$100.00 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position and zero closed trades. No profitability claim is supported.
- No strategy thresholds, AI gates, fee/slippage assumptions, sizing, stops, loss limits, CoinSpot permissions, paper ledger or live-trading safety flags were changed. Paper-only remains true; no real orders, cancellations, withdrawals or transfers were submitted.
- [ ] Production browser-session Cloudflare Access smoke test remains outstanding; no authenticated owner browser session was available to this run.

## 2026-11-29 — Fail closed on malformed MTF closed-trade collection

- [x] Identified a defensive gap in the pure MTF performance calculator: a non-array closedTrades value was silently treated as an empty list, allowing cumulative equity/P&L, fee totals and trade statistics to appear complete if this calculator was called outside the account validator.
- [x] Added invalidClosedTradeCollection; non-array or missing retained-close collections now make the as-of snapshot incomplete and withhold headline P&L/equity, fee totals, rolling windows, win/loss aggregates and entry-model feedback. The diagnostic is surfaced in both the performance result and paper-trade feedback.
- [x] Added a regression test using an array-like object and asserted every affected metric is withheld. PR #160 merged as 721cd0cafc6784968935a943654cb91a9e2e6eea: https://github.com/ttamlarson/Edge-Intelligence/pull/160.
- [x] PR-head EDGE CI run #1835 passed: 480 tests, zero failures. The new malformed-collection regression passed; JavaScript syntax, ASX research, Pages build and deployable artifact checks also passed. Run: https://github.com/ttamlarson/Edge-Intelligence/actions/runs/46310605903.
- [x] Cloudflare Worker v217 deployed at 100%: version 503704a2-e1c6-4650-a232-b688cb2f42d6, deployment ca562e70-cc19-4fa2-96fe-d23c76d272f5, deployed at 2026-11-29T21:11:51Z. Five-minute cron remains */5 * * * *.
- [x] Inspected the deployed v217 bundle: the new malformed-collection diagnostic is present; coinspot-live.js and live-execution-guard.js are absent; the read-only CoinSpot allowlist remains /status, /orders/market/completed, /my/balances and /my/orders/market/open. Worker bindings contain only the read-only CoinSpot key/secret and no live-order credentials.
- [x] Cloudflare Pages production deployment 0651021f-8d1d-4e67-9c85-0e1da73fcac7 completed successfully for merge commit 721cd0cafc6784968935a943654cb91a9e2e6eea at 2026-11-29T21:11:19Z.
- [x] Verified an actual scheduled MTF scan on Worker v217 at 2026-11-29T21:15:37.240Z; Cloudflare telemetry at 21:15:44.175Z confirms version 503704a2-e1c6-4650-a232-b688cb2f42d6, outcome ok, wall time 6,990 ms and CPU time 114 ms. Paper-sync acquire/release both returned HTTP 200.
- [x] A second scheduled scan on Worker v217 at 2026-11-29T21:20:37.224Z was independently verified in Cloudflare telemetry at 21:20:44.820Z: outcome ok, wall time 7,653 ms, CPU time 103 ms, paper-sync acquire/release HTTP 200, 8 of 36 history requests, BTC 1,102 and ETH 194 accepted trades, both batches complete with zero partial records and zero pending windows. Paper-only remained true and live trading remained false.
- [x] The scan used 8 of 36 permitted history requests. BTC/AUD retrieved 1,094 accepted trades in 7 API calls; ETH/AUD retrieved 194 accepted trades in 1 call. Both batches were complete with zero partial records and zero pending windows.
- [x] Direct cross-read confirms paper account, status and history timestamps all match at 2026-11-29T21:15:37.240Z; status is CONSISTENT_IN_MEMORY_SNAPSHOT, lastError null, paper-only true and live trading false.
- [x] Retained history contains 125 daily candles and 720 stored four-hour slots per market. Status reports 720 validated BTC and 717 validated ETH four-hour candles; both markets have 125 validated daily candles and zero unverified history days. A direct audit of all 1,440 stored four-hour records and 250 daily records found zero malformed timestamps, zero invalid OHLCV records, zero alignment errors and zero duplicate timestamps. BTC's 240-candle signal window is contiguous; ETH's window has 240 actual candles across 241 elapsed intervals with one independently confirmed zero-trade interval. No synthetic candles were added.
- [x] Authenticated provider reconciliation remains valid from 2026-11-29T13:15:37.222Z: BTC 858 full-day/partition trades, ETH 172/172, zero out-of-range records. The next 24-hour revalidation is due around 2026-11-30T13:15:37Z.
- [x] Both markets remain NO_TRADE for strategy reasons, not data or scheduler failure. BTC spread is 23.60 bps (within the 50 bps ceiling), but daily trend distance is -14.89%, four-hour EMA50/EMA200 spread -8.49%, long-term slope -1.05%, breakout votes zero, and daily/four-hour trend, positive slope and entry-trigger checks fail. ETH spread is 62.89 bps (above the 50 bps ceiling); daily trend distance -20.75%, four-hour spread -12.09%, long-term slope -1.47%, breakout votes zero, and trend, entry-trigger and liquidity checks fail. AI review remains NOT_REQUIRED because neither market produced a deterministic candidate.
- [x] Actual paper ledger remains A$100.00 cash/equity, A$0 realised and unrealised P&L, A$0 daily loss, no open position, zero closed trades and A$0 fees. Performance remains INSUFFICIENT_SAMPLE; no profitability claim is supported.
- Reporting-only change. The 0.1% fee-per-side model, 15 bps slippage, 0.5% equity risk budget, 25% allocation ceiling, 50 bps spread cap, A$3 daily loss limit, 2.5 ATR initial stop, 3 ATR trailing stop, 30-day maximum holding period, BTC/AUD and ETH/AUD allowlists, CoinSpot read-only permissions, paper ledger and all live-trading safety flags remain unchanged. No real orders, cancellations, withdrawals or transfers were submitted.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding; no authenticated owner browser session was available to this run.


## 2026-11-30 — CoinSpot MTF account-total performance integrity

- [x] Withhold account-level equity, realised/unrealised P&L, return and fee totals when present account financial totals are malformed or non-finite, even when retained close records are valid.
- [x] Report the exact malformed account-total fields instead of coercing them to zero.
- [x] Do not reconstruct lifetime realised P&L from the newest 200 retained closes when the cumulative account total is missing.
- [x] Keep independently validated closed-trade statistics available when only account-level totals are malformed; do not alter the paper ledger or any trading/risk controls.


### Production verification — 2026-11-29 22:10 UTC

- [x] PR #161 merged as `5f2106a3780bd4c10f9b95e5d7ef60b0c05a1657`; EDGE CI #1844 passed 482 tests with zero failures, plus syntax, ASX research and Pages build checks.
- [x] Cloudflare Worker v218 deployed at 100% traffic (version `0d8b8195-6ab0-4daa-8e21-9a4fe7a08bc9`, deployment `cac5cc94-48fd-445e-97d7-9bf3b50bb801`); Worker deployment workflow #242 succeeded.
- [x] Pages production deployment #364 succeeded for the same main commit.
- [x] Actual scheduled Worker v218 MTF scan at `2026-11-29T22:10:37.237Z`: `COLLECTING_LIVE_DAY`, 8/36 history requests, BTC 1,176 accepted trades and ETH 194; zero partial rows, zero pending windows, both date batches complete.
- [x] Authenticated provider reconciliation evidence remains `VALIDATED`: BTC 858 full-day / 858 partition trades; ETH 172 / 172; zero out-of-range trades. Last probe `2026-11-29T13:15:37.222Z`.
- [x] BTC history: 125 daily, 720 validated four-hour candles, contiguous 240-candle signal window. ETH history: 125 daily, 717 validated four-hour candles, 240 actual signal-window candles with one independently confirmed zero-trade interval; no synthetic candles.
- [x] KV account/status/history timestamps converged at `2026-11-29T22:10:37.237Z`; `CONSISTENT_IN_MEMORY_SNAPSHOT`, no last error. Production performance reports `VALIDATED_RETAINED_CLOSES`, A$100 equity, A$0 P&L/fees, and `INSUFFICIENT_SAMPLE`.
- [x] Both markets remain `NO_TRADE`: BTC fails daily trend, four-hour trend, positive long-term slope and entry trigger; ETH fails those same gates plus liquidity (56.11 bps spread > 50 bps). AI review remains `NOT_REQUIRED`; no thresholds were relaxed.
- [x] Paper-only true, live trading false, read-only CoinSpot credentials unchanged. No real orders, cancellations, withdrawals or transfers submitted.


## 2026-11-30 — Chronological CoinSpot OHLCV aggregation

- [x] Harden `aggregateCoinSpotTrades` to validate and sort normalized trades by their timestamp before assigning candle open and close. This preserves fill multiplicity while making OHLC independent of provider-array or caller ordering.
- [x] Add a regression test with deliberately unsorted fills; assert chronological open/close, high/low, base volume, AUD quote volume and trade count.
- [x] PR #162 merged as `672f1f0d617bfbfb9b89ae862df7e0981db22605`; the chronological OHLC aggregation fix is on main.
- [x] PR CI #1850 and main CI #1851 passed **483 tests, zero failures**; JavaScript syntax, ASX research and Pages artifact checks passed.
- [x] Cloudflare Pages production deployment `e94076b7-22f1-4f87-87d2-71009dc5bdc8` succeeded for the merged commit.
- [x] Cloudflare Worker v219 deployed at 100%: version `56164e27-3c02-48de-a2b6-815c822c2d2e`, deployment `2de036f3-bd61-4b22-93f4-8aec855867fc`; five-minute cron retained.
- [x] Actual v219 scheduled scan at `2026-11-29T23:15:37.186Z` completed with `COLLECTING_LIVE_DAY`, 10 history requests, BTC/AUD 1,232 accepted trades and ETH/AUD 202; both batches complete with zero partial records and zero pending windows.
- [x] BTC/AUD and ETH/AUD retained 125 daily and 720 four-hour candles each; signal windows contain 240 actual candles. BTC is contiguous; ETH retains one independently confirmed zero-trade interval. Provider reconciliation remains authenticated and matched (BTC 858/858; ETH 172/172; zero out-of-range trades).
- [x] Persisted account, status and history timestamps match at `2026-11-29T23:15:37.186Z`; `historySyncConsistency=CONSISTENT_IN_MEMORY_SNAPSHOT`; no last error. No scan-error or sync-skip events in the checked post-deployment window.
- [x] Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, zero open/closed trades, A$0 fees (complete). BTC fails daily/four-hour trend, long-slope and entry-trigger gates; ETH fails those plus liquidity. Both remain `NO_TRADE`; AI review is correctly `NOT_REQUIRED` because no deterministic candidate qualified.
- [x] Paper-only remains true; live trading remains disabled; CoinSpot credentials remain read-only; coordinator exposes only paper-sync acquire/release; no real orders, cancellations, withdrawals or transfers submitted. No risk parameters or live-trading safety flags changed.


## 2026-11-30 — ASX provenance and calibration guardrails

- Added strict timezone-aware ISO-8601 parsing to the ASX walk-forward research boundary; normalize accepted offsets to UTC and reject ambiguous or impossible timestamps before session grouping.
- Tightened current/versioned ASX AI calibration eligibility: require source metadata version 1, DataCedar HTTPS provenance, raw ASX daily/AUD evidence, provider row counts, explicit fingerprint scope, canonical UTC timestamps and retrieval/request/review chronology.
- Preserved only the explicitly unversioned legacy calibration compatibility path; versioned records missing current provenance are excluded.
- Added regression tests for timezone-naive/date-only/invalid offset timestamps, UTC normalization, missing source metadata version, non-canonical retrieval time and retrieval after AI request.
- All outcomes remain historical research diagnostics; no AI calibration, profitability, provider licensing or live execution claim is inferred.

## 2026-11-30 — Require authenticated, reconciled CoinSpot provider-probe cache evidence

- Hardened `coinSpotMtfProviderProbeRequired`: a recent KV timestamp alone no longer keeps a cached provider probe fresh. The cache must report authenticated read-only status, its canonical `checkedAt` must match `lastProviderProbeAt`, and it must contain exactly one correctly paired BTC/AUD and ETH/AUD result for that probe date.
- Recompute the full-day/sub-day epoch-ms reconciliation from raw probe evidence: two canonical 12-hour windows, full-day and partition trade counts equal, zero out-of-range trades, all three timestamp-format variants present exactly once, and the epoch-ms summary matching its raw variant. The persisted `partitionValidation` object is derived data and is repaired from valid raw evidence during the next checkpoint rather than trusted or used to trigger a redundant provider request.
- Invalid, unauthenticated, stale-clock, mismatched-pair, incomplete or unreconciled cached evidence now forces an early read-only provider refresh; no signal thresholds, history acceptance rules, fee/slippage assumptions, position sizing, stops, loss limits or live-trading safety flags are weakened.
- Added regression coverage for a valid fresh probe, the 24-hour refresh boundary, failed authentication, mismatched `checkedAt`, incorrect pair identity, stale derived validation summaries and mutated raw epoch-ms counts.
- [x] PR #165 merged; main commit `71ac0f6295718a309f75b77a5dfbe11b5a9f9101`. PR CI #1893 and main CI #1894 each passed **494 tests, zero failures**; JavaScript syntax, ASX research and Pages build checks passed.
- [x] Cloudflare Worker v222 deployed at 100%: version `2cb7fd8e-1575-4791-8d35-18a3f1007cdc`, deployment `bf2e086c-3221-44a6-84bc-662b6086b473`. Worker deployment workflow #246 succeeded; five-minute cron retained.
- [x] Cloudflare Pages production deployment `30e8de6f-31cb-4041-aad6-b2321f164bdf` succeeded for the merged main commit; production alias remains `https://edge-intelligence-486.pages.dev`.
- [x] Actual post-deployment v222 scheduled scan at `2026-11-30T01:15:37.257Z` completed as `COLLECTING_LIVE_DAY`; Worker telemetry confirmed version `2cb7fd8e-1575-4791-8d35-18a3f1007cdc`, outcome `ok`, 3,641 ms wall time, 90 ms CPU, two history requests, and zero MTF scan-error or sync-skip events after deployment.
- [x] The stricter cached-probe guard reused the existing authenticated reconciliation without a redundant 19-request refresh: `checkedAt=2026-11-29T13:15:37.222Z`; BTC/AUD 858 full-day versus 858 partition trades, ETH/AUD 172 versus 172, zero out-of-range trades. Both pair identities and both canonical 12-hour partitions validated.
- [x] Post-scan KV account/status/history timestamps all converged at `2026-11-30T01:15:37.257Z`; `CONSISTENT_IN_MEMORY_SNAPSHOT`, no last error. Current-day retrieval completed with BTC 42 and ETH 26 accepted trades, zero partial records and zero pending windows.
- [x] Retained history: 126 daily candles and 720 four-hour slots per market; 240-candle signal windows. BTC has no signal-window gaps; ETH has one independently confirmed zero-trade interval. No synthetic candles were introduced.
- [x] Ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, zero open/closed trades, A$0 fees with complete fee evidence. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim is made.
- [x] Both markets remain `NO_TRADE` for genuine signal reasons: BTC fails daily trend, four-hour trend, positive long-term slope and entry trigger (18.85 bps spread passes); ETH fails those same trend/entry gates plus liquidity (53.95 bps spread exceeds the 50 bps ceiling). Both regimes are `NOT_BULLISH`; AI review remains `NOT_REQUIRED` because no deterministic candidate qualified.
- [x] Paper-only remains true, live trading remains disabled, CoinSpot credentials remain read-only, and the deployed bundle still contains no live execution module or order/withdrawal paths. No real orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags changed.

## 2026-11-30 — Strict numeric MTF risk and candle evidence

- Fixed paper-engine numeric coercion in `coinspot-mtf-paper.js`: ATR, initial stop distance, breakout-vote count and completed four-hour close must be actual finite numeric values; string, boolean and array lookalikes are rejected. Entry history also requires a positive finite latest completed four-hour close.
- Added regression coverage for coercible ATR/stop/vote/history values and for a malformed completed candle attempting to tighten a trailing stop and trigger a false exit.
- Main commit: `ea81019f9bfd85b5706b005beb8b82f4f6f3e773`. GitHub CI #46339052076 passed 496 tests with zero failures; syntax, ASX research and Pages build checks passed.
- Cloudflare Worker v223 deployed at 100%: version `1b08113b-79a3-4344-9431-e98a82e56ae1`, deployment `03d40ea8-acf1-48b7-8918-138b09c013b3`. Production Pages deployment `1abcdc5d-e50a-4389-8d78-50444324e524` succeeded.
- Cloudflare telemetry verified a successful v223 scheduled MTF invocation at `2026-11-30T02:10:37.202Z`: 4,149 ms wall time, 45 ms CPU, 2 of 36 history requests, no Worker error outcome; paper-sync acquire/release both returned HTTP 200.
- Current-day CoinSpot history batch completed for BTC/AUD (78 accepted trades) and ETH/AUD (38), with zero partial records and zero pending windows. Authenticated provider reconciliation remains valid: BTC 858/858 and ETH 172/172 full-day/partition trades, zero out-of-range trades.
- Retained history remains validated: BTC signal window 240 contiguous four-hour candles; ETH 240 actual candles with one independently confirmed zero-trade interval. No synthetic candles.
- Account, status and history KV snapshots converged at `2026-11-30T02:10:37.202Z`, `CONSISTENT_IN_MEMORY_SNAPSHOT`, no last error.
- Both markets remain `NO_TRADE`: daily trend, four-hour trend, positive long-term slope and entry trigger fail; liquidity and volatility pass. BTC spread 16.00 bps; ETH 37.70 bps. AI review remains `NOT_REQUIRED` because neither has a deterministic candidate.
- Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open or closed trades, and complete A$0 fee evidence. Performance remains `INSUFFICIENT_SAMPLE`.
- Paper-only is true; live trading remains disabled; CoinSpot credentials remain read-only. No real orders, cancellations, withdrawals or transfers were submitted and no live-trading safety flags were changed.
- Outstanding: next authenticated provider revalidation; separate walk-forward research; owner-authenticated Cloudflare Access browser-session smoke test.


## 2026-11-30 — MTF candidate evidence hardening (PR #167)

- Merged commit: `8cf2710bef271893063bf820c6d0163ce4724fda`.
- `coinspot-mtf-paper.js` now fails closed unless a paper-entry candidate carries strict numeric and internally consistent evidence for daily trend distance, four-hour EMA spread, long-term slope, ATR percentage, signal spread, actual indicator-candle count, and the completed signal close.
- Cross-checks reported trend percentages against their underlying close/EMA values; checks the bullish regime, Donchian/pullback trigger model, breakout-vote count, EMA20 reclaim condition, next-executable-quote requirement, and declared stop/allocation/risk metadata.
- Enforces the strategy's existing ATR-volatility range (0.2%–12%) at the paper-entry boundary. No strategy thresholds were loosened.
- Removed the ranking fallback that previously substituted zero when long-term slope evidence was invalid.
- Added regression coverage for coercible, missing, negative and internally inconsistent indicators; contradictory trigger/regime/risk metadata; volatility bounds; cent-rounded signal prices; and valid Donchian/pullback paths. Updated runtime, monotonic-signal and simulation fixtures to provide complete evidence.
- PR CI run #1932 passed: 500 tests, zero failures. The Worker deployment workflow also completed validation and uploaded the production version.

### Production verification

- Cloudflare Worker v224, version `09591275-56c9-42c2-b1b8-b5bfc45da6a2`, deployment `35c2044b-9727-4998-9cf4-6c4b2db7aaf8`, production allocation 100%.
- Cloudflare Pages production deployment `8e60e6c5-dc62-4da8-9a8c-50f494245ed4` succeeded for main commit `8cf2710bef271893063bf820c6d0163ce4724fda`.
- Actual scheduled Worker v224 MTF scan at `2026-11-30T03:15:37.200Z`: successful; wall time 2,992 ms; CPU 43 ms; 2 of 36 history requests; no error; Durable Object paper-sync acquire/release both HTTP 200.
- Account, status and history KV timestamps all reconciled to `2026-11-30T03:15:37.200Z`; consistency `CONSISTENT_IN_MEMORY_SNAPSHOT`.
- Current-day retrieval completed for both pairs: BTC/AUD 192 trades and ETH/AUD 48 trades; zero partial records, zero pending windows. Authenticated provider probe remains `AUTHENTICATED`; prior full-day/partition reconciliation remains BTC 858/858 and ETH 172/172, with zero out-of-range trades.
- Retained history: 126 daily candles and 720 stored four-hour slots per pair. Validated four-hour candles: BTC 715, ETH 718. Both signal windows contain 240 actual candles; BTC contiguous, ETH has one independently confirmed zero-trade interval. No synthetic candles; zero unverified history days.
- BTC/AUD remains `NO_TRADE`: spread 25.38 bps (passes 50 bps); daily trend, four-hour trend, positive long-term slope and entry trigger fail.
- ETH/AUD remains `NO_TRADE`: spread 64.85 bps (fails 50 bps); daily trend, four-hour trend, positive long-term slope, entry trigger and liquidity fail.
- AI review remains `NOT_REQUIRED`; no deterministic candidate qualified.
- Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Paper-only remains true, live trading disabled, CoinSpot credentials read-only. No real orders, cancellations, withdrawals or transfers submitted; no live-safety flags changed.
- Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because no owner browser session was available.

## 2026-11-30 — MTF entry-trigger evidence cross-check hardening

- Added explicit prior four-hour EMA200, prior candle timestamp/close/EMA20, current candle open, and 20/55/100 Donchian prior highs to the signal evidence packet.
- The strategy computes breakout and reclaim booleans from the same rounded values it publishes, avoiding hidden-precision disagreements at the paper boundary.
- The paper engine now independently reconstructs the EMA200 slope, Donchian breakout vote count, and complete adjacent-candle EMA20 reclaim before candidate ranking. Missing, coercible, reordered, stale/non-adjacent or contradictory evidence is rejected.
- Added regression cases for contradictory EMA200 slope, missing/reordered/malformed Donchian levels, mismatched vote counts, non-adjacent previous candles, and false pullback-reclaim evidence; retained valid Donchian and pullback paper-entry coverage.
- No entry threshold, spread/volatility gate, fee, slippage, allocation, risk budget, stop, loss limit, ledger schema, live-trading flag or CoinSpot credential scope was changed.
- PR #168 merged as main commit `3ad76d72e1652a927b2569fc5e034b80be0d6201`; PR CI and main CI passed 500 tests with zero failures, including syntax, ASX research and Pages artifact checks.
- Worker v225 was deployed at 100% production allocation (version `5b6bcc54-a7f9-4a13-bab9-2fee02ca566d`, deployment `384fa602-f303-4c3e-a76c-c2820015ec0c`). Its deployed bundle contained the slope and trigger-evidence guards and no live-execution modules.

## 2026-11-30 — isolate confirmed-gap handling by trigger model

- Follow-up review found that requiring a four-hour-adjacent prior candle for every candidate could over-block a Donchian breakout after an independently confirmed zero-trade interval, even though adjacency is specific to the pullback-reclaim trigger.
- The paper boundary now validates the prior candle values for both models, but requires exact four-hour adjacency only for `PULLBACK_RECLAIM`. A non-adjacent prior candle makes the pullback boolean false; a Donchian candidate can still proceed only when its 20/55/100 prior-high votes and every other existing gate independently pass.
- Added regression coverage proving a valid Donchian candidate remains eligible across a confirmed gap while the same non-adjacent evidence blocks a pullback-only candidate.
- This is trigger-model separation, not a threshold relaxation. All market, history, quote, cost, allocation, stop, loss-limit and paper-only checks remain unchanged.
- PR #169 merged as main commit `149466b65eaaa541c6744e939056547f2a45943d`. PR CI #46352955825 and main CI #46353048516 both passed 501 tests with zero failures; JavaScript syntax, ASX research checks and static Pages build/artifact validation passed.
- Cloudflare Worker v226 deployed at 100% production allocation: version `359413a4-06ec-4f79-b089-69e2d85e3d35`, deployment `3beeb8a8-ec23-42ce-9d5f-90cf47009ed9`, created 30 November 2026 at 04:25:06 UTC. Five-minute cron remains `*/5 * * * *`.
- Cloudflare Pages production deployment `cd0c2d1b-3a33-464e-970f-4c89a0485db7` reached `success` for main commit `149466b65eaaa541c6744e939056547f2a45943d`.
- Actual scheduled Worker v226 scan completed at 04:25:37.234 UTC: `COLLECTING_LIVE_DAY`, 2 of 36 history requests, no last error; Cloudflare telemetry independently recorded version `359413a4-06ec-4f79-b089-69e2d85e3d35`, cron `*/5 * * * *`, outcome `ok`, 2,870 ms wall time and 58 ms CPU time. Status and history KV timestamps both reached `04:25:37.234Z`; the paper-account last-change timestamp remained `04:20:37.217Z` because the ledger did not change. KV diagnostic status was `CONSISTENT_IN_MEMORY_SNAPSHOT`.
- Latest current-day batches were complete: BTC/AUD 234 trades and ETH/AUD 54 trades, zero partial records and zero pending windows. Both pairs retained 126 daily candles; validated four-hour candles were BTC 716 and ETH 718. Each signal window had 240 actual candles; BTC had no missing intervals and ETH had one independently confirmed zero-trade interval. No synthetic candles or unverified history days.
- Authenticated provider reconciliation remains `AUTHENTICATED`: BTC 858 full-day trades matched 858 partition trades; ETH 172 matched 172; out-of-range trades zero. Last probe 29 November 2026 13:15:37 UTC; next 24-hour revalidation due 30 November 2026 13:15:37 UTC.
- Both markets remain `NO_TRADE` / `NOT_BULLISH`. BTC spread 44.53 bps passes the 50 bps ceiling, but daily trend distance is -13.77%, four-hour EMA50/EMA200 spread -8.37%, long-term slope -1.015%, and breakout votes zero. ETH spread 38.96 bps passes, but daily trend distance is -20.13%, four-hour EMA50/EMA200 spread -11.97%, long-term slope -1.439%, and breakout votes zero. AI review remains `NOT_REQUIRED` because neither market has a qualifying deterministic candidate.
- Actual paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Paper-only remains true, `liveTradingEnabled` false, CoinSpot credentials read-only. The deployed bundle contains the new slope/Donchian/gap guards and no `coinspot-live.js` or `live-execution-guard.js`. No real orders, cancellations, withdrawals or transfers submitted; no live-safety flags changed.
- Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because no owner browser session was available.

## 2026-11-30 — MTF validated-candle entry anchors and v227 production verification

- PR #171 merged as main commit `c783b80916ce5311f001136d8c89bea38de81d69`. The strategy snapshot now carries versioned compact entry evidence derived from validated CoinSpot history: last completed daily close, current four-hour open/close, preceding actual four-hour timestamp/close, and the 20/55/100 prior highs. The paper-entry boundary matches candidate evidence to those anchors, rejects a daily candle that was not complete by the signal candle close or is older than 48 hours, and preserves the confirmed-gap distinction: Donchian may use actual prior candles across a confirmed zero-trade interval; pullback reclaim still requires exact adjacency.
- Added regression coverage for daily-close mismatch, incomplete/future daily candle, four-hour open mismatch, previous-candle timestamp/close mismatch, and Donchian prior-high mismatch. Updated monotonic-signal, runtime and simulation fixtures to include validated history anchors. No entry thresholds, AI gate policy, fees, slippage, allocation, risk budget, stops, daily loss limit, CoinSpot credential scope or live-trading safety flag changed.
- PR CI runs #46358782612 and #46358776262 passed 501/501 tests, zero failures. Main validation run #46358867052 passed 501/501; syntax checks, ASX research checks and static Pages build passed. Main Pages build/deploy run #46358866449 and Worker deploy run #46358867009 succeeded.
- Cloudflare Worker v227 deployed at 100%: version `4dfcb99b-3a06-4b32-b244-8e95b8894583`, deployment `081250df-dd57-4edd-8358-60cd574a8293`, created 30 November 2026 at 05:20:39 UTC. Five-minute cron remains `*/5 * * * *`. Deployed bundle contains the new history-anchor guard and does not contain `coinspot-live.js`, `live-execution-guard.js`, `/my/buy` or `/my/withdraw`.
- Cloudflare Pages production deployment `690b4326-6faf-40c2-8d08-fafc3cb84573` reached `success` for main commit `c783b80916ce5311f001136d8c89bea38de81d69`.
- Actual scheduled Worker v227 scan completed at `2026-11-30T05:25:37.280Z`. Cloudflare telemetry recorded script version `4dfcb99b-3a06-4b32-b244-8e95b8894583`, scheduled trigger `*/5 * * * *`, status `COLLECTING_LIVE_DAY`, two history requests and no last error. Post-deployment telemetry recorded zero `COINSPOT_MTF_SCAN_ERROR`, `COINSPOT_MTF_SYNC_SKIP` or `COINSPOT_MTF_HISTORY_ERROR` events.
- Latest current-day history batches completed: BTC/AUD 282 accepted trades and ETH/AUD 58; partial records zero, pending windows zero. Both pairs retain 126 daily candles and 720 four-hour slots. Invalid OHLCV records and duplicate timestamps are zero. Validated four-hour candles: BTC 716, ETH 719. Both signal windows contain 240 actual candles; BTC has no missing intervals and ETH has one independently confirmed zero-trade interval. No synthetic candles.
- Authenticated provider reconciliation remains `AUTHENTICATED`: BTC 858 full-day trades match 858 partition trades; ETH 172 match 172; out-of-range trades zero. Last probe `2026-11-29T13:15:37.222Z`; next 24-hour revalidation due `2026-11-30T13:15:37Z`.
- KV history/status/strategy timestamps converged at `2026-11-30T05:25:37.280Z`; diagnostic status is `CONSISTENT_IN_MEMORY_SNAPSHOT`, next-date values match, pending history sync is false and last error is null.
- Both markets remain `NO_TRADE` / `NOT_BULLISH`. BTC spread 16.00 bps passes the 50 bps ceiling, but daily trend distance is -13.773%, four-hour EMA50/EMA200 spread -8.371%, long-term slope -1.015% and breakout votes zero; failed gates are daily trend, four-hour trend, positive long-term slope and entry trigger. ETH spread 46.23 bps passes, but daily trend distance is -20.132%, four-hour EMA50/EMA200 spread -11.968%, long-term slope -1.439% and breakout votes zero; failed gates are daily trend, four-hour trend and positive long-term slope. AI review is `NOT_REQUIRED` because neither market has a deterministic candidate.
- Actual paper ledger remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Paper-only remains true and `liveTradingEnabled` false. Worker settings expose only CoinSpot read-only key/secret bindings, no live-write credential binding. No real orders, cancellations, withdrawals or transfers submitted; no live-trading safety flags changed.
- Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner browser session was not available.


## 2026-11-30 strict CoinSpot UTC timestamp and candle-cache validation

- [x] Restrict provider timestamp offsets to the ISO-8601 ±14:00 maximum; reject unknown `-00:00` offsets and non-zero minutes at ±14 hours.
- [x] Require merged cached OHLCV candle timestamps to equal their canonical UTC `Date.prototype.toISOString()` representation.
- [x] Add regression tests for valid +14:00 normalization, invalid +14:01/+15:00/+23:00/-00:00 provider timestamps, offset candle timestamps and non-canonical UTC spellings.
- [x] PR #172 merged as `456b25321b4d4b4ca5eb9095d2706f79697a4d13`; main CI #1993 passed 501/501 tests and all syntax, ASX research and Pages build checks.
- [x] Worker v228 deployed at 100% as `f64a36bf-9de6-4897-b20d-4ae666c624b9` (deployment `e7324c42-9708-4474-bc62-e72412ff3227`); five-minute cron retained. Pages deployment `b2403193-9b2f-4963-849f-bac6857a1504` succeeded for the same commit.
- [x] Actual post-deploy scan at `2026-11-30T06:10:37.307Z`: outcome ok, wall 4,177 ms, CPU 59 ms, two history requests; paper-sync acquire/release HTTP 200.
- [x] BTC/AUD and ETH/AUD data validated, 240 actual four-hour candles per signal window; ETH's single missing interval independently reconciled as zero-trade. Current-day batches had zero partial records and zero pending windows.
- [x] KV account/status/history clocks matched; paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, zero open positions and zero closed trades. Paper-only true, live trading false.
- [x] Current entry blockers remain bearish multi-timeframe structure: both markets fail daily trend, four-hour trend and positive long-term slope; BTC additionally fails entry trigger. No threshold relaxation.
- [ ] Next authenticated provider reconciliation due around `2026-11-30T13:15:37Z`; owner-authenticated Cloudflare Access browser-session smoke test still awaits an authenticated owner session.


## 2026-11-30 — MTF signal/quote spread evidence reconciliation

- Found that the paper-entry boundary independently validated the executable quote spread and separately checked the signal's spread against the 50 bps ceiling, but did not require the two values to describe the same quote snapshot.
- Added a strict numeric reconciliation between `signal.indicators.spreadBps` and the validated `quote.spreadBps` before a candidate can be ranked or entered. The quote remains authoritative for execution costs and ranking; mismatched metadata fails closed.
- Updated the spread-changing MTF and AI-review simulation fixtures to keep signal evidence aligned with each synthetic executable quote. Added regressions for both understated and overstated signal spreads and retained a valid matching-spread candidate.
- No market threshold, fee/slippage, allocation, risk budget, stop, loss limit, provider permission, or paper/live safety flag changed.
- CI, merge, Worker/Pages deployment and production runtime verification are pending.


## 2026-11-30 — MTF signal/quote spread reconciliation and v229 production verification

- PR #174 merged as main commit `d92b9db750f69912a29f24ff2fa01eec13978a31`. The paper-entry boundary now requires the strategy's numeric `signal.indicators.spreadBps` to match the independently validated executable `quote.spreadBps` before candidate ranking or simulated entry. Understated or overstated spread metadata fails closed even if both values are individually below 50 bps; the executable bid/ask remains the source of truth.
- Added regression tests for both mismatch directions and a valid matching candidate. Updated spread-changing MTF and AI-review simulation fixtures to keep signal evidence aligned with each synthetic executable quote. No spread ceiling, trend/trigger/liquidity/volatility gate, fee/slippage, allocation, risk budget, stop, daily-loss limit, provider permission, or paper/live safety flag changed.
- PR CI #46371444960 and main CI #46371574344 each passed 502/502 deterministic tests with zero failures. JavaScript syntax, ASX research and static Pages build checks passed.
- Cloudflare Worker v229 deployed at 100%: version `894241d5-0066-4470-9b79-c8394bd833a6`, deployment `a5eec280-3ec2-46f2-b80b-8867ea83c63d`. Five-minute cron remains `*/5 * * * *`. Worker deploy workflow #46371574323 succeeded.
- Cloudflare Pages production deployment `0d26f4c4-d4a8-4c96-a1dc-ee2872f2f028` succeeded for main commit `d92b9db750f69912a29f24ff2fa01eec13978a31`; Pages workflow #46371573517 succeeded.
- Actual scheduled Worker v229 scan completed at `2026-11-30T07:10:37.230Z`: outcome `ok`, 2,108 ms wall time, 75 ms CPU, 2 of 36 history requests, no last error; Durable Object paper-sync acquire/release both returned HTTP 200. The deployed bundle contains the spread-evidence guard and paper module, and does not contain the live execution module or CoinSpot withdrawal path.
- Current-day history batches completed: BTC/AUD 364 accepted trades and ETH/AUD 68; partial records zero, pending windows zero. Both pairs retain 126 daily candles and 720 four-hour slots. Validated four-hour candles: BTC 716, ETH 719. Each signal window contains 240 actual candles; BTC contiguous, ETH one independently confirmed zero-trade interval. No synthetic candles or unverified history days.
- Authenticated provider reconciliation remains `AUTHENTICATED`: BTC 858 full-day trades match 858 partition trades; ETH 172 match 172; out-of-range trades zero. Last probe `2026-11-29T13:15:37.222Z`; next 24-hour revalidation due around `2026-11-30T13:15:37Z`.
- Paper account, status and history KV clocks converged at `2026-11-30T07:10:37.230Z`; diagnostic `CONSISTENT_IN_MEMORY_SNAPSHOT`, next-date values match, pending history sync false and last error null.
- BTC/AUD remains `NO_TRADE` / `NOT_BULLISH`: spread 16.53 bps passes, but daily trend distance -13.773%, four-hour EMA50/EMA200 spread -8.371%, long-term slope -1.015%, breakout votes zero; failed gates are daily trend, four-hour trend, positive long-term slope and entry trigger. ETH/AUD remains `NO_TRADE` / `NOT_BULLISH`: spread 64.62 bps exceeds 50 bps; daily trend distance -20.132%, four-hour spread -11.968%, long-term slope -1.439%; failed gates are daily trend, four-hour trend, positive long-term slope and liquidity. AI review remains `NOT_REQUIRED` because neither market has a qualifying deterministic candidate. No entry threshold was relaxed.
- Actual paper ledger remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Paper-only true, `liveTradingEnabled` false, CoinSpot credentials read-only. No real orders, cancellations, withdrawals or transfers submitted; no live-trading safety flags changed. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner session was not available.


## 2026-11-30 — CoinSpot daily/four-hour aggregate reconciliation

- Found that stored daily and four-hour candles were individually validated and their trade counts reconciled to the completed-order date ledger, but a positive, structurally valid daily OHLCV record could still disagree with the aggregate of its validated four-hour candles.
- Added cross-timeframe reconciliation for each UTC day validated on both timeframes: open, high, low, close, base volume and trade count must match; AUD quote volume must also match whenever either timeframe provides it. Rounding tolerances are explicit and bounded.
- A mismatch now marks the date unverified and withholds both its daily and four-hour candles from strategy inputs. Confirmed zero-trade intervals remain valid when the remaining actual four-hour bars reconcile to the daily candle; no synthetic bars are introduced.
- Added regressions for each daily OHLC field, base-volume and quote-volume mismatches, a matching quote-volume day, and a reconciled zero-trade interval.
- No entry thresholds, provider request budgets, fee/slippage, position sizing, stops, daily-loss controls or paper/live safety flags changed.
- PR #175 merged as `9e4bb94f9564ca17f283f0519021e658fd097bf9`. Main CI #46380962866 passed 506/506 tests; `npm run check`, ASX research checks and Pages build passed. Worker deployment workflow #46380962777 succeeded. Worker v230 (`de3b496a-3394-4963-a3e0-bb3b20760dba`) is at 100% traffic under deployment `c9423eb7-3bd7-4180-af75-29549dbbdcce`; production Pages deployment `1d779d1b-16fa-4c40-8fc0-629b38f5d408` succeeded from the same main commit.
- Post-deployment scheduled scan completed at `2026-11-30T08:25:37.207Z`: `COLLECTING_LIVE_DAY`, last error null, 6/36 history requests, and account/status/history KV timestamps and next-date cursors matched (`CONSISTENT_IN_MEMORY_SNAPSHOT`).
- Live CoinSpot retrieval accepted 492 BTC/AUD and 76 ETH/AUD current-day trades, with zero partial records and zero pending windows. Stored history remains 126 daily candles and 720 four-hour slots per pair; validated four-hour candles are 717 BTC and 719 ETH. Each signal window has 240 actual candles; BTC is contiguous and ETH has one independently confirmed zero-trade interval.
- Independent production audit reconciled daily versus four-hour OHLC, base volume, trade count and available AUD quote volume on 120 overlapping BTC days and 121 overlapping ETH days, with zero mismatches. The v230 snapshot reports `crossTimeframeMismatchDays: []` for both markets and `historyIntegrityStatus: VALIDATED`.
- Provider probe remains `AUTHENTICATED`: BTC 858/858 and ETH 172/172 full-day versus partition trades, zero out-of-range trades. Next 24-hour revalidation is due around `2026-11-30T13:15:37Z`.
- Both pairs remain `NO_TRADE` / `NOT_BULLISH`. BTC spread 22.32 bps and ETH 32.79 bps pass the 50 bps ceiling; blockers are daily trend distance (-13.773% BTC, -20.132% ETH), four-hour trend spread (-8.336% BTC, -11.901% ETH), negative long-term slope (-1.002% BTC, -1.417% ETH), and zero breakout votes. AI review remains `NOT_REQUIRED` because neither pair has a qualifying deterministic candidate; no thresholds were relaxed.
- Paper ledger remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Paper-only remains true, `liveTradingEnabled` false, and CoinSpot credentials read-only. No real orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags changed. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner session was not available.


## 2026-11-30 — Fail closed on unverifiable MTF history status metadata

- Found that minimumCoinSpotMtfHistoryRevision treated missing or non-object historySyncConsistency metadata as null, and accepted unrecognized status strings when their timestamp fields happened to look valid. This could bypass the lower-bound comparison against the last confirmed history revision.
- Added an explicit allowlist for the supported consistency states. Missing, malformed or unknown metadata is now classified as UNVERIFIABLE; the scan does not advance historical KV state or permit new paper entries.
- Reuse a previous cursor only when the previous guard explicitly records VALIDATED, STALE or UNVERIFIABLE and both expected cursor fields are canonical and not future-dated. A first-ever BLOCKED_SYNC_ERROR with no confirmed revision remains retryable.
- The runner records the exact metadata diagnostic and blocked revision guard, preserves the last known-good cursor where available, and still retrieves fresh public BTC/AUD and ETH/AUD quotes. Existing paper positions therefore remain eligible for deterministic protective management while new entries and history advancement are blocked.
- Added unit regressions for missing consistency, malformed consistency, unsupported statuses, trusted previous-guard fallback and retryable first-ever provider errors. Added runtime regressions confirming no authenticated history request or history KV mutation occurs for unverifiable metadata while both fresh public quotes remain available.
- No market-entry thresholds, provider permissions, fee/slippage assumptions, allocation, risk budget, stops, daily-loss limits, CoinSpot credentials, paper/live safety flags or live execution routes changed.
- PR #178 merged as d7dea0ef13d2d371893d019d3f432783854b2bbf. PR CI #46387806661 passed: deterministic tests, JavaScript syntax, ASX research checks, Pages build and deployable artifact upload all succeeded.
- Cloudflare Worker v232 (1cb33c29-8bd0-4b4c-bf1c-7797f6b62dea) deployed at 100% traffic under deployment a63160e9-d8e3-41d4-92c9-99181ee61011. Five-minute cron remains */5 * * * *. Production Pages deployment 970eb8b0-82eb-4772-b15f-8a5994bb52ad completed successfully from the merged commit.
- Actual v232 scheduled scan completed at 2026-11-30T09:10:37.340Z: COLLECTING_LIVE_DAY, last error null, 6/36 history requests. Cloudflare telemetry confirmed version 1cb33c29-8bd0-4b4c-bf1c-7797f6b62dea, 4,735 ms wall time, 93 ms CPU time, and Durable Object paper-sync acquire/release HTTP 200.
- Current-day history batch accepted 570 BTC/AUD and 90 ETH/AUD trades, with zero partial records and zero pending windows. Authenticated provider probe remains AUTHENTICATED: BTC 858/858 and ETH 172/172 full-day versus partition trades; zero out-of-range records.
- Stored history remains 126 daily candles and 720 four-hour slots per pair. Validated daily candles: 126 BTC and 126 ETH; validated four-hour candles: 717 BTC and 720 ETH. Each signal window contains 240 actual candles; BTC is contiguous and ETH has one independently confirmed zero-trade interval. Cross-timeframe mismatch dates: zero.
- KV account, status and history clocks converged at 2026-11-30T09:10:37.340Z; consistency CONSISTENT_IN_MEMORY_SNAPSHOT; history revision guard VALIDATED; last error null.
- Both pairs remain NO_TRADE / NOT_BULLISH. BTC spread 44.34 bps passes the 50 bps ceiling; failed gates are daily trend (-13.773%), four-hour trend (-8.336%), positive long-term slope (-1.002%) and entry trigger. ETH spread 63.25 bps exceeds the ceiling; failed gates are daily trend (-20.132%), four-hour trend (-11.901%), positive long-term slope (-1.417%), entry trigger and liquidity. Breakout votes are zero; AI review remains NOT_REQUIRED because neither market has a qualifying deterministic candidate. No thresholds were relaxed.
- Paper ledger remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, A$0 fees, zero open positions and zero closed trades. Performance remains INSUFFICIENT_SAMPLE; no profitability claim.
- Paper-only remains true, liveTradingEnabled false and CoinSpot credentials read-only. No real orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags changed. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner session was unavailable.


## 2026-11-30 — Preserve protective paper stops during MTF status KV propagation gaps

- Added a runtime regression for the recent fail-closed missing-status-key path. The fixture begins with a valid open BTC/AUD paper position, makes the status snapshot unavailable, and supplies a fresh public bid below the stored trailing stop.
- Verified the runner blocks authenticated history requests and new entries, does not advance the history key or synthesize/overwrite the missing status key, but still applies and persists the protective trailing-stop close from the fresh public quote. The test also asserts `paperOnly: true` and `liveTradingEnabled: false`.
- PR #183 merged as `666d8cb4a40808551e86a003945c9adde842ad2d`. PR CI #46397393037 and main CI #46397656669 passed 511/511 deterministic tests, zero failures. JavaScript syntax, ASX research checks and Pages build passed. Pages production deployment `b6084a4b-7f47-4bfc-b459-8c7b3eaa2263` succeeded for the merged commit.
- The merge changed tests only, so no Worker redeployment was required. Current production remains Worker version 234 (`c961f2a6-d48e-4aed-956e-6e2e071c9ba6)), deployment `36900a21-8ece-4e1a-956c-f25fdb8cfb38`, at 100% traffic. The deployed version exposes fetch and scheduled handlers; its deployed bundle contains `index.js` and its source map, with no live-execution module, live write/withdrawal route strings, or live-write credential binding. The five-minute cron remains `*/5 * * * *`.
- Actual production KV scan at `2026-11-30T10:10:37.201Z`: `COLLECTING_LIVE_DAY`, last error null, 6/36 history requests. Paper account, status and strategy clocks matched; `CONSISTENT_IN_MEMORY_SNAPSHOT`; history revision guard `VALIDATED`; next-date cursors match.
- Latest current-day authenticated read-only history batch accepted 610 BTC/AUD and 94 ETH/AUD trades, both complete with zero partial records and zero pending windows. Stored history remains 126 daily candles and 720 four-hour slots per pair. Validated four-hour candles: 717 BTC and 720 ETH; each signal window has 240 actual candles. BTC is contiguous; ETH has one independently confirmed zero-trade interval. Cross-timeframe mismatch days: zero; no synthetic candles were added.
- Provider probe remains `AUTHENTICATED`: BTC 858 full-day trades reconcile to 858 partition trades; ETH 172 reconcile to 172; out-of-range trades zero. Last probe `2026-11-29T13:15:37.222Z`; next 24-hour revalidation due around `2026-11-30T13:15:37Z`.
- Both pairs remain `NO_TRADE`. BTC spread 16.72 bps passes the 50 bps ceiling, but daily trend distance is -13.773%, four-hour trend spread -8.336%, long-term slope -1.002%, and breakout votes zero; failed gates: daily trend, four-hour trend, positive long-term slope and entry trigger. ETH spread 58.58 bps exceeds the ceiling; daily trend distance -20.132%, four-hour trend spread -11.901%, long-term slope -1.417%, breakout votes zero; failed gates additionally include liquidity. AI review remains `NOT_REQUIRED` because neither pair has a qualifying deterministic candidate. No thresholds were relaxed.
- Paper ledger as of the scan: A$100 starting capital, cash and equity; A$0 realised/unrealised/net P&L, A$0 fees, A$0 daily loss, zero open positions and zero closed trades. Fee evidence is complete; performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Risk settings unchanged: 0.5% equity risk, 25% max allocation, 0.1% fee per side, 15 bps slippage per side, 50 bps max entry spread, A$3 daily loss cap, 2.5 ATR initial stop, 3 ATR trailing stop and 30-day maximum holding period.
- Paper-only remains true, `liveTradingEnabled` false and CoinSpot credentials read-only. No real orders, cancellations, withdrawals or transfers submitted; no live-trading safety flags changed. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner session was not available.


## 2026-11-30 — Reconcile MTF liquidity gate to validated four-hour volume

- Closed PR #184 as merge commit `3398414d85581042d6f540fcd39c4a6fcde93cb2`. The strategy now exposes the latest completed four-hour base-asset volume; the validated history summary persists the same value; the paper-entry guard requires both values to be positive and reconcile within metric tolerance before accepting the liquidity gate. The status snapshot and scheduled diagnostics retain the evidence.
- Added regression coverage for missing, zero, and mismatched signal/history volume; verified the strategy emits the actual candle volume and updated runtime/monotonic/simulation fixtures. PR CI #2094 and main CI #2095 both passed 512/512 tests, zero failures; syntax checks, ASX research checks and Pages build passed.
- Cloudflare Worker v235 (`21b6e9dd-d8e3-4cdd-a1bd-44d6d395e1b1`) deployed at 100% under deployment `ba238ecc-4287-4d78-9983-edd662318332` at `2026-11-30T11:18:28Z`. Fetch and scheduled handlers remain present; five-minute cron remains `*/5 * * * *`. Cloudflare Pages deployment `f3a95359-f8f4-4c3c-8443-e14261a17054` succeeded for merge commit `3398414d85581042d6f540fcd39c4a6fcde93cb2`.
- Actual post-deployment scheduled scan persisted at `2026-11-30T11:20:37.210Z`: `COLLECTING_LIVE_DAY`, last error null, history/status/strategy clocks converged at the same timestamp, `CONSISTENT_IN_MEMORY_SNAPSHOT`, and revision guard `VALIDATED` against the preceding confirmed revision. Current-day history batches accepted 674 BTC/AUD trades and 106 ETH/AUD trades (5 and 1 provider requests respectively), both complete with zero partial records and zero pending windows.
- BTC/AUD and ETH/AUD each retain 126 daily candles and 720 stored four-hour slots; validated counts remain 126 daily / 717 four-hour for BTC and 126 daily / 720 four-hour for ETH. Each signal window has 240 actual candles; BTC is contiguous and ETH has one independently confirmed zero-trade interval. No synthetic candles were introduced.
- The new production volume evidence reconciled exactly: BTC/AUD signal and validated history both report `4.94485235` base units; ETH/AUD both report `6.92190562`. Both spreads pass the 50 bps ceiling (19.98 and 39.01 bps), but both remain `NO_TRADE`: daily trend distance -13.773% / -20.132%, four-hour EMA50/EMA200 spread -8.336% / -11.901%, long-term slope -1.002% / -1.417%, breakout votes zero. Failed gates are daily trend, four-hour trend, positive long-term slope and entry trigger. AI review remains `NOT_REQUIRED` because neither market has a qualifying deterministic candidate; no thresholds were relaxed.
- Paper ledger at the verified scan remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, A$0 fees, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Risk controls remain unchanged: 0.5% equity risk, 25% maximum allocation, 0.1% fees per side, 15 bps slippage per side, 50 bps maximum entry spread, A$3 daily loss cap, 2.5 ATR initial stop, 3 ATR trailing stop and 30-day maximum holding period. Paper-only true, live trading false, CoinSpot credentials read-only; no real orders, cancellations, withdrawals or transfers were submitted and no live-trading safety flags changed.
- Next authenticated provider reconciliation remains due around `2026-11-30T13:15:37Z`. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner browser session was unavailable.

## 2026-11-30 — Fail closed on missing or malformed CoinSpot MTF cron timestamps

- The scheduler previously fell back to the current wall-clock minute when `ScheduledEvent.scheduledTime` was absent or non-numeric. That fallback could start a CoinSpot history scan in an unintended slot and undermine the explicit :00 reservation/subrequest isolation.
- Require the Cloudflare event timestamp to be a positive safe-integer millisecond value and derive the schedule slot from its UTC minute. Seconds within that minute are valid: production telemetry records the scheduled event at :37 seconds after the minute boundary, so an exact-minute alignment check would incorrectly suppress every valid MTF slot. Missing, string-valued, non-finite, fractional and out-of-range timestamps remain rejected; no wall-clock fallback is used.
- Add a deterministic regression that fixes the wall clock to an eligible :05 minute and proves an event without `scheduledTime` still fails closed, covers malformed timestamp boundaries, and accepts a real event timestamp with seconds inside an eligible slot.
- Paper-only scope and all live-trading safety flags, read-only CoinSpot credentials, entry thresholds, fees, slippage, sizing, stops and daily-loss limits remain unchanged. No exchange order, cancellation, withdrawal or transfer path is added.
- PR #185 merged as `a77b4df0fccb859ab78455871387d19be01655f1`; the first implementation removed the unsafe wall-clock fallback. Production telemetry then showed Cloudflare scheduled timestamps at :37 seconds within each UTC five-minute slot, so PR #186 corrected the guard to use the UTC minute bucket without requiring exact minute alignment. PR #186 merged as `b3f3d6c7deb61177f7023046315b31bec025d10a`.
- PR CI #46416472970 and main CI #46416592324 passed all 513 deterministic tests, zero failures; JavaScript syntax, ASX research and Pages build checks passed.
- Cloudflare Worker v237 (`22bc1ce4-1165-4be7-bdae-d1ae7a43770d`) deployed at 100% under deployment `52686bb5-84cc-4b94-81fa-e1814e23d030` at `2026-11-30T12:14:33Z`; Worker deployment workflow #46416592480 succeeded. The `*/5 * * * *` cron and eleven MTF slots remain unchanged. Cloudflare Pages production deployment `a2dbcaf1-18e5-4ae5-a3e7-c4fbe86df9c0` succeeded for main commit `b3f3d6c7deb61177f7023046315b31bec025d10a`.
- The first post-deployment v237 MTF scan completed at `2026-11-30T12:15:37.252Z`; Cloudflare telemetry identified script version `22bc1ce4-1165-4be7-bdae-d1ae7a43770d`, outcome `ok`, and scheduled timestamp `1796040937` (12:15:37Z). This proves the real :15:37 scheduled event is accepted while missing/malformed timestamps fail closed in the deterministic regression.
- The scan reported `COLLECTING_LIVE_DAY`, last error null, 6/36 history requests, `CONSISTENT_IN_MEMORY_SNAPSHOT`, and `historyRevisionGuard.status=VALIDATED`; history, strategy and paper-account clocks converged at the scan timestamp.
- Both pairs retain 126 daily candles and 720 four-hour slots. Validated four-hour counts are 718 BTC and 720 ETH; both signal windows contain 240 actual candles, BTC contiguous and ETH with one independently confirmed zero-trade interval. An independent persisted-array audit found zero invalid OHLCV records, duplicate timestamps, noncanonical timestamps or misaligned candles; complete-day daily/four-hour aggregates matched on 119 BTC days and 117 ETH days.
- BTC/AUD remains `NO_TRADE`: spread 38.06 bps passes, but daily trend distance -13.773%, four-hour trend spread -8.300%, long-term slope -0.989%, and breakout votes zero; daily trend, four-hour trend, positive long-term slope and entry trigger fail. ETH/AUD remains `NO_TRADE`: spread 67.00 bps exceeds 50 bps, daily trend distance -20.132%, four-hour trend spread -11.830%, long-term slope -1.394%, and breakout votes zero; daily trend, four-hour trend, positive long-term slope, entry trigger and liquidity fail. Both regimes remain `NOT_BULLISH`; AI review is `NOT_REQUIRED` because no deterministic candidate qualifies. No threshold was relaxed.
- Paper ledger remains A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, zero open positions and zero closed trades. Fee evidence is complete; performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- Provider probe remains `AUTHENTICATED`; last check `2026-11-29T13:15:37.222Z`, with the next 24-hour revalidation due around `2026-11-30T13:15:37Z`. Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an authenticated owner session was unavailable.
- Paper-only remains true, `liveTradingEnabled=false`, and CoinSpot credentials remain read-only. No real orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags changed.


## 2026-11-30 — Canonical CoinSpot MTF scheduled-time telemetry

- [x] Successful `COINSPOT_MTF_SCAN` events now emit the authoritative Cloudflare `ScheduledEvent.scheduledTime` as a canonical UTC `scheduledFor` ISO timestamp, separate from the actual `scannedAt` clock.
- [x] Extended the scheduled runtime regression to use a real-world seconds offset (`:37`) and assert that the emitted `scheduledFor` exactly preserves that cursor.
- [x] Updated the deployment smoke checklist and README operational telemetry description.
- [x] Production verification after merge: PR #188 commit `ae48052ac7523c3e9b86c83492f07b946083187b` passed 513/513 tests; Worker v238 (`ffd524b5-cd75-4b39-9dcb-96ba6db376ab`) deployed at 100% under deployment `8740d425-b1ec-48ad-9eb0-7fca7cadc2d4`; Pages deployment `6815576e-68e8-4b89-932d-140af0e2129f` succeeded.
- [x] Actual v238 scheduled scan at `2026-11-30T13:15:37.247Z` emitted `scheduledFor: 2026-11-30T13:15:37.000Z` separately from `scannedAt`. The authenticated provider probe revalidated BTC 868/868 and ETH 114/114 full-day/partition trades, with zero out-of-range trades.
- [x] The probe's request-budget guard intentionally limited follow-on history work to two requests (one per market). ETH's current-day batch completed; BTC's full-day response was saturated and safely split into two 12-hour windows, leaving two pending windows and zero partial records. The cursor was not advanced; the next scheduled slot will resume those windows.
- [x] The A$100 paper ledger remained unchanged: cash/equity A$100, realised/unrealised P&L A$0, no open/closed trades, `paperOnly=true`, `liveTradingEnabled=false`. Both markets remained NO_TRADE because daily trend, four-hour trend, positive long-term slope and entry-trigger gates failed; ETH also failed liquidity. No risk thresholds were relaxed.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding until an owner session is available.


## 2026-11-30 — Verify reserved-slot integration and current MTF production state

- [x] PR #190 added the explicit `COINSPOT_MTF_SCAN_RESERVED` event for the UTC :00 slot; PR #191 added a scheduled-handler integration regression proving that the reserved slot emits canonical telemetry, does not read the CoinSpot MTF ledger, and still dispatches the separate public-data crypto paper scanner. Main now contains merge commit `24fa4559d8f5850126ab9b734fd2c024c748bf77`.
- [x] Cloudflare Worker remains version 240 (`0f611675-a366-41c6-bc46-3ada7a6d8d6c`) at 100% under deployment `fa2604e4-b219-4e79-8b4a-691ae5ff2217`; cron remains `*/5 * * * *`. PR #191 changed tests only, so no Worker redeployment was required. Cloudflare Pages production deployment `43a4f150-431d-4d1a-8e64-af7e30039faf` succeeded for main commit `24fa4559d8f5850126ab9b734fd2c024c748bf77`.
- [x] Actual Worker v240 telemetry confirmed the reserved event at `2026-11-30T16:00:37.250Z`, with `scheduledFor=2026-11-30T16:00:37.000Z`, reason `UTC_MINUTE_ZERO_RESERVED_FOR_OTHER_SCHEDULED_ENGINES`, `paperOnly=true` and `liveTradingEnabled=false`. The subsequent MTF scan at `2026-11-30T16:05:37.351Z` completed successfully as `COLLECTING_LIVE_DAY`, with no last error and 6/36 history requests.
- [x] The 16:05 scan completed its current-day BTC/AUD and ETH/AUD retrieval batches: 1,138 and 140 accepted trades respectively, zero partial records, both batches complete and zero pending windows. Stored history contains 126 daily candles and 720 four-hour slots per pair. The latest completed daily candle is 29 November; the 30 November daily candle is still forming and is not used as a completed daily signal candle. Validated four-hour counts are 719 BTC and 716 ETH; both signal windows contain 240 actual candles. BTC is contiguous. ETH has one independently confirmed zero-trade interval in its signal window and three historical four-hour gaps overall; no synthetic candles were added.
- [x] The last authenticated read-only provider reconciliation remains `AUTHENTICATED` at `2026-11-30T13:15:37.247Z`: BTC 868 full-day trades matched 868 partition trades; ETH 114 matched 114; out-of-range trades zero for both. This probe is still within its 24-hour revalidation interval.
- [x] Account, strategy and history KV timestamps converged at `2026-11-30T16:05:37.351Z`; consistency `CONSISTENT_IN_MEMORY_SNAPSHOT`; history revision guard `VALIDATED` against the preceding confirmed 15:55 revision; pending history sync is null; last error is null.
- [x] BTC/AUD remains `NO_TRADE`: spread 14.30 bps passes the 50 bps ceiling, but daily trend distance is -13.773%, four-hour trend spread -8.284%, long-term slope -0.982%, and breakout votes zero. Daily trend, four-hour trend, positive long-term slope and entry trigger fail. ETH/AUD remains `NO_TRADE`: spread 70.72 bps exceeds the ceiling; daily trend distance is -20.132%, four-hour trend spread -11.799%, long-term slope -1.385%, and breakout votes zero. It additionally fails liquidity. Both regimes are `NOT_BULLISH`; AI review is `NOT_REQUIRED` because no deterministic candidate qualifies. No thresholds were relaxed.
- [x] Production paper ledger at the 16:05 scan remains A$100 starting capital, A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, no open position, zero closed trades and A$0 recorded fees. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim.
- [x] Paper-only remains true, live trading false, and the Worker has only the CoinSpot read-only credential bindings plus the operator-email secret. No live-write credential binding, real order, cancellation, withdrawal or transfer was introduced or submitted; no live-trading safety flag changed.
- [ ] The owner-authenticated Cloudflare Access browser-session smoke test remains outstanding until an authenticated owner browser session is available.
- [ ] The GitHub combined-status endpoint and commit-workflow-run lookup returned no status entries for the merge commit in this run; do not infer CI pass counts from that empty response. Cloudflare Pages production deployment succeeded. Verify the corresponding GitHub Actions run directly when run metadata is available.


- [x] Follow-up Worker v240 scan at `2026-11-30T16:10:37.282Z` was independently confirmed in Cloudflare telemetry at `16:10:42.755Z`; the event's `scheduledFor` was `16:10:37.000Z`, version `0f611675-a366-41c6-bc46-3ada7a6d8d6c`, outcome persisted as `COLLECTING_LIVE_DAY`, and history requests remained 6/36. The completed current-day batches accepted 1,140 BTC/AUD and 140 ETH/AUD trades, zero partial records and zero pending windows.
- [x] The 16:10 KV snapshot remained `CONSISTENT_IN_MEMORY_SNAPSHOT`; account/status/history clocks converged at `2026-11-30T16:10:37.282Z`; history revision guard validated against the 16:05:37.351Z revision; last error null.
- [x] BTC/AUD and ETH/AUD remained `NO_TRADE` for the same bearish multi-timeframe and entry-trigger failures; ETH additionally failed the 50 bps spread/liquidity ceiling. The production ledger remained A$100 cash/equity, zero positions, zero closed trades and zero P&L; performance remains `INSUFFICIENT_SAMPLE`.
- [x] The documentation PR preview deployment `7b03b2f6-e04f-4688-afb3-adad787f1108` completed all Pages stages successfully at `2026-11-30T16:11:28.526Z` for commit `257a4898201b7c317988d59fa7fe22fd6fa81291`.

## 2026-12-01 — Pin CoinSpot MTF zero-trade gap readiness and read-only boundary

- [x] Add a strategy regression at the exact readiness boundary: 210 actual completed four-hour candles with one exactly reconciled zero-trade interval remain eligible for deterministic evaluation; 209 actual candles remain blocked.
- [x] The regression verifies elapsed-time EMA adjustment accounts for the missing interval without adding a synthetic candle to the 210-bar input.
- [x] Correct the operator checklist: readiness requires at least 210 actual four-hour candles, no unverified gaps and at most one daily-count-reconciled zero-trade interval in the active signal window; it does not require 210 contiguous bars when that single interval is proven to contain no trades.
- [x] PR #195 merged as `58edbaa70a015e1c0c78df71963a6768c37d3cfa`. The new read-only isolation regression pins the exact Worker CoinSpot API allowlist, excludes `coinspot-live.js` and `live-execution-guard.js` from the Worker import graph, and limits the Durable Object to paper-sync acquire/release.
- [x] Main CI run #46503844412 passed 519 tests, zero failures. The PR also passed its own CI run #46503194944.
- [x] Cloudflare Pages production deployment `b94bf729-d79d-41d9-ab7c-ba9e8c3d43cf` succeeded for main commit `58edbaa70a015e1c0c78df71963a6768c37d3cfa`.
- [x] Cloudflare Worker v240 remains at 100%: version `0f611675-a366-41c6-bc46-3ada7a6d8d6c`, deployment `fa2604e4-b219-4e79-8b4a-691ae5ff2217`, cron `*/5 * * * *`. PR #195 and this follow-up change tests/documentation only; no Worker runtime redeployment is required.
- [x] Actual v240 telemetry verified MTF scans at 19:45:37, 19:50:37, 19:55:37, 20:05:37 and 20:10:37 UTC on 30 November; the 20:00:37 slot emitted the expected reserved event. All five MTF scans completed as `COLLECTING_LIVE_DAY`, used 10/36 history requests, and the checked interval contained no MTF error or skip events.
- [x] The latest 20:10:37.296Z KV snapshot is `CONSISTENT_IN_MEMORY_SNAPSHOT`, revision guard `VALIDATED`, with matching account/status/history clocks and no last error. BTC/AUD and ETH/AUD current-day batches completed with 1,600 and 152 accepted trades respectively, zero partial records and zero pending windows.
- [x] Retained history has 126 daily candles and 720 four-hour slots for each pair. BTC has 720 validated four-hour candles and a contiguous 240-candle signal window. ETH has 716 validated four-hour candles, three exact confirmed zero-trade intervals across retained history, and one in its 240-actual-candle signal window. Cross-timeframe aggregate checks found zero mismatches across 120 BTC days and 116 ETH days; no synthetic OHLCV candles were stored.
- [x] The authenticated provider probe remains `AUTHENTICATED` from 2026-11-30 13:15:37.247Z: BTC 868 full-day/partition trades and ETH 114/114, with zero out-of-range records. Next 24-hour revalidation is due around 2026-12-01 13:15:37Z.
- [x] Both markets remain `NO_TRADE` / `NOT_BULLISH`. At the latest scan BTC spread was 7.17 bps and ETH 30.04 bps, both within the 50 bps ceiling; both failed daily trend, four-hour trend, positive long-term slope and entry trigger. AI review remains `NOT_REQUIRED` because neither deterministic candidate qualified.
- [x] The production paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, A$0 daily loss, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability claim is supported.
- [x] Paper-only remains true and live trading remains disabled. CoinSpot credentials remain read-only; no live order, cancellation, withdrawal or transfer was submitted, and no live-trading safety flag changed.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding; no owner browser session was available to this run.


## 2026-12-01 — CoinSpot MTF production and Worker import-graph audit

- [x] Re-read the current main branch and production Worker/Pages configuration before changing anything; implementation work is isolated on `edge-production-remediation-20261201-import-graph`, based on main commit `8efbb497b9a738f664122d29d871c8e855616534`.
- [x] Verified GitHub main CI run #2168 succeeded: 520 tests passed, zero failures or skips; the latest Pages build workflow #412 also succeeded.
- [x] Verified Cloudflare Worker `edge-intelligence-api` remains on v240 (version `0f611675-a366-41c6-bc46-3ada7a6d8d6c`) at 100% traffic with cron `*/5 * * * *`. Cloudflare Pages production deployment `c1e69965-b588-4d4b-8eb2-933003db6b9d` succeeded for main commit `8efbb497b9a738f664122d29d871c8e855616534`.
- [x] Actual 2026-11-30 20:55:37.212 UTC scheduled MTF scan completed under Worker v240 with `COLLECTING_LIVE_DAY`, no error, 14/36 history requests, and successful Durable Object paper-sync acquire/release. The 21:00:37 UTC slot emitted the expected reserved-slot event.
- [x] The 20:55:37.212 UTC persisted snapshot reported `CONSISTENT_IN_MEMORY_SNAPSHOT`, a `VALIDATED` history revision guard, matching account/status/history clocks, and no last error.
- [x] CoinSpot Read Only provider probe remained `AUTHENTICATED`: BTC/AUD full-day/partition counts 868/868 and ETH/AUD 114/114, with zero out-of-range trades. The 20:55 batch accepted 1,672 BTC trades and 162 ETH trades, with zero partial records and zero pending windows.
- [x] Retained history contained 126 daily candles and 720 four-hour slots per pair. BTC had 720 validated four-hour candles; ETH had 717. Both active signal windows contained 240 actual candles; ETH had one exactly reconciled zero-trade interval in that window. No synthetic OHLCV candle was persisted.
- [x] BTC/AUD remained `NO_TRADE`: 32.98 bps spread passed the 50 bps ceiling, but daily trend, four-hour trend, positive long-term slope and entry trigger failed. ETH/AUD remained `NO_TRADE`: 70.83 bps spread exceeded the ceiling and the same four trend/entry gates failed, with liquidity also failing.
- [x] The actual AUD paper ledger remained A$100 cash/equity, A$0 realised/unrealised P&L, zero open positions and zero closed trades; performance remains `INSUFFICIENT_SAMPLE`.
- [x] Paper-only remained true and live trading false. No real CoinSpot orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags were changed.
- [x] Subsequent 21:05:37.321 UTC Worker v240 scan also completed successfully: `COLLECTING_LIVE_DAY`, 14/36 history requests, no error, and successful paper-sync acquire/release (HTTP 200). Account/status/history clocks converged at 21:05:37.321 UTC; the revision guard validated the 20:55:37.212 UTC prior revision. BTC/ETH current-day batches accepted 1,680/162 trades, zero partial records and zero pending windows. BTC remained `NO_TRADE` at 27.52 bps; ETH remained `NO_TRADE` at 71.16 bps, with the same bearish trend/entry failures and ETH additionally above the 50 bps spread ceiling.
- [x] Added a regression that traverses the complete static import/re-export/literal-dynamic-import graph rooted at `index.js`, includes the Durable Object export, and rejects transitive imports of isolated live-order modules or live CoinSpot endpoint/signing surfaces. CI validation for this new test is performed on the accompanying pull request.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding; it requires an owner browser session.


## 2026-12-01 CoinSpot MTF exact spread-boundary precision

- Found a reproducible IEEE-754 edge case: a bid/ask pair constructed for exactly 50 bps can calculate as approximately 50.0000000000004 bps, causing strict binary comparison to reject the mathematical boundary.
- Added shared isCoinSpotSpreadWithinLimit with a 256-ULP machine-precision allowance only at the configured boundary. The eligibility comparison uses full-precision input rather than rounding a quote down to pass; a material excess remains rejected. Existing two-decimal ledger display fields are unchanged.
- Applied the same helper to MTF deterministic signal generation, paper-entry quote/signal validation, AI-review input and stored provenance, early-reversal shadow checks, and walk-forward cost validation.
- Added regression tests for exact-boundary acceptance and material-excess rejection across the market-data helper, MTF ledger, deterministic strategy, AI review, shadow signal and walk-forward research.
- No spread ceiling, fee/slippage assumption, sizing rule, stop, daily-loss limit, data requirement, CoinSpot permission, paper-only marker or live-trading safety flag was changed. No real order, cancellation, withdrawal or transfer route was added.
- PR #204 merged as main commit `636f680490b2abee869a8e3a98ac7737c5f386f7`; PR CI #2241 and main CI #2242 each passed 536/536 tests. Worker deploy workflow #267 and Pages workflow #420 both succeeded.
- Worker v243 `f650376d-2aaa-4d20-8d2f-c4b4d6164437` deployed at 100% under deployment `bdd28331-0561-415f-a7d9-5d68a9568b4b`; the `*/5 * * * *` cron remains enabled. Pages production deployment `5be48451-8d00-40a8-92ff-d3f624ed6142` succeeded for the same main commit.
- Actual post-deployment v243 scan at `2026-12-01T08:20:37.274Z` completed with `COLLECTING_LIVE_DAY`, no error, and 2/36 historical requests. Cloudflare telemetry recorded zero MTF scan errors in the checked post-deploy window.
- KV status/history clocks converged at the scan timestamp; consistency was `CONSISTENT_IN_MEMORY_SNAPSHOT`, revision guard `VALIDATED`, and last error null.
- BTC/AUD and ETH/AUD history integrity remained `VALIDATED`: each had 127 validated daily candles (126 completed) and 720 four-hour slots; validated four-hour counts were 717 BTC / 720 ETH (716 / 719 completed). Both signal windows had 240 actual candles; BTC was contiguous and ETH retained one independently confirmed zero-trade interval. No synthetic candles were introduced.
- Latest completed current-day batches accepted 448 BTC and 66 ETH trades, with zero partial records and zero pending windows. The authenticated provider reconciliation remains BTC 868/868 and ETH 114/114 full-day/partition trades, zero out-of-range; next 24-hour revalidation is due around `2026-12-01T13:15:37Z`.
- Both markets remain `NO_TRADE` / `NOT_BULLISH`: BTC spread 55.63 bps and ETH 59.19 bps; both fail daily trend, four-hour trend, positive long-term slope and entry trigger, and both currently fail the 50 bps liquidity ceiling. AI review remains `NOT_REQUIRED`; no entry was forced.
- Production paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, zero open positions and zero closed trades; performance remains `INSUFFICIENT_SAMPLE`.
- Worker bindings retain CoinSpot read-only key/secret only; paper-only is true and live trading false. No real orders, cancellations, withdrawals or transfers were submitted and no live-trading safety flags changed.

- Review also found the Worker deployment path filter omitted early-reversal-shadow.js and early-reversal-walk-forward.js even though index.js imports them. Added both paths and a regression that compares all literal static/dynamic imports against the deployment filter, so future edits to either research module trigger a Worker deployment.

## 2026-12-02 — Fail closed on inconsistent CoinSpot MTF signal-window gap evidence

- Found a defence-in-depth gap at the paper-ledger boundary: it trusted signalWindowStatus plus the broad history-integrity flag, but did not independently reconcile the exact active-window missing, confirmed-zero-trade, unverified and elapsed-interval counts before accepting a candidate or advancing an open position's trailing-stop high-water mark.
- The paper boundary now requires integer gap counts, zero unverified gaps, missingIntervals = confirmedZeroTradeIntervals + unverifiedGaps, no more than one confirmed zero-trade interval, elapsedIntervals = actualCandles + missingIntervals, and an exact status/count pairing. Only a contiguous window or exactly one independently reconciled zero-trade interval passes.
- Added regression coverage proving a valid single zero-trade interval remains eligible while missing, malformed, mismatched, unverified and multiple-gap evidence fails closed. Updated runtime position/stop fixtures to carry the full gap-evidence contract.
- Updated README and operator smoke checklist. No candle is fabricated; the 210-actual-four-hour-candle minimum, strategy thresholds, spread ceiling, fees, slippage, position sizing, stops, daily-loss cap, provider permissions, paper-only state and live-trading safety flags are unchanged.
- PR #210 merged as main commit af4a8191d9e1febec252d581a3ec7578c8028818. PR CI #2277 and main CI #2278 each passed 542/542 deterministic tests, zero failures or skips; syntax checks and the 20-asset Pages build passed.
- Worker deploy workflow #269 succeeded. Worker v245 (35bbcf56-937e-46d7-981b-628cbfe317fd) is deployed at 100% under deployment f2b42123-90f1-495d-84de-e2714032546d; the */5 * * * * cron is unchanged. Pages workflow #426 succeeded with production deployment 6eedccc5-e047-4127-abef-e3762fd36b75 for the merged main commit.
- The first post-deploy v245 MTF scan at 2026-12-01T16:10:37.230Z completed as COLLECTING_LIVE_DAY with no last error and 6/36 history requests. Cloudflare telemetry at 16:10:42.338Z confirms version 35bbcf56 and paperOnly=true/liveTradingEnabled=false.
- KV history, account and status clocks converged at 2026-12-01T16:10:37.230Z; ledger/history consistency is CONSISTENT_IN_MEMORY_SNAPSHOT and the history revision guard is VALIDATED.
- CoinSpot current-day batches completed with 728 BTC and 182 ETH accepted trades, zero partial records, zero pending windows, and 5/1 API calls respectively. The authenticated provider probe at 2026-12-01T13:15:37.252Z reconciled BTC 652/652 and ETH 140/140 full-day/partition trades, with zero out-of-range trades; next 24-hour revalidation is due around 2026-12-02T13:15:37Z.
- Retained BTC/AUD and ETH/AUD histories each contain 127 daily candles and 720 four-hour slots. Independent audit found zero malformed OHLCV, duplicate, non-canonical, misaligned or unordered records; daily/four-hour aggregates matched on 119 comparable days per market. Both signal windows contain 240 actual candles: BTC is contiguous; ETH has one daily-count-reconciled zero-trade interval (241 elapsed, 1 missing, 1 confirmed). No synthetic candles were introduced.
- Both markets remain NO_TRADE: BTC spread 19.88 bps passes the 50 bps ceiling but daily/four-hour trend, positive long-term slope and entry trigger fail. ETH spread 66.56 bps exceeds the ceiling and the same trend/entry gates fail. AI review remains NOT_REQUIRED; no entry was forced.
- Production ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, zero open positions and zero closed trades; performance remains INSUFFICIENT_SAMPLE. Paper-only remains true, live trading false, and the deployed v245 bundle has no live CoinSpot adapter, live execution guard or order/withdrawal/transfer routes. Only read-only CoinSpot secret bindings remain; no live safety flags were changed.
- Owner-authenticated Cloudflare Access browser-session smoke test remains outstanding because an owner browser session is required.
## 2026-12-02 — CoinSpot transient malformed-response resilience

| Task | Status | Evidence / remaining boundary |
|---|---|---|
| Production incident diagnosis | Verified | Cloudflare telemetry for 2026-12-01 22:55:37.232 UTC recorded a `COINSPOT_MTF_SCAN` with `DATA_OR_SYNC_WARNING`, `BLOCKED_SYNC_ERROR`, zero history requests and `CoinSpot returned an invalid response.`; the ETH public quote also returned invalid JSON. The 23:05 and 23:10 UTC scans then succeeded, confirming a transient upstream response failure rather than persistent credential, KV or strategy failure. |
| Authenticated CoinSpot retry | Implemented | The Read Only adapter now retries one malformed JSON or retryable 408/429/5xx response, as well as transport failures. Every attempt signs a fresh strictly increasing nonce. Authentication/permission errors, unexpected redirects and oversized responses still fail immediately. |
| Public CoinSpot quote retry | Implemented | BTC/AUD and ETH/AUD latest-quote GETs receive one bounded retry for malformed JSON, network/timeout errors and retryable HTTP statuses. Parsed but invalid quote schemas remain rejected. |
| Regression coverage | Added | Tests cover recovery after one malformed response, strictly increasing authenticated nonces, bounded failure after a second malformed response, and fail-closed public quote handling. No market entry, risk, cost or live-trading controls were changed. |
| Production rollout | Pending CI and deployment | Merge only after CI passes. Verify the deployed Worker retries transient malformed responses and continues to reject invalid/authentication responses. |
| Paper-trading safety | Preserved | The retry paths are read-only GET or allowlisted CoinSpot Read Only endpoints. No order, cancellation, withdrawal or transfer route, credential, or live-trading safety flag was added or changed. |


## 2026-12-02 — CoinSpot empty full-day response partition fallback

- A safety review rejected trusting a separate full-day epoch-ms response because it may have an independent result cap. When full-day date and seconds filters are both empty, the backfill now splits that UTC day into two epoch-ms 12-hour partitions.
- The fallback is accepted only while the authenticated provider probe has reconciled the epoch-ms partition format against a non-empty full-day response with zero out-of-range trades. If probe evidence is all-empty, mismatched or unverified, the date cursor remains pending and no candles or signals are advanced.
- The selected two-window checkpoint is validated and resumed across bounded scans. No synthetic candles, strategy threshold changes, fee/slippage changes, position-sizing changes, stop/loss-limit changes or live-trading safety changes.
- Regression coverage exercises the four-scan date → seconds → first partition → second partition sequence and the all-empty/unverified no-advance path.
- **Completed:** PR #220 merged at `2cc9abd9901ea0f3d239922a5dec52ddac249a78`. PR CI run [#2350](https://github.com/ttamlarson/Edge-Intelligence/actions/runs/46779975788) passed 552/552 deterministic tests, zero failures and zero skips; JavaScript syntax checks, ASX research checks and the 20-asset Pages build passed.
- Worker production deployment `cca79a0a-aea6-448b-8843-2db1520ec9d4` is assigned 100% to version `ebef73ac-5539-4b10-96b1-625885922bde`; the `*/5 * * * *` cron remains configured. Pages production deployment `2761374f-d443-4d1b-b7f0-67ae038eb45c` succeeded for the same main commit.
- First post-deployment runtime evidence: scheduled scan `2026-12-02T01:10:37.232Z`, Worker version `ebef73ac-5539-4b10-96b1-625885922bde`, outcome successful, `COLLECTING_LIVE_DAY`, last error null, 2/36 history requests, paper-only true and live trading false. Cloudflare telemetry from 00:00Z–01:11Z recorded 13 successful MTF scans and zero MTF scan-error events.
- Latest completed current-day read-only batches at that scan accepted 78 BTC/AUD trades (39 buys/39 sells) and 10 ETH/AUD trades (5 buys/5 sells); both complete with zero partial records and zero pending windows. The UTC day remains open, so `COLLECTING_LIVE_DAY` is expected.
- Persisted history contains 128 daily candles and 720 four-hour slots per pair; 127 daily candles are complete. Validated/completed four-hour candles: BTC 715/714, ETH 718/717. Each active signal window contains 240 actual candles. BTC is contiguous (240/240 intervals); ETH has 240 actual candles across 241 elapsed intervals with one independently reconciled zero-trade interval and zero unverified gaps. No synthetic candles were added.
- Independent persisted-OHLCV audit found zero malformed records, duplicates, misaligned timestamps or ordering violations. Daily/four-hour aggregates reconciled on 119 comparable BTC days and 117 comparable ETH days, with zero mismatches.
- The authenticated provider probe remains `AUTHENTICATED` from `2026-12-01T13:15:37.252Z`: BTC 652/652 and ETH 140/140 full-day/partition trades, zero out-of-range trades. Next 24-hour revalidation is due around `2026-12-02T13:15:37Z`.
- KV diagnostics: `CONSISTENT_IN_MEMORY_SNAPSHOT`, history revision guard `VALIDATED`, history/account/status clocks converged at `2026-12-02T01:10:37.232Z`, no pending history windows and last error null.
- Both markets remain `NO_TRADE` / `NOT_BULLISH`. BTC spread 27.17 bps and ETH 47.39 bps pass the 50 bps ceiling, but both fail daily trend, four-hour trend, positive long-term slope and entry trigger; breakout votes are zero. AI review remains `NOT_REQUIRED` because neither market produced a qualifying deterministic candidate. No entry thresholds were relaxed.
- Paper ledger: A$100 starting capital/cash/equity, A$0 realised/unrealised P&L, A$0 fees and daily loss, zero open positions and zero closed trades. Performance remains `INSUFFICIENT_SAMPLE`; no profitability is demonstrated.
- Paper-only remains true, `liveTradingEnabled=false`, and Worker CoinSpot credentials remain Read Only. No real orders, cancellations, withdrawals or transfers were submitted; no live-trading safety flags changed.
- **Outstanding operator check:** owner-authenticated Cloudflare Access browser-session smoke test still requires an owner browser session.
