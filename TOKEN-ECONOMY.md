# Social App — Creator Token Economy v0.1

Status: design and paper-market simulation only. Real-money trading, deposit, withdrawal and rewards redemption disabled pending legal perimeter assessment, authorisations, custody/payment arrangements, security review and independent economic validation. No blockchain required for prototype; classification depends on actual rights and technology. Not an investment promise.

## 1. Product scope
- Posts: images/text/video; likes, comments, shares.
- Reels: short video; likes, comments, shares, qualified watch time.
- Live: concurrent viewers, likes, chat, watch time, donations.
- Stream TV: scheduled shows, VOD, watch time and engagement; rights/moderation required.
- Profiles/follows, creator analytics, market (quotes, depth, volume, circulating supply and reference valuation), simulated wallet, orders, transaction history, moderation and fraud operations.
- Donations are separate settled payments for creators; never buy engagement or directly raise token value. Content moderation applies to all formats. Financial promotions are separately moderated.

## 2. Supply and units
Each eligible creator account receives exactly 1,000,000 indivisible tokens, initial reference £0.000006 (fully diluted reference £6; NOT cash or guaranteed value). One issuance per verified creator; new social accounts can have an indicative non-tradable token before verification. No minting beyond cap, no leverage, no shorts, no external transfers in MVP.
| Allocation | Tokens | Rules |
|---|---:|---|
| Public market | 400,000 | Released in published tranches; unsold inventory not circulating |
| Follower rewards | 250,000 | Gradual capped rewards; non-cashable simulation only; live reward structure requires legal approval |
| Platform reserve | 200,000 | Locked; never treated as cash backing; independent approval, disclosed releases, no discretionary price support |
| Creator | 150,000 | 180-day cliff, linear vesting over next 540 days; vested sales limited to 1% of original allocation per rolling 30 days (1,500 tokens), subject to liquidity and market-abuse review |
All quantities sum to supply including locked, reserved and circulating. No automatic issuance on engagement. Reward distribution: separate monthly budget <= 5,000 tokens per creator, one eligible verified person per account, max 50 per person per month; use normalized qualified participation and integer largest remainder, cap and redistribute residual only within budget; unused remains locked. No rewards for deposits, purchases, trading, paid clicks, or recruitment. No real-world rewards until reviewed; trading incentives may be restricted.

## 3. Engagement valuation: deterministic daily UTC batches
Engagement reference is not an execution price, redemption quote, liability, or promise of a return. It is a research index. Keep it distinct from actual market price and last executed trade.
For each eligible event i use base weights w:
- like (post/reel/live/TV): 1
- meaningful nonduplicate comment: 3 (one per user per content/day)
- qualified unique share: 5 (one per user per content/day)
- qualified watch: 2 (reel: >= 70% of clip; live/TV: >= 60 seconds; foreground, non-looped, one per user/content/day).
- genuine new follow: 4 (one per person per creator, confirmed after 7 days; not re-follows).
- donations and trading: 0, no influence.
Use only server-attested, consent-compliant signals and mature events after 48 hours; follows require 7 days. Exclude self/related account, paid/incentivised actions, refunded/fraudulent engagement, spam, bots, reversed/deleted actions. Each canonical content ID prevents cross-format duplication. Identity graph aggregates linked accounts with safeguards and appeals. A trusted event has independently derived trust score t in [0,1]; t < .6 rejected. New follower (<30 days at event time) multiplier 1.10, established follower >=30 days 1.00, non-follower .80. Trust adjusted contribution = w*t*cohort. Per actor/content/action/day only one event, per actor/creator/day total <=12, including all posts. Weighted contribution of each actor is capped proportionally across cohorts. Daily E = sum capped contributions. F = lagged 7-day mean of verified followers, calculated before the measurement day; no unverified follows in denominator. Let N/O/U be capped points attributable to new/old/nonfollowers. If E=0 diversity factor D=1 else D=.85+.15*min(1, 2*min(N,O)/E). This modestly rewards balanced new and old engagement without eliminating nonfollowers.
S = E*D/(50+4*sqrt(F)).
Raw daily log change r = .12*tanh(S/3) - .005.
Limit daily positive change to ln(1.12), daily negative change to ln(.95). Rolling 7-day positive log-return budget = ln(1.65) - sum(max(0,r_actual) over previous 6 days). Apply r = clamp(raw, ln(.95), min(ln(1.12), max(0,budget))). P_next = P_previous*exp(r). Keep full precision internally; publish reference to 12 decimal GBP places, not 2. Positive returns compound by at most 65% over seven days regardless of intervening declines. Missing/incomplete data: freeze reference and label stale, do not treat as zero. Genuine zero activity yields about -0.5%/day. Index may decline towards zero; no guaranteed floor. Fraud incident: freeze new reference and market pending review, recompute affected historical events using versioned records, disclose material corrections separately; do not silently rewrite executed trades.
No per-post price jumps. Per-post contribution is sum of each actor's proportionally capped points attributed to that content. Display explanatory attribution, not a guaranteed price increment. Followers count influences normalization, not automatic minting or price.
All parameters are provisional calibration defaults, not validated fraud thresholds. Production risk rules are confidential and version controlled; public disclosure of market rules and methodology should be reviewed.

## 4. Market and fee policy
Paper MVP: no real currency, no redeemable assets. Production proposal: central limit order book, price-time priority, prefunded orders, no execution without counterparty. Market price is last valid independent matched trade; show spread, depth, volume, timestamp, stale/no-trade state. Display reference FDV=P*1m and market cap=market price*circulating tokens separately. No cash guarantee or automatic platform repurchase.
Illustrative protective bands: reject orders outside +/-15% of last robust clearing reference (volume-weighted median of independent trades, minimum diversity/volume requirements); if absent, supervised opening auction with price limits and no guaranteed execution. Halt on >10% movement in 5 minutes, unusual concentration or integrity incident; >=30-minute review then supervised auction/reopening. Bands do not stop real losses; may trap liquidity; orderly wind-down or transparent re-anchoring required when price discovery cannot occur. Do not impose reference value as execution floor. Prohibit spoofing, layering, wash trades, coordinated pump/dump and insider trading; self-match prevention at beneficial-owner level. Use configurable concentration limits and fair published order limits, never trading volume as engagement.
Fee: 2% of gross trade consideration once, charged to seller, clearly disclosed before trade. Buyer pays gross; seller receives gross minus fee; platform receives fee. Payment-provider fees separate, actual disclosed processing cost only (where legally permitted; UK consumer card surcharging restrictions require review). Deposit £D: wallet credit D - permitted disclosed processing fee, or platform absorbs cost. Deposit never generates token value. Example £100 trade => buyer pays £100, seller £98, platform £2. No hidden markup.
Settlement: integer pence cash ledger, integer tokens; quote may use 12 decimal GBP, aggregate consideration rounded once to nearest penny under documented rounding rule. Minimum trade £1, reject zero-penny settlement, disclose rounded consideration and fee. Use atomic double-entry ledger transactions, idempotency keys, serializable balance checks, reservations for open orders, unique match IDs and reconciliations. No negative balances. Client balances and creator proceeds isolated from operating capital; regulated payment/custody partners where necessary. No customer funds used for market support. Real-world rounding and fee schedule subject to legal review.

## 5. Fraud and safety
- Server authoritative event IDs, timestamps, deduplication, rate limits, replay protection, device/session/account graph, anomalous timing and reciprocal clusters, watch proof, risk-scored queues, manual review, appeals and GDPR minimisation. Do not publish production fraud thresholds. Separate signals from trading system and never accept client-submitted trust/cohort as authoritative.
- Verify creators; age 18+ for real-money markets; KYC/AML, sanctions checks, beneficial owner linkage, source-of-funds risk review, payment chargeback holds, withdrawal destination verification and MFA. Monitor market abuse; suspicious activity handled by qualified compliance team. Avoid profiling based on protected characteristics.
- Lock creator allocation; no unilateral access to wallets, reserves or investor funds. Creator sales subject to vesting, disclosed windows, rolling limits and market-abuse policy. No creator proceeds from public allocation unless explicitly legally structured; no entitlement to market cap.
- Creator inactivity: ordinary index decay; mark inactive after 30 days. Voluntary departure: offer notice (e.g. 30 days), stop new rewards/issuance/releases, disclose material exit, independent review of trading continuity or orderly delisting. Fraud/urgent safety may require immediate suspension. Do not stop legitimate account deletion or indefinitely block unrelated available cash withdrawals. Unvested creator tokens stay locked pending policy; no reassignment without disclosed rules. Exit never confiscates third-party balances. Hold only funds linked to legal/compliance/settlement issues; provide notices, appeal and lawful release. Users can withdraw available settled cash subject to lawful checks, not guaranteed token redemption.
- Platform reserve tokens cannot absorb cash losses. A funded, segregated wind-down budget (platform capital) covers operations, not guaranteed prices. Independent approval for releases and material changes; audit logs; reserve/supply reconciliation.
- Threats remain: Sybil rings, collusion, insider abuse, chargebacks, low liquidity, account takeover, sudden creator departure. Controls reduce risk; cannot guarantee no crashes/fraud.

## 6. Services / data
Auth, content/feed, follows, engagement events, streaming/TV, moderation, risk scoring, valuation worker, token registry, simulated wallet/ledger, market matcher, payout/donation service, notification, admin/compliance. Database entities: users, creators, follows, content, engagement_events (immutable event id + canonical content + actor + time + type), risk_decisions, daily_reference (date/version/input hash), token_allocations, vesting, orders, fills, ledger_accounts, ledger_entries, holds, reward_distributions, incidents, audit_log. Every state-changing request authenticated/authorised; atomic transactions; encrypted transport/storage; backups, least privilege, monitoring, reconciliation, retention policy. Web UI reads server-derived quotes; never stores balances in client local storage. Separate sandbox and production keys/environment.

## 7. Build gates
1. Social app + nonredeemable paper balances and simulated trading.
2. Replay synthetic traffic: small/large creators, viral activity, 0 engagement, missing data, duplicates, bots, collusion, price bands, vesting, chargebacks and exits. Validate economics and fairness across cohorts.
3. Secure backend, ledger and matching engine integration; concurrency/fuzz tests, penetration testing, independent audit, disaster recovery.
4. UK specialist legal perimeter opinion: token rights/classification, FCA registration/permissions as applicable, promotions, payment/e-money, safeguarding, AML, consumer duty, tax, GDPR, online safety, age assurance, streaming rights; no launch until cleared.
FCA references (checked 14 Dec 2026):
- https://www.fca.org.uk/firms/cryptoassets/who-needs-register
- https://www.fca.org.uk/firms/new-regime-cryptoasset-regulation/what-you-need-to-do (new regime starts 25 Oct 2027; application window 30 Sep 2026–28 Feb 2027)
- https://www.fca.org.uk/firms/cryptoassets/marketing-uk-consumers
- https://www.fca.org.uk/firms/emi-payment-institutions-safeguarding-requirements
- https://www.fca.org.uk/firms/financial-promotions-adverts/what-content-creators-need-know-posting

Reference implementation: creator-token.mjs; pure paper calculation only, no production market, security or payment integration.
