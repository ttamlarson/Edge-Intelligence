# EDGE deployment smoke checklist

## Automated CI validation
- [x] GitHub Actions `npm test` passed all 59 deterministic tests on commit `9f3729722f3583bae5a9baf5d14fff0fc044122e` (2026-11-15).
- [x] GitHub Actions `npm run check` passed JavaScript syntax checks on the same commit.
- [x] GitHub Actions `npm run build:pages` completed successfully on the same commit.
- [x] CI verified `dist/autonomous-engine.js` exists in the static build.
- [ ] Re-run CI after the PWA offline-cache and project-path fixes in this branch; do not treat earlier green CI as validation of later commits.
- [ ] Download and inspect the CI static-site artifact after it is produced.

## ASX autonomous paper desk
- [ ] Import a broker-authorised ASX daily OHLC CSV, confirm the source, explicitly attest AUD denomination and data-use rights, then verify timestamps, all four OHLC values and ticker grouping.
- [x] Automated tests reject missing/incorrect AUD confirmation, malformed quoting, adjusted-close-only files, malformed OHLC including Open, duplicate sessions, impossible ISO/Australian dates, timezone-less and unsupported timestamps, missing provenance, non-AUD, stale/future individual daily bars with fresh observation metadata, and invalid freshness-clock configuration.
- [x] Automated tests cover UTF-8 BOM headers, properly quoted fields, Australian DD/MM/YYYY parsing and ISO timestamps with explicit timezone offsets.
- [x] Automated tests cover CSV import (AUD attestation, BOM, quoting, Australian/ISO dates, duplicate rows, ambiguous semantic aliases, mixed-timezone duplicate sessions and missing Close), signal screening (breakout and 20/50-day trend gates), fee-inclusive 1% risk sizing, current net liquidation equity, position opening chronology, duplicate-symbol rejection, four-decimal price precision, marking without cash movement, latest-mark fee assumptions reused at close, component-to-total fee reconciliation, fee-aware closing, negative net proceeds, cash reconciliation, closed-trade history and re-entry after close.
- [x] Failed CSV replacement imports clear prior in-memory candidates before parsing and on read/parse failure; existing browser portfolio storage is not reset.
- [ ] Operator decision required before expecting default-cost candidates: the 2×ATR stop / 4×ATR target cannot satisfy the 2:1 net reward/risk gate after positive fees, and AUD 500 × 1% is below the minimum round-trip commission and GST.
- [ ] Complete a browser-level import/open/mark/close walkthrough with authorised market data.
- [x] Automated tests confirm there is no broker order execution path in the ASX paper engine.

## Static app and PWA
- [x] Static Pages build copies all required application assets, including `autonomous-engine.js`.
- [x] Service-worker shell now includes `autonomous-engine.js` for offline ASX paper-desk module loading.
- [x] Service-worker cache version incremented to invalidate the previous shell.
- [x] Manifest identity, start URL and scope are relative to support a project Pages path such as `/Edge-Intelligence/`.
- [ ] After the Cloudflare Pages workflow is merged and succeeds, verify https://edge-intelligence-486.pages.dev serves the site over HTTPS and applies the intended security headers.
- [ ] Complete standalone install on supported desktop/mobile browsers.
- [ ] Verify service-worker update activation and offline reload on a clean HTTPS browser profile.
- [ ] Confirm existing `edge-intelligence-v1`, `edge-forecasts-v1` and `edge-alert-rules-v1` browser storage remains unchanged after deployment.

## Integrations requiring backend account configuration
- [ ] Configure Worker bindings, Cloudflare Access, exact CORS origins and secrets.
- [ ] Call authenticated `/api/health`; treat it as configuration status, not proof that external providers work.
- [ ] Test Prediction.com with configured account entitlement, and Manifold search/pagination. Record venue, quote type, currency, jurisdiction, source timestamp and retrieval timestamp.
- [ ] Test actual RBA cash-rate and RSS parsing through the deployed Worker and compare against official sources.
- [ ] Obtain/configure ABS API key and verify a selected official dataflow and observation periods.
- [ ] Do not enable BOM records until distribution rights are confirmed.
- [ ] Keep AEC results empty until registered feed access and HTTPS ingestion are deployed and verified.
- [ ] Keep ASX market data absent until a suitable data licence is established; FEX remains non-integrated until product/API access is verified.
- [ ] Confirm user alert thresholds are isolated by authenticated user.
- [ ] Confirm no provider secret appears in static output, browser storage, logs or error responses.

## Release boundary
- This branch is research and paper simulation only. It does not connect to a broker, submit orders, or enable real-money trading.
- Cloudflare Pages publication, PR merge and production cutover remain separate actions; do not infer deployment from a successful build.


## DataCedar ASX connector smoke checks

- [ ] Confirm the Worker has the `DATACEDAR_API_KEY` secret; do not expose its value in browser code or logs.
- [ ] Call `GET /api/asx/datacedar/status` and confirm it reports the key configured without claiming data retrieval is verified.
- [ ] Fetch one ASX ticker (for example BHP), then two or three tickers; confirm returned bars are AUD, daily, raw-adjustment, timestamped and source-attributed.
- [ ] Try an unknown ticker and a ticker with no coverage; confirm EDGE reports provider errors or an empty series without sample-price substitution.
- [ ] Confirm more than three tickers, invalid dates and date windows over 366 days are rejected.
- [ ] Confirm fetching data alone does not change cash, positions, marks, closed trades or the `edge-asx-paper-v1` storage key.
- [ ] Open a candidate only by using its separate paper-trading action; confirm no broker route is called.


## CoinSpot coordinator boundary (paper-only)

- [x] The Durable Object is restricted to the internal global paper-history/ledger sync lease. It has no nonce-allocation, order-intent, order-placement, cancellation, withdrawal or transfer methods.
- [x] Scheduled and HTTP paper scans acquire and release the sync lease without requiring an `EDGE_COORDINATOR_TOKEN` secret.
- [x] The public Worker does not proxy the retired nonce-allocation or order-intent routes; those paths return HTTP 404 before the Durable Object binding is called.
- [x] Unsupported Durable Object paths fail closed: requests without the internal token receive HTTP 403; authenticated unsupported paths receive HTTP 404. Neither path mutates storage.
- [x] Regression tests cover retired-route isolation, lease exclusivity, owner-only release and expiry recovery.
- [x] Regression test recursively follows static imports, re-exports and literal dynamic imports from `index.js`, including specifiers separated by comments; unresolved computed dynamic imports fail closed. The audit includes the Durable Object export and rejects transitive imports of `coinspot-live.js` / `live-execution-guard.js` or live CoinSpot order, cancellation, withdrawal and transfer routes.
- [x] PR #195 CI regression pins the exact CoinSpot read-only API allowlist (`/status`, completed market history, balances and open market orders), excludes live-order preparation/signing modules from the production Worker import graph, and keeps the Durable Object limited to paper-sync acquire/release. Main CI run #46503844412 passed 519/519 tests; this is test-only and does not require a Worker redeployment.
- [ ] After each Worker deployment, verify a scheduled scan completes both paper-sync acquire and release, then confirm the persisted history/ledger snapshots reconcile.
- [ ] Complete the production browser-session Cloudflare Access smoke test for the operator-only MTF routes. Signed-JWT authentication is covered by integration tests, but this browser-session check remains separate.
- Live CoinSpot execution is not implemented and is outside this paper-trading workflow. Do not add trading credentials, order, cancellation, withdrawal or transfer calls, or change live-trading safety flags.

## Automated ASX paper autopilot (feature branch)

- [ ] Confirm data-use rights and that the DataCedar plan covers the chosen ASX symbols.
- [ ] Configure `ASX_AUTOPILOT_ENABLED=true`, `ASX_AUTOPILOT_SYMBOLS` (1–3 tickers), `DATACEDAR_API_KEY` as a Worker secret, and the existing `EDGE_KV` binding.
- [ ] Call authenticated `GET /api/asx/autopilot`; confirm configuration is reported separately from verified retrieval.
- [ ] Call authenticated `POST /api/asx/autopilot/scan`; verify actual DataCedar source, AUD denomination, daily timeframe, timestamps and returned symbol coverage.
- [ ] Confirm repeated cron invocations within six hours are throttled and do not reprocess a daily candle.
- [ ] Confirm open paper positions are marked only from newer daily bars and same-candle stop/target hits resolve stop-first.
- [ ] Confirm the automated KV ledger is separate from the device-local `edge-asx-paper-v1` account and that both remain paper-only.
- [ ] Confirm default fees/risk gates are not bypassed when candidates are rejected; no forced entries or real-money order routes exist.
- [ ] Verify Worker scheduled logs and the deployed UI only after approved merge/deployment.

- [ ] Simulate a DataCedar timeout, 401 or 429; confirm `DATA_PROVIDER_ERROR`, bounded error text and incremented failure count are persisted without advancing the successful scan cursor.

- [ ] During ASX trading hours, confirm the current Sydney-date daily bar is excluded until 17:00 Sydney time (including daylight-saving changes); verify the scanner uses only the latest completed bar.


## ASX research validation (paper only)

- Import an authorised AUD daily OHLC dataset with at least 150 completed bars for a ticker; verify the source label and date range shown in the walk-forward report.
- Run chronological walk-forward validation. Confirm each fold reports prior-history and test windows, next-session-open entry timestamps, modeled costs, stop-first exits, a buy-and-hold reference and a separate reset virtual account.
- Confirm datasets shorter than the minimum history, unordered timestamps, invalid OHLC and non-AUD assumptions are rejected.
- Confirm fewer than 30 pooled out-of-sample trades is labelled insufficient and never presented as evidence of profitability.
- For automated AI review, verify strict structured output, SHA-256 bar fingerprint, model/review ID, subjective confidence and separate uncalibrated win-probability fields.
- Close an AI-reviewed position through the automated daily-bar stop/target path and confirm the review metadata survives in trade history. Confirm manual closes are excluded from AI calibration diagnostics.
- Confirm the AI calibration report uses the latest chronological holdout, reports Brier/reliability diagnostics, and remains explicitly uncalibrated / not model-trained.
- Confirm all paper controls remain authoritative: 1% risk budget, AUD 200 position cap, AUD 100 cash reserve, fees and no live order route.
- Confirm each new AI review records the DataCedar source URL, retrieval time, exchange, AUD currency, daily timeframe, raw adjustment mode, historical-data classification, symbol set and per-symbol provider row count.
- Change one provider metadata field or one reviewed OHLC bar and verify the SHA-256 evidence fingerprint changes; confirm the full digest is embedded in and revalidated against the review ID before paper opening.
- Confirm the requested model alias and provider-returned model ID are stored separately, with provider response ID, review-policy version, request-start time and completion time.
- Delay the AI response in a test and verify the paper position opening timestamp is at or after review completion, never the request start.
- Return empty/boilerplate thesis or counter-thesis, invalid source URL, stale retrieval timestamp, missing symbol coverage or insufficient provider row count; confirm the AI reviewer fails closed and does not consume the completed-bar cursor for retryable provider failures.
- Seed trades with the same model but different review-policy versions; confirm calibration keeps separate chronological cohorts and does not pool the metrics. Legacy reviews remain grouped as unversioned.


## EDGE MTF Donchian breakout candidate

- [ ] Verify the multi-timeframe engine rejects incomplete, invalid and unverified-gap daily/four-hour OHLCV series; it may accept one exactly reconciled zero-trade gap without persisting a synthetic candle.
- [ ] Confirm daily EMA100, four-hour EMA50/EMA200 and positive EMA200 slope use only completed candles.
- [ ] Confirm Donchian 20/55/100 highs exclude the signal candle and at least two breakout votes are required.
- [ ] Confirm spread above 50 bps, insufficient volume and out-of-range ATR/price all produce NO_TRADE.
- [ ] Verify sizing respects 0.5% risk and 25% allocation ceilings after fees and venue minimums.
- [ ] Confirm stop/trailing/time exits use conservative stop-first and gap handling in the eventual backtester.
- [ ] Confirm the module never submits orders and liveTradingEnabled remains false.
- [ ] Do not promote to paper execution until verified CoinSpot AUD daily/four-hour data, venue costs, next-quote fills, chronological out-of-sample tests and forward paper evidence are available.


## CoinSpot-native MTF strategy integration

- [ ] Verify Read Only API key can access `/orders/market/completed` for BTC/AUD and ETH/AUD.
- [ ] Verify HMAC signature and nonce ordering on repeated historical requests.
- [ ] Inject one malformed JSON response into both the authenticated Read Only history adapter and public latest-quote GET: each must retry once, the authenticated retry must use a fresh increasing nonce, and repeated malformed responses must fail closed without advancing the history cursor or paper ledger.
- [ ] Confirm authentication/permission failures, unexpected redirects, oversized responses and valid-but-malformed quote schemas are not retried into acceptance.
- [ ] Verify historical fetch splits saturated windows and never saves truncated results.
- [ ] Confirm candles are derived only from actual CoinSpot AUD completed orders; missing 4h/daily intervals are never persisted as synthetic candles. Older unverified gaps may be excluded by using a newer contiguous tail; the active signal window may contain at most one daily-count-reconciled zero-trade interval, which remains absent from stored OHLCV.
- [ ] Confirm at least 110 completed daily candles and 210 actual completed four-hour candles are available; the active 240-bar signal window permits at most one exactly reconciled zero-trade interval and no unverified gaps. EMA time-adjusts that interval using the prior close for indicator arithmetic only; no synthetic candle is stored. Verify exact gap timestamps and counts remain visible in diagnostics.
- [ ] Confirm strategy status is authenticated, rate-limited, and never places an exchange order.
- [ ] Confirm scheduled backfill advances up to four historical UTC dates per CoinSpot MTF slot (:05 through :55 UTC in five-minute increments); :00 remains reserved for other scheduled workloads, and history is preserved on errors.
- [ ] Confirm the configured top-of-hour slot emits `COINSPOT_MTF_SCAN_RESERVED` with canonical `scheduledFor` and reason `UTC_MINUTE_ZERO_RESERVED_FOR_OTHER_SCHEDULED_ENGINES`, while other scheduled workloads still run.
- [ ] Confirm successful `COINSPOT_MTF_SCAN` events include separate canonical UTC `scheduledFor` (Cloudflare cron cursor) and `scannedAt` timestamps; failed scans appear as structured `COINSPOT_MTF_SCAN_ERROR` events with bounded diagnostics, paper-only markers and no credentials; overlapping lease skips remain `COINSPOT_MTF_SCAN_SKIPPED`.


## CoinSpot MTF paper runtime remediation

- [x] Branch CI passed the read-only allowlist, retry, timeout, fee/slippage sizing, daily-loss and global-lease regression tests on commit `8e3b144c` (2026-11-27 10:18 UTC).
- [x] Regression test covers the 20-minute global Durable Object lease, exclusivity beyond 15 minutes, expiry recovery and owner-only release of a successor lease.
- [ ] After Worker deployment, call authenticated `GET /api/crypto/coinspot/readonly/status`; it must report `AUTHENTICATED` and `READ_ONLY` without exposing key material.
- [ ] Call authenticated `POST /api/crypto/coinspot/strategy/sync` or verify a scheduled MTF scan in one of the eleven five-minute slots; confirm the response reports raw buy/sell counts and accepted BTC/AUD or ETH/AUD trades.
- [ ] Confirm a transient transport failure retries once with a higher nonce and records `COINSPOT_TIMEOUT` or `COINSPOT_NETWORK_ERROR` rather than silently advancing the history cursor.
- [ ] Confirm each persisted candle is derived from validated CoinSpot BTC/AUD or ETH/AUD completed orders, with no fabricated missing buckets.
- [ ] Confirm the paper ledger remains AUD 100, live trading disabled, no more than one open position, 0.5% round-trip-cost-aware risk, 25% allocation and AUD 3 daily-loss cap including unrealized losses.
- [ ] Strip both cost/risk model-version markers from a versioned open position and closed trade while retaining reference-price/risk evidence; validation must fail closed. Confirm genuinely legacy records without versioned evidence remain readable.
- [ ] Confirm current quotes are still fetched during history warm-up so existing positions remain marked and stop-managed, and new positions immediately reflect bid-side fees/slippage in equity and daily loss.
- [ ] Do not treat a market as entry-ready until at least 110 completed daily and 210 completed four-hour candles are fresh, contiguous and validated; continue forward paper validation. Live trading remains disabled and is outside this paper workflow.
- [ ] Verify the paper-entry boundary requires complete signal-window gap metadata: missing intervals equal confirmed zero-trade plus unverified counts, unverified gaps are zero, and elapsed intervals equal actual candles plus missing intervals. Accept only zero gaps or exactly one reconciled zero-trade interval; reject missing, mismatched or multiple-gap evidence. Invalid history must not tighten an open position's trailing stop, but a fresh executable bid must still trigger its protective exit.


### CoinSpot runtime subrequest and history-integrity checks

- [ ] Verify the scheduled runner processes up to four historical UTC dates per five-minute MTF slot and stays below Cloudflare's per-invocation subrequest limit; :00 must not start an MTF scan.
- [ ] Verify provider diagnostics are sampled no more than once per 24 hours.
- [ ] Verify recursive completed-order history requests stop at 18 per market/date sync chunk and the normal scan stays within 36 total history-backfill requests per scan. A provider-probe scan must preserve its separate bounded probe allowance and limit follow-on backfill to two requests. Incomplete dates must not advance the cursor.
- [ ] Inject non-empty but malformed CoinSpot completed-order rows; verify `COINSPOT_HISTORY_SCHEMA_MISMATCH`, persisted cursor remains unchanged, and no candle is written.
- [ ] Confirm dense-day history partitions return accepted normalized trades before a date is marked complete; never accept a capped partial daily response.

- [ ] Verify each half-day epoch probe returns only trades inside its requested UTC interval; check `outOfRangeTrades` remains zero.
- [ ] Verify each partition's top-level probe summary mirrors the `epoch-ms` variant; a legacy seconds-based summary must trigger a one-time provider re-probe before the probe is considered current.
- [ ] Confirm a saturated full-day response with empty child partitions fails as `COINSPOT_HISTORY_PARTITION_EMPTY` and preserves the date cursor.
- [ ] When full-day date and seconds-epoch queries return empty, verify the day is split into two epoch-ms 12-hour partitions and the provider probe has reconciled that partition format against a non-empty full-day response; an all-empty or mismatched probe must preserve the pending date cursor and create no candle or signal.
- [ ] Resume pending epoch-ms half-day windows across scan boundaries; verify both partitions complete before the UTC date advances and the format survives KV validation only while the provider probe remains fresh and validated.

- [ ] Verify full-day and 12-hour probes count only trades within their requested UTC range; any out-of-range record must be diagnosed and rejected by the backfill.

- [ ] Seed legacy state with a non-empty raw batch and zero accepted trades; verify the cursor rewinds exactly one prior UTC day once, persists the marker, and does not rewind repeatedly after a failed request.


### CoinSpot isolated cron schedule

- [ ] Verify :00 runs other research providers without CoinSpot MTF.
- [ ] Verify all eleven CoinSpot MTF slots (:05, :10, :15, :20, :25, :30, :35, :40, :45, :50 and :55) run the MTF engine alone; non-five-minute invocations and :00 must not start it.
- [x] Regression coverage verifies missing, non-numeric, unsafe-integer and malformed `ScheduledEvent.scheduledTime` values fail closed without a wall-clock fallback, while timestamps with seconds inside an eligible five-minute UTC slot remain valid; PR #186 CI passed 513/513 tests.
- [ ] Seed a recent provider-probe cache with unauthenticated status, a `checkedAt`/cursor mismatch, wrong BTC/AUD or ETH/AUD pair, non-zero out-of-range trades, missing timestamp formats, mismatched raw epoch-ms counts or a stale epoch-ms summary; verify the next sync refreshes the read-only probe. If only the derived `partitionValidation` record is missing or stale while raw evidence still reconciles, verify sync repairs that summary without repeating provider requests. A valid authenticated probe remains fresh only until the 24-hour boundary.
- [ ] Verify each CoinSpot slot processes no more than four historical UTC dates (up to 44 dates/hour); a 120-day warm-up is approximately 2 hours 45 minutes at the full allowance, with retries extending the estimate.

- [ ] Compare numeric seconds, string seconds and millisecond timestamps for each 12-hour history window; adopt only a representation with validated in-range BTC/AUD or ETH/AUD trades.

- [ ] Confirm sub-day millisecond epoch queries return valid in-range trades before any seconds-based fallback is attempted.

- [ ] Verify the one-time full-history migration resets only derived BTC/ETH candle caches and trade counters, preserves the paper ledger, and begins at `today - 120` exactly once.


## CoinSpot MTF ledger paper-only marker
- [ ] Confirm persisted MTF account reports `paperOnly: true` and `liveTradingEnabled: false`.
- [ ] Confirm a legacy account with no `paperOnly` marker is upgraded on its next scan.
- [ ] Confirm an explicit `paperOnly: false` ledger is rejected without resetting cash, positions or trade history.
- [ ] Verify the paper GET reports `CONSISTENT_PERSISTED_SNAPSHOT` when account and status keys match; report a missing status snapshot separately without resetting the account.
- [ ] In an isolated fixture, remove the account key while retaining the status snapshot; verify GET and scheduled scans fail closed and never create a fresh AUD 100 account.
- [ ] In an isolated fixture, make the status snapshot newer than the account; verify the scheduled scan fails closed and preserves both KV values.
- [ ] In isolated fixtures, replace the authoritative account `updatedAt` with a parseable but non-canonical timestamp; verify GET and scheduled scans report the explicit ledger-clock error and preserve account, status and history KV bytes.
- [ ] In isolated fixtures, replace status `updatedAt` or `lastScanAt` with parseable but non-canonical timestamps; verify GET reports `UNVERIFIABLE` and scheduled scans fail closed without changing history or ledger bytes.
- [ ] In isolated fixtures, remove, corrupt, or replace status `updatedAt`/`lastScanAt` with parseable but non-canonical date strings; verify GET reports `UNVERIFIABLE`, scheduled scans fail closed, and both KV values remain unchanged.


## CoinSpot MTF AUD pair guard
- [ ] Confirm only exact BTC/AUD and ETH/AUD market + quote pairs are accepted for paper entries and position marks.
- [ ] Confirm BTC/USDT and ETH/USDT mismatches are rejected without changing the paper ledger.
- [ ] Confirm persisted positions and closed trades with non-AUD pair labels fail validation.

## 2026-11-26 — Research and paper-ledger hardening

- [ ] Confirm existing ASX and automated crypto ledgers with no paper-only marker are upgraded additively and retain cash, positions, closed trades and scan cursors.
- [ ] Seed an explicit `paperOnly: false` ASX or crypto ledger; verify the scan/API fails closed and stored bytes remain unchanged.
- [ ] Confirm new ASX and crypto ledgers persist `paperOnly: true` and `liveTradingEnabled: false`.
- [ ] Verify ASX review fingerprints change when candidate metrics or reviewed daily bars change, and review IDs differ by model version for the same evidence.
- [ ] Verify ASX probability reliability bins include Wilson 95% intervals and subjective confidence bands are labeled descriptive, not calibrated probabilities.
- [ ] Import a multi-year hourly crypto dataset and verify the comparison table includes each available 1h/4h strategy variant, each OOS window and the common research screen; insufficient-history variants must remain absent rather than receive fabricated metrics.
- [ ] Verify crypto candidate ranking uses net stop/target outcomes after fees, spread and slippage, and the chosen quantity does not exceed modeled remaining per-trade or daily-loss risk.
- [ ] Remove a candidate quote while retaining its valid signal; verify its timestamp is not consumed and the same signal can be retried when a valid quote arrives.
- [ ] Verify a valid priced candidate blocked by an open position or daily-loss pause is consumed and cannot become a stale later entry.
- [ ] Confirm crypto paper feedback uses closed trades only, includes simulated fees and realized drawdown, and remains marked NOT PROVEN at every sample size.
- [ ] Confirm no new broker credentials, wallet, deposit, withdrawal, live order or real-money execution path exists.


## CoinSpot MTF zero-trade gap diagnostics
- [ ] Confirm a missing four-hour bucket is classified `CONFIRMED_NO_TRADES` only when the UTC daily trade count exactly equals the sum of validated stored four-hour trade counts for that date.
- [ ] Confirm missing or mismatched trade-count metadata remains `UNVERIFIED_GAP`.
- [ ] Confirm both confirmed-zero-trade and unverified gaps remain unfilled, and the 210-contiguous-four-hour-candle readiness gate still blocks entries.
- [ ] Corrupt a persisted daily/four-hour candle with boolean, array or numeric-string OHLCV values, or an impossible high/low range while leaving trade counts unchanged; verify the affected UTC date becomes unverified and is withheld from strategy inputs.
- [ ] Keep daily/four-hour trade counts equal but corrupt daily open/high/low/close, base volume or AUD quote volume; verify both timeframe records for that UTC date are withheld.
- [ ] Verify status and scheduled paper diagnostics report `DAILY_FOUR_HOUR_AGGREGATE_MISMATCH` and the exact affected UTC dates.
- [ ] Remove a four-hour candle only when the daily trade count and aggregate OHLCV still reconcile; verify the interval remains a confirmed zero-trade gap without creating a synthetic candle.
- [ ] Confirm the deterministic breakout and shadow strategy validators reject coercible non-number OHLCV values rather than converting them to prices.
- [ ] Confirm the paper ledger, fee/slippage model, position sizing, stops, daily-loss limit, `paperOnly: true` and `liveTradingEnabled: false` remain unchanged.


## CoinSpot MTF pullback entry and stop timing
- [ ] Confirm a paper entry is accepted only for a 2-of-3 Donchian breakout or a bullish completed four-hour EMA20 reclaim after the previous completed four-hour close was at/below its EMA20.
- [ ] Confirm daily EMA100 regime, four-hour EMA50/EMA200 trend, positive long-term slope, positive volume, spread, volatility, freshness, AUD-pair and all risk gates remain mandatory for either entry model.
- [ ] Confirm the ledger records `DONCHIAN_BREAKOUT` or `PULLBACK_RECLAIM` and rejects `entryTrigger: true` if neither underlying trigger is true.
- [ ] Confirm an intrabar quote cannot advance the trailing-stop high-water mark; only a completed four-hour candle after the position opened can do so.
- [ ] Confirm fees, slippage, 25% allocation cap, 0.5% risk budget, A$3 daily-loss circuit, ATR stops, paper-only marker and disabled live-trading flag remain unchanged.


## CoinSpot MTF quote and ledger integrity
- [ ] Confirm the paper execution layer recomputes midpoint spread from bid/ask and rejects a quote whose reported spread is missing, inconsistent or understated.
- [ ] Confirm the shared CoinSpot public quote parser accepts finite JSON numbers and plain positive decimal strings, but rejects booleans, arrays, hexadecimal strings, non-positive values and crossed books.
- [ ] Confirm manual per-user paper account marking, entry and exit routes reject malformed public quotes without saving or changing the paper ledger.
- [ ] Confirm persisted open-position entry cost equals notional plus entry fee within rounding tolerance, and stop/ATR/timestamps are valid before a position is managed.
- [ ] Confirm closed trades require finite net P&L, entry/exit fees, prices, quantity and chronological timestamps before daily-loss calculations.
- [ ] Confirm invalid KV ledger data is rejected without resetting or overwriting the existing record; paper-only and live-trading safety flags remain unchanged.

- [ ] Confirm closed-trade P&L reconciles to quantity, entry/exit prices and recorded fees within rounding tolerance, and current-day realized losses cannot be understated in the daily-loss field.

- [ ] Confirm the ledger UTC day matches the persisted update timestamp so a malformed future/stale day cannot reset the current-day loss calculation.


## CoinSpot MTF open-position mark freshness
- [ ] Confirm each new paper position records the timestamp of its last valid executable bid/ask mark and reports `CURRENT`.
- [ ] Confirm a missing or crossed exit quote reports `UNAVAILABLE`, then `STALE` after 20 minutes, without inventing a price, changing the last mark timestamp, or overwriting stored equity/P&L.
- [ ] Confirm the next valid quote restores `CURRENT` and refreshes the mark timestamp; protective stops and all existing fee, slippage, sizing and loss controls remain unchanged.
- [ ] Confirm legacy open positions without mark metadata are conservatively marked stale when their original opening timestamp exceeds the freshness window.


## CoinSpot MTF daily-loss rollover and scan ordering

- [ ] Open a simulated position, roll the UTC day while the quote is unavailable, and confirm the last validated unrealized loss remains included in `dailyLossAud` until a fresh quote recalculates it.
- [ ] Confirm persisted-ledger validation rejects a daily-loss value that understates current-day realized losses plus the retained open-position loss.
- [ ] Invoke the paper runner with a scan timestamp older than the persisted ledger; confirm it rejects before CoinSpot history requests and leaves history, ledger and status KV values unchanged.
- [ ] Confirm a same-time or newer scan remains processable and that all entries/exits remain simulated with `paperOnly: true` and `liveTradingEnabled: false`.


- [ ] Confirm a legacy open-position ledger with no `riskAccountingVersion` is accepted for one-time migration, its retained unrealized loss is restored to `dailyLossAud`, and version 2 is persisted without resetting cash, position or trade history.


## Crypto AI review and strategy-comparison audit
- [ ] Confirm crypto AI reviews store the full validated-dataset SHA-256, source label, explicit unverified-source status, review-policy version, requested model alias, provider-returned model ID and provider response ID.
- [ ] Confirm request-start and completion timestamps are distinct, chronological and recorded in both the review and its provenance packet; a completion clock earlier than request start must fail closed.
- [ ] Return blank/boilerplate thesis or counter-thesis text and verify strict structured-output validation rejects it.
- [ ] Keep the requested model alias constant while returning two different provider model IDs; confirm the review IDs differ and the actual model IDs are displayed separately.
- [ ] Confirm strategy comparison reports quote-currency netPnlQuote and percentage returnPct independently; missing percentage metrics remain null and are never copied from currency P&L.
- [ ] Run the crypto walk-forward with two starting-capital values; confirm the 50% buy-and-hold allocation scales proportionally and benchmark returnPct equals net quote P&L divided by starting account capital, not the raw P&L amount.
- [ ] Confirm the crypto AI review remains advisory only, no model confidence is presented as calibrated probability, and all paper/live safety controls remain unchanged.


## CoinSpot MTF KV consistency and sync-failure handling

- [ ] Confirm the scheduled paper runner reads the history KV value once for sync, then evaluates the exact in-memory snapshot returned by that sync rather than performing a second potentially stale KV read.
- [ ] Confirm historySyncConsistency reports CONSISTENT_IN_MEMORY_SNAPSHOT when sync and strategy revisions match, and never includes the internal history arrays in the public status payload.
- [ ] Simulate an invalid/failed history sync and verify new entries and AI review are blocked for that scan while fresh public BTC/AUD and ETH/AUD quotes remain available for existing-position stop and loss management.
- [ ] Confirm the paper ledger remains paperOnly: true and liveTradingEnabled: false; fees, slippage, position sizing, stops and loss limits remain unchanged.


## CoinSpot MTF KV write-throttle regression
- [ ] Simulate two consecutive transient 429 responses on the history KV key; confirm bounded exponential backoff with jitter recovers and the history cursor advances only after the validated checkpoint is persisted.
- [ ] Simulate persistent 429 responses beyond the retry budget; confirm the scan fails closed, new entries and AI review are blocked, and existing history, paper ledger and risk settings are not reset.


## CoinSpot MTF stale-cache and backfill-budget regression

- [ ] Confirm a normal paper scan reports a 36-request history-backfill budget, with no more than 18 requests per market/date sync chunk.
- [ ] Confirm a provider-probe scan applies its reduced history budget and preserves quote/position-management headroom.
- [ ] Confirm unverified cached daily/four-hour candles remain excluded from signal calculations and remain visible in diagnostics.
- [ ] Confirm 110 validated daily candles and 210 validated four-hour candles can pass warm-up despite stale unverified cache tails.
- [ ] Confirm 109 daily candles, fewer than 210 four-hour candles, invalid ledgers, unverified signal-window gaps, and excessive confirmed zero-trade gaps remain blocked.
- [ ] Confirm the paper ledger remains simulated and `liveTradingEnabled` remains `false`.


## CoinSpot MTF canonical ledger identity
- [x] Confirm persisted open-position and closed-trade IDs equal the canonical market plus four-hour signal timestamp (`<coin>-<signalAt>`).
- [x] Confirm a stored closed-trade strategy identity, when present, must equal `EDGE_MTF_DONCHIAN_ENSEMBLE_V1`; malformed IDs and unrelated strategy provenance fail closed without modifying the ledger.


## CoinSpot MTF ledger tenancy boundary
- [x] Confirm the automated MTF paper account uses deployment-wide global KV keys; do not describe it as per-Access-user isolated.
- [ ] Before admitting multiple unrelated Access users, implement subject-scoped ledgers and concurrency locks or explicitly restrict Access to the single intended operator.


## CoinSpot MTF global-ledger operator isolation
- [x] Confirm the scheduled MTF account is one deployment-wide ledger.
- [x] Confirm Worker routes serving that ledger, shared MTF history/strategy and private CoinSpot read-only account data require a verified Access email matching `COINSPOT_MTF_OPERATOR_EMAIL`.
- [x] CI exercises the real RS256 Access-JWT verification path on the global MTF ledger GET: owner-email JWT succeeds; valid non-owner and missing-email JWTs receive HTTP 403; wrong-audience and invalid-signature JWTs receive HTTP 401; denied requests do not write KV.
- [x] Cloudflare API policy inspection (2026-11-29) confirms Worker and Pages Access applications allow only the configured owner email; no broad account-member policy is present. The Worker application currently has two equivalent owner-only allow policies.
- [ ] Verify production browser Access login and authenticated `GET /api/crypto/coinspot/mtf-paper`; the automation run has no owner Access session token and must not create or retain one.
- [x] Keep the Worker Access application policy limited to the same operator; do not use broad account-member access for the global ledger. Verified 2026-11-28: the broad Cloudflare account-member allow policy was replaced with an owner-email-only policy; the Pages Access application is also owner-email-only. Worker-level email comparison remains separately enforced.


## CoinSpot MTF mixed malformed history rows
- [x] Return one valid and one malformed BTC/AUD or ETH/AUD completed-order row in the same provider response; confirm `COINSPOT_HISTORY_SCHEMA_MISMATCH`, the target UTC date remains pending, and no daily/four-hour candles or trade counts are committed.
- [x] Confirm the paper runner reports `DATA_OR_SYNC_WARNING`, blocks new entries and AI review for that scan, and preserves the A$100 paper ledger and all paper-only/live-disabled flags.
- [x] Confirm fresh quotes remain available for protective management of an already-open paper position while malformed history blocks entries; an existing stop executes and persists, while new entries and AI review remain blocked.


## CoinSpot MTF trailing-stop candle boundary
- [x] Open a paper position after a four-hour candle has started; when that candle later closes, confirm its close does not advance `highestPrice` or `trailingStop` because the candle spans entry.
- [x] Confirm the next completed four-hour candle whose start is at or after `openedAt` may advance the high-water mark and trailing stop.
- [x] Confirm a fresh executable bid can still trigger the existing protective stop independently of trailing-stop high-water updates, including when the spread is wider than the entry ceiling.
- [x] Confirm the ledger remains AUD paper-only, live trading disabled, and risk/fee/slippage controls unchanged.


- [x] Verify the CoinSpot MTF history panel and initial paper-panel status copy describe the deployed five-minute UTC slots (:05 through :55) and reserve :00; a static UI regression rejects stale 15-minute MTF cadence text.



## CoinSpot MTF completed four-hour candle cutoff
- [x] At 07:59:59.999 UTC, a stored 04:00 candle is excluded because its four-hour interval has not ended; validated storage counts remain distinct from completed-candle counts, and indicators, signal windows and `signalAt` use only the last fully closed candle.
- [x] At exactly 08:00 UTC, the same 04:00 candle becomes eligible and completed-candle, indicator and signal timestamps advance together.
- [x] No synthetic OHLCV is introduced; history integrity, AUD-pair checks, fees/slippage, sizing, stops, daily-loss limits, `paperOnly: true` and `liveTradingEnabled: false` remain unchanged.


## CoinSpot MTF performance fee-evidence regression

- [x] Confirm the derived performance calculator accepts only finite, non-negative numeric entry and exit fees for retained closed-trade records.
- [x] Confirm malformed string/array fee values are excluded from trade statistics, fee totals and rolling P&L rather than coerced to zero.
- [x] Confirm the performance response exposes invalid/future close counts and marks incomplete samples; the dashboard explains excluded records.
- [x] Confirm rolling 24-hour/7-day/30-day P&L is unavailable when the retained 200-close limit, malformed closes or future-dated closes make the as-of window incomplete; no partial sum is displayed as zero.
- [x] Confirm dashboard headline equity, cash, realized P&L and daily loss are withheld when retained close evidence makes the account snapshot incomplete.
- [x] Confirm future-dated closes are excluded from an as-of calculation without being misclassified as malformed fee evidence.
- [ ] Production browser-session smoke test remains separate; do not corrupt or mutate the production ledger to exercise malformed-record handling.

## CoinSpot MTF provider-probe freshness and coverage
- [x] A canonical, non-future `lastProviderProbeAt` with exactly one BTC and one ETH probe and two 12-hour partitions per market is reused until the 24-hour refresh boundary; the exact boundary forces revalidation.
- [x] Future-dated or non-canonical probe clocks, unauthenticated status, missing/duplicate BTC or ETH coverage, mismatched AUD pair identity, incomplete partitions/formats and duplicate format evidence force an early read-only refresh; stale derived summaries are recomputed from validated raw partition rows and repaired without repeating the provider probe.
- [x] The existing five-minute runtime test confirms a valid recent probe is reused without repeating the provider health/status probe; ordinary history requests and quote/position management continue within the bounded request budget.
- [x] The new direct regression test verifies invalid probe evidence forces revalidation without mutating the paper ledger, strategy thresholds, fee/slippage assumptions, sizing, stops, loss limits, `paperOnly: true` or `liveTradingEnabled: false`.


## 2026-11-30 ASX provenance hardening

- [ ] Verify imported and walk-forward ASX daily bars carry explicit ISO-8601 timezone offsets; date-only, timezone-naive, invalid calendar dates, unknown offsets (-00:00) and offsets beyond ±14:00 are rejected.
- [ ] Confirm accepted offset-aware timestamps are normalized to canonical UTC before Sydney-session duplicate detection and chronological folds.
- [ ] Confirm current/versioned ASX AI reviews require DataCedar HTTPS source metadata, raw daily ASX/AUD provenance, provider row counts, SHA-256 scope, and retrieval → request → review chronology before entering calibration diagnostics.
- [ ] Confirm legacy unversioned calibration rows remain explicitly separated as legacy compatibility and are not accepted as current-policy evidence.

## 2026-11-30 MTF trigger-evidence regression checks

- [x] Paper-entry validation recomputes the EMA200 slope from current/prior EMA200 values and rejects a contradictory or missing prior value.
- [x] Donchian votes are reconstructed from exactly the 20/55/100 prior-high levels; missing, reordered, coercible or inconsistent levels fail closed.
- [x] Pullback reclaim is reconstructed from the adjacent prior candle timestamp, prior close/EMA20, and current open/close; non-adjacent or contradictory evidence fails closed.
- [x] Valid Donchian and pullback candidates remain covered by deterministic paper-only fixtures; no live execution path or risk setting is changed.

## 2026-11-30 confirmed-gap trigger isolation

- [x] A non-adjacent prior candle forces pullback-reclaim false and blocks a pullback-only candidate.
- [x] The same confirmed zero-trade gap does not block a Donchian candidate when all three prior-high levels, vote count, market gates, history and quote evidence independently validate.
- [x] Existing daily/four-hour trend, positive EMA200 slope, spread, liquidity, volatility, sizing, fees, slippage, stops and daily loss gates remain mandatory.

## 2026-11-30 production verification — Worker v226

- [x] Main CI run #46353048516 passed 501/501 deterministic tests; syntax, ASX research and static Pages build checks passed.
- [x] Worker v226 deployed at 100% (version `359413a4-06ec-4f79-b089-69e2d85e3d35`, deployment `3beeb8a8-ec23-42ce-9d5f-90cf47009ed9`).
- [x] Production Pages deployment `cd0c2d1b-3a33-464e-970f-4c89a0485db7` reached success on main.
- [x] Actual scheduled Worker v226 scan completed at 04:25:37.234 UTC with no error and 2/36 history requests; telemetry confirms the deployed version, `ok` outcome, 2,870 ms wall time and 58 ms CPU time.
- [x] Status and history KV timestamps converged at 04:25:37.234 UTC; the paper-account record remained at its prior timestamp because no ledger mutation occurred.
- [x] BTC/AUD and ETH/AUD current-day retrieval batches completed with zero partial records and zero pending windows; authenticated historical reconciliation remains matched.
- [x] Paper ledger remains A$100 with zero positions/trades, fees and P&L; paper-only true and live trading disabled.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test still requires an owner browser session.


## 2026-11-30 MTF validated-history entry anchors

- [x] Daily close must match the latest validated completed daily candle, and that daily candle must have closed by the four-hour signal candle close and remain within the existing 48-hour freshness limit.
- [x] Current four-hour open/close and preceding actual candle timestamp/close must match validated history.
- [x] The signal's 20/55/100 Donchian prior highs must match values reconstructed from validated indicator candles.
- [x] Mismatched, missing, stale or future daily/4-hour anchors fail closed before ranking, sizing or paper entry.
- [x] Confirmed zero-trade gaps remain supported for Donchian breakouts; pullback reclaim still requires an adjacent prior candle.


## 2026-11-30 CoinSpot strict timestamp and candle storage checks

- [x] Known timezone offsets through exactly +14:00/-14:00 normalize to the same UTC instant.
- [x] Offsets beyond ±14:00, offsets beyond 14:00 with non-zero minutes, and unknown `-00:00` timestamps are rejected.
- [x] Candle merge rejects offset-form timestamps and non-canonical UTC spellings before cache persistence.
- [x] Regression tests cover the accepted maximum offset and malformed offset/candle cases.
- [x] Post-merge production verification completed: Worker v228 (`f64a36bf-9de6-4897-b20d-4ae666c624b9`) ran the scheduled MTF scan at `2026-11-30T06:10:37.307Z` with outcome `ok`, 4,177 ms wall time, 59 ms CPU and two read-only history requests.
- [x] BTC/AUD and ETH/AUD history batches completed with zero partial records and zero pending windows; signal windows contain 240 actual validated four-hour candles (BTC contiguous; ETH one independently reconciled zero-trade interval).
- [x] Paper account/status/history KV clocks converged on the same scan timestamp; ledger remains A$100 cash/equity, A$0 P&L, zero positions/trades, paper-only true and live trading false.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test remains pending an authenticated owner browser session.


## 2026-11-30 MTF signal/quote spread consistency

- [x] A candidate whose signal spread is lower than the validated executable bid/ask spread is rejected before ranking or paper entry.
- [x] A candidate whose signal spread is higher than the validated executable bid/ask spread is rejected before ranking or paper entry, even when both values are below 50 bps.
- [x] A candidate whose signal spread matches the validated bid/ask quote remains eligible when all existing gates pass.
- [x] Existing spread ceiling, fee/slippage, sizing, stop, daily-loss and paper-only controls remain unchanged.


## 2026-11-30 production verification — Worker v229

- [x] PR #174 merged as `d92b9db750f69912a29f24ff2fa01eec13978a31`; PR and main CI each passed 502/502 tests with zero failures; JavaScript syntax, ASX research and Pages build checks passed.
- [x] Worker v229 `894241d5-0066-4470-9b79-c8394bd833a6` deployed at 100% (deployment `a5eec280-3ec2-46f2-b80b-8867ea83c63d`); five-minute cron retained.
- [x] Pages production deployment `0d26f4c4-d4a8-4c96-a1dc-ee2872f2f028` succeeded for the same main commit.
- [x] Actual scheduled v229 scan at `2026-11-30T07:10:37.230Z` completed with outcome `ok`, 2,108 ms wall time, 75 ms CPU, 2/36 history requests, and paper-sync acquire/release HTTP 200.
- [x] BTC/AUD and ETH/AUD batches completed with 364 and 68 accepted trades, zero partial records and zero pending windows. Signal windows contain 240 validated actual four-hour candles each; BTC contiguous, ETH one independently confirmed zero-trade interval.
- [x] Signal spread equals validated executable quote spread for both markets; mismatched candidate metadata is rejected by the deployed paper-entry guard.
- [x] Account/status/history KV clocks converged at `2026-11-30T07:10:37.230Z` with `CONSISTENT_IN_MEMORY_SNAPSHOT`; ledger remains A$100 cash/equity and zero positions/trades/P&L/fees.
- [x] Paper-only true, live trading false, read-only CoinSpot credential bindings only; deployed bundle has no live execution module or withdrawal path.
- [ ] Next authenticated provider reconciliation due around `2026-11-30T13:15:37Z`; owner-authenticated Cloudflare Access browser-session smoke test still requires an owner browser session.


## CoinSpot MTF persisted-history revision guard — 30 November 2026

- [x] Compare persisted history last-sync timestamp and next-date cursor with the last confirmed paper-status revision before advancing history.
- [x] Missing, malformed, future-dated, conflicting or unsupported status metadata fails closed.
- [x] Carry forward only a trusted prior revision; preserve it across repeated blocked scans so stale KV state cannot bypass the guard.
- [x] A first-ever provider failure with no confirmed revision remains retryable.
- [x] A blocked sync retains fresh public AUD quotes for protective management while blocking new entries and history advancement.
- [x] PR #177 and PR #178 merged; latest main CI #2056 passed 509/509 tests.
- [x] Worker v232 1cb33c29-8bd0-4b4c-bf1c-7797f6b62dea deployed at 100% (deployment a63160e9-d8e3-41d4-92c9-99181ee61011); five-minute cron retained.
- [x] Pages deployment 970eb8b0-82eb-4772-b15f-8a5994bb52ad succeeded for main commit d7dea0ef13d2d371893d019d3f432783854b2bbf.
- [x] Actual v232 scheduled scan at 2026-11-30T09:10:37.340Z completed with outcome ok; telemetry at 09:10:42.048Z recorded 4,735 ms wall time and 93 ms CPU.
- [x] The 09:10 scan reported historyRevisionGuard.status=VALIDATED against expected/actual lastSyncAt 2026-11-30T09:05:37.193Z and nextDate 2026-11-30; history/status/strategy clocks converged at 2026-11-30T09:10:37.340Z.
- [x] BTC/AUD and ETH/AUD each retain 126 daily and 720 four-hour candles; both signal windows have 240 actual candles. ETH's one signal-window gap is independently confirmed zero-trade; no synthetic candles are used.
- [x] Latest current-day batch accepted 570 BTC trades and 90 ETH trades, with zero partial records and zero pending windows.
- [x] Paper ledger remains A$100 cash/equity, A$0 realised/unrealised P&L, no open positions and no closed trades. Both markets remain NO_TRADE due bearish multi-timeframe conditions and missing entry triggers; ETH also fails spread/liquidity.
- [x] Paper-only true, live trading false, read-only CoinSpot credential bindings only; no live order, withdrawal or transfer path was added.
- [ ] Next authenticated provider reconciliation due around 2026-11-30T13:15:37Z; owner-authenticated Cloudflare Access browser-session smoke test still requires an owner browser session.


## CoinSpot MTF validated liquidity evidence — 30 November 2026

- [x] Strategy signal exposes the latest completed four-hour candle's base-asset volume.
- [x] Validated history snapshot retains the same completed-candle volume; paper-entry guard rejects missing, zero or mismatched signal/history volume even when the boolean liquidity flag is true.
- [x] PR #184 merged as `3398414d85581042d6f540fcd39c4a6fcde93cb2`; PR CI #2094 and main CI #2095 passed 512/512 tests with zero failures.
- [x] Worker v235 `21b6e9dd-d8e3-4cdd-a1bd-44d6d395e1b1` deployed at 100% (deployment `ba238ecc-4287-4d78-9983-edd662318332`); five-minute cron retained.
- [x] Pages production deployment `f3a95359-f8f4-4c3c-8443-e14261a17054` succeeded for the merged main commit.
- [x] Actual v235 scheduled scan at `2026-11-30T11:20:37.210Z` completed as `COLLECTING_LIVE_DAY`, with no last error; history/status/strategy KV clocks converged and revision guard validated.
- [x] BTC/AUD and ETH/AUD volume evidence matched exactly at 4.94485235 and 6.92190562 base units respectively; both markets remain NO_TRADE for bearish multi-timeframe/entry-trigger reasons, not liquidity or history-readiness failures.
- [x] Ledger remains A$100 cash/equity, zero positions/trades/P&L/fees; paper-only true and live trading false.
- [ ] Next authenticated provider reconciliation due around `2026-12-01T13:15:37Z`; owner-authenticated Cloudflare Access browser-session smoke test still requires an owner session.

## CoinSpot MTF scheduled timestamp guard — production verification, 30 November 2026

- [x] PR #185 removed the wall-clock fallback; PR #186 corrected the slot test to allow seconds within a UTC minute after production telemetry showed scheduled timestamps at :37 seconds.
- [x] PR CI #46416472970 and main CI #46416592324 passed 513/513 deterministic tests; Worker deployment workflow #46416592480 succeeded.
- [x] Worker v237 `22bc1ce4-1165-4be7-bdae-d1ae7a43770d` deployed at 100% (deployment `52686bb5-84cc-4b94-81fa-e1814e23d030`); five-minute cron retained.
- [x] Pages production deployment `a2dbcaf1-18e5-4ae5-a3e7-c4fbe86df9c0` succeeded for main commit `b3f3d6c7deb61177f7023046315b31bec025d10a`.
- [x] Actual v237 MTF scan at `2026-11-30T12:15:37.252Z` completed with outcome `ok`, `COLLECTING_LIVE_DAY`, no last error, and 6/36 history requests. The telemetry scheduled timestamp was `1796040937` (12:15:37Z), confirming the second-offset event was accepted.
- [x] KV status/history/strategy clocks converged; consistency `CONSISTENT_IN_MEMORY_SNAPSHOT`, revision guard `VALIDATED`.
- [x] BTC/AUD and ETH/AUD each retain 126 daily and 720 four-hour candles; validated four-hour counts 718/720, 240-candle signal windows, zero invalid OHLCV/duplicate/noncanonical/misaligned records, and zero complete-day aggregate mismatches across 119 BTC / 117 ETH days.
- [x] Both pairs remain `NO_TRADE` due bearish daily/four-hour/long-slope gates and no entry trigger; ETH additionally fails the 50 bps spread/liquidity gate. Ledger remains A$100, zero positions, zero closed trades and zero P&L.
- [ ] Next authenticated provider reconciliation due around `2026-12-01T13:15:37Z`; owner-authenticated Cloudflare Access browser-session smoke test still requires an owner session.


## CoinSpot MTF 50 bps floating-point boundary

- [x] A mathematically exact 50 bps midpoint spread remains eligible when IEEE-754 arithmetic represents it a fraction above 50.
- [x] The shared ULP-scale tolerance is applied consistently to deterministic MTF signal generation, executable quote validation, AI-review input/provenance, shadow signals and walk-forward cost validation.
- [x] A material spread excess (50 bps + 1e-9) remains rejected; no decimal rounding or practical spread allowance is introduced.
- [x] Fee/slippage, position sizing, stops, daily-loss limits, paper-only state and live-trading safety flags remain unchanged.

- [x] Worker deployment path-filter regression checks every literal static/dynamic module import from index.js; early-reversal-shadow.js and early-reversal-walk-forward.js are included.


## 2026-12-01 post-merge v243 production verification

- [x] PR #204 merged as `636f680490b2abee869a8e3a98ac7737c5f386f7`; PR CI #2241 and main CI #2242 each passed 536/536 tests.
- [x] Worker deployment workflow #267 succeeded: Worker v243 `f650376d-2aaa-4d20-8d2f-c4b4d6164437` at 100%, deployment `bdd28331-0561-415f-a7d9-5d68a9568b4b`; five-minute cron retained.
- [x] Pages production workflow #420 succeeded: deployment `5be48451-8d00-40a8-92ff-d3f624ed6142` for the merged main commit.
- [x] Actual v243 MTF scan at `2026-12-01T08:20:37.274Z` completed successfully, `COLLECTING_LIVE_DAY`, no error, 2/36 history requests; no scan errors in the checked post-deployment window.
- [x] KV status/history clocks converged; `CONSISTENT_IN_MEMORY_SNAPSHOT`, revision guard `VALIDATED`, last error null.
- [x] BTC/AUD and ETH/AUD histories remained validated with 240-candle signal windows; ETH's one zero-trade interval is independently confirmed and no synthetic candle was added.
- [x] Latest current-day batches: BTC 448, ETH 66 accepted trades; zero partial records and zero pending windows. Provider probe remains authenticated (BTC 868/868, ETH 114/114, zero out-of-range).
- [x] Both markets remain `NO_TRADE` due bearish daily/four-hour/long-slope and missing entry trigger; both also exceed the 50 bps spread ceiling at this scan. AI review correctly remains `NOT_REQUIRED`.
- [x] Ledger remains A$100 cash/equity, zero P&L, no positions or closed trades; paper-only true and live trading false.
- [ ] Owner-authenticated Cloudflare Access browser-session smoke test still requires an owner session.


## 2026-12-01 CoinSpot MTF cadence copy regression

- [x] The initial paper-panel status now reports five-minute MTF slots (:05 through :55 UTC; :00 reserved), matching the deployed Worker cron and history panel.
- [x] A static Node regression checks the paper-panel copy and rejects the stale 15-minute MTF cadence wording.


## 2026-12-01 MTF spread/volume blocker diagnostics

- [x] The deterministic MTF signal reports spread and base-volume eligibility independently while retaining the legacy composite liquidity boolean.
- [x] Paper-entry eligibility still requires both the 50 bps spread ceiling and positive/minimum completed-candle volume; no threshold or cost model is relaxed.
- [x] Failed-check diagnostics report the precise spread-only or volume-only blocker without duplicating the composite liquidity label.
- [x] Regression covers spread-only failure, volume-only failure and the exact 50 bps accepted boundary.


## 2026-12-01 granular MTF liquidity diagnostics UI

- [x] The CoinSpot strategy panel renders spread and base-volume checks as separate pass/fail diagnostics.
- [x] The composite liquidity label is hidden when granular spread/volume fields exist, avoiding duplicate failure messaging without changing the underlying combined entry gate.
- [x] Legacy snapshots that contain only the composite liquidity field retain their existing display.
- [x] Node regressions cover granular, legacy and invalid/empty check payloads.
