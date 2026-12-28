# 6. MiniShop ↔ Wallet ABC Integration: Testing Service Boundaries

![Service-to-Service Map: OpenAPI 3.1 Contract Diff, HMAC Webhooks and Fault Injection](../assets/map-05-service-to-service-contract-diff-and-faults.svg)

## Scenario

A buyer places order `O-101` for **240,000 VND**. MiniShop asks Wallet ABC to create a payment intent. The browser stalls and times out, yet Wallet ABC has already committed the payment. A minute later, Wallet ABC delivers the same webhook callback twice. If tests only check `POST /orders` returning `201`, QA can completely miss double-charged orders, orders stuck in `PENDING_PAYMENT`, or orders marked `PAID` by forged callbacks.

Wallet ABC and all endpoints below are **simulated contracts for test design**. On real products, both teams must align on schemas, sandboxes, signing rules, state transitions, and reconciliation ownership before writing expected results.

The diagram below illustrates the **simulated target architecture**, which goes beyond the single-process in-memory demo server.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant M as MiniShop
    participant W as Wallet ABC
    B->>M: POST /orders (cartId, Idempotency-Key)
    M->>M: Create PENDING_PAYMENT order, reserve stock
    M->>W: POST /payments/intents (orderId, amount, currency, key)
    W-->>M: paymentId, PENDING
    M-->>B: orderId, PENDING_PAYMENT
    W->>M: POST /webhooks/wallet-abc (event PAID)
    M->>M: Verify HMAC, record event, update order
    M-->>W: 2xx after durable persistence
    B->>M: GET /orders/{id}
    M-->>B: PAID
```

**Exposing an API** means MiniShop publishes a contracted endpoint for another system to call — here `POST /webhooks/wallet-abc`. Exposing does not mean leaving it wide open: it requires access controls, message authentication, HTTPS, versioning, and monitoring. `POST /payments/intents` is an API **Wallet ABC exposes** for MiniShop to call outbound; the webhook is an API **MiniShop exposes** for Wallet ABC to call inbound.

## Minimum Contract Decisions Required Before Testing

| Decision | MiniShop ↔ Wallet ABC Example | What QA Must Clarify |
| --- | --- | --- |
| Identifiers | `orderId`, `paymentId`, `eventId`, correlation/request ID | How do both sides map IDs across retries? |
| Money | Minor integer units, `currency=VND`; MiniShop never trusts buyer-supplied amounts | How does the wallet handle rounding and refunds? |
| Intent Creation | Same idempotency key + payload returns same `paymentId`; different payload returns `409`; concurrent in-flight duplicate returns `409` | What is the key scope and TTL? |
| Webhook Callbacks | Signature over **raw body**, timestamp replay window, unique `eventId` | Key rotation policy and allowed clock skew? |
| State Machine | `PENDING → PAID` on verified success; `FAILED`, `EXPIRED`, `REFUNDED` per agreed transitions | Are out-of-order callbacks allowed? |
| Timeout / Retry | Timeout never proves failure; query status / reconcile before creating a new intent | Who retries, max attempts, backoff, dead-letter queue? |
| Webhook Response | Return `2xx` only after durable persistence; offload heavy work to a queue | How does the wallet retry on non-`2xx` responses? |

Webhook authentication, duplicate delivery, and event ordering patterns are well documented in the [Stripe Webhooks guide](https://docs.stripe.com/webhooks); treat it as a **design reference**, not Wallet ABC's literal spec. Idempotency rules must always come from the actual service contract; [Stripe's idempotent requests guide](https://docs.stripe.com/api/idempotent_requests) documents one common pattern.

## Two-Sided QA Test Matrix

| Scenario | Trigger / Stimulus | Independent Oracle |
| --- | --- | --- |
| Happy path | Create order → create intent → wallet confirms payment | One order, one payment, exact 240,000 VND, `PAID`, valid reservation |
| Buyer checkout retry | Replay same key/payload after timeout or simultaneously (`Promise.all`) | Same order/payment; zero extra stock deduction or charge |
| MiniShop outbound retry | Inject timeout after Wallet ABC commits intent, or `502` | Reconcile via status query / reuse same key; strictly 1 `paymentId` |
| Concurrent in-flight intent | Fire 2 `POST /payments/intents` via `Promise.all` with same key while first is processing | `[201, 409 idempotency_in_flight]`, replay returns same `paymentId`, strictly 1 wallet intent |
| Forged callback | Invalid HMAC signature, tampered body, expired timestamp | `4xx` per contract; order/ledger unchanged; zero secret leakage |
| Duplicate callback | Deliver same `eventId` 2–3 times | Strictly 1 state transition and 1 ledger row; retry response matches contract |
| Out-of-order callback | `FAILED` arrives after `PAID`, or stale event arrives late | State machine rejects regression (`409`); `PAID` never reverts to `FAILED` |
| Amount / currency mismatch | Valid HMAC signature but payload disagrees with order | Never mark `PAID`; emit reconciliation alert and store redacted evidence |
| Missing callback | Wallet captured funds but webhook was dropped/timed out | Reconciliation job detects and resolves per policy; never assume failure |
| Mid-flow inventory failure | Order created but reservation fails | Zero `PAID` orders without stock; compensation/refund verified |
| Concurrency | Two buyers racing last stock or concurrent same-cart checkout | Zero oversell; final order/inventory/ledger states match |
| Contract drift | Provider removes required field or changes `amount` type | Consumer/provider contract diff catches breaking changes pre-deploy |
| Performance & limits | Callback bursts, rate limits, slow wallet | Queues/timeouts/backoff drop zero events; thresholds from agreed SLOs |

**Detailed case PAY-WEBHOOK-03 — Duplicate Callback:** Create a pending order and intent in sandbox. Sign a success callback using the test secret; send the exact same raw body, signature, and `eventId` twice. Verify both HTTP responses per contract, then read the order and payment ledger through an independent API or read-only query. Expected: order is `PAID`, strictly **one** ledger entry, **one** state transition, matching amount/currency/paymentId. Two `2xx` responses alone prove nothing. Clean up sandbox fixtures and log the used `eventId`.

### Practicing with the Repo Demo Server

The [Playwright webhook spec](../02-playwright/example-repo/tests/webhook.spec.ts) creates a pending order and sequentially sends: forged signature → expired timestamp → wrong amount → valid `PAID` event → duplicate event → same `eventId` with tampered payload → attempt to cancel a `PAID` order (`409 invalid_order_state`). It then queries `/orders/{id}`, `/inventory/SKU-RED`, and `/qa/payments?orderId=...` as admin to confirm the order is `PAID`, stock remains `0`, and strictly **one ledger row** exists. The [Node contract fixture](../02-playwright/example-repo/demo-server.contract.test.mjs) checks core invariants without binding a port.

Anti-forgery & replay-window verification in the demo server:

```javascript
// Sign over `${timestamp}.${rawBody}` (never over re-serialized JSON)
const expected = createHmac('sha256', webhookSecret)
  .update(`${timestamp}.${rawBody}`)
  .digest('hex');

// 1. Reject replay attacks outside the 300-second window
if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) {
  return error(res, 401, 'invalid_timestamp');
}
// 2. Constant-time comparison to prevent timing attacks
if (received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
  return error(res, 401, 'invalid_signature');
}
```

**Demo-only contract note:** `X-Wallet-Timestamp` is Unix seconds with a 300-second tolerance; `X-Wallet-Signature` is hex HMAC-SHA256 over `timestamp + "." + rawBody` using fixture secret `demo-webhook-secret`. Real providers may use different schemes — always read the production spec. While `02-playwright` exercises **inbound webhooks**, the **Contract Testing & Fault Injection Mock Lab** right inside this directory exercises **outbound `POST /payments/intents` failures** and **OpenAPI v1 ↔ v2 contract diffs**.

## Hands-On: Contract Testing & Fault Injection Mock Lab

To verify both halves of the service boundary without external packages or a live provider, `06-service-to-service/` ships a complete lab built on the Node.js 22+ built-in standard library (`node:http`, `node:crypto`, `node:test`, `node:assert/strict`):

```mermaid
flowchart LR
    V1["OpenAPI v1 Baseline"] --> Diff["contract-diff.mjs"]
    V2["OpenAPI v2 Candidate"] --> Diff
    Diff --> Gate["CI Compatibility Gate (CT-01..CT-03)"]

    Coord["MiniShop Coordinator"] -->|"POST /payments/intents (Idempotency-Key)"| Mock["Wallet ABC Fault Mock"]
    Mock -->|"timeout_after_commit / http_502_once / in_flight_delay"| Coord
    Coord -->|"GET /payments/intents/:key (Reconcile)"| Mock
    Mock -->|"Signed Webhook (HMAC-SHA256)"| Coord
    Coord --> Audit["Oracle: Order + Ledger + Alerts (FI-01..FI-07)"]
```

### Lab Files

| File | Purpose |
| --- | --- |
| [`contracts/wallet-abc-openapi.v1.json`](contracts/wallet-abc-openapi.v1.json) | OpenAPI 3.1 v1 baseline (`POST /payments/intents`, `POST /webhooks/wallet-abc`) |
| [`contracts/wallet-abc-openapi.v2-compatible.json`](contracts/wallet-abc-openapi.v2-compatible.json) | Backward-compatible evolution: optional request `metadata`, optional response `riskScore`, and new `GET /payments/intents/{paymentId}` |
| [`contracts/wallet-abc-openapi.v2-breaking.json`](contracts/wallet-abc-openapi.v2-breaking.json) | Intentionally introduces 4 real-world breaking changes against v1 to prove the CI gate catches them |
| [`contract-diff.mjs`](contract-diff.mjs) | `diffContracts(baselineSpec, candidateSpec)` detecting breaking changes & listing additive changes |
| [`fault-injection-mock.mjs`](fault-injection-mock.mjs) | `createWalletAbcMock` (injecting `timeout_after_commit`, `http_502_once`, `in_flight_delay`) and `createMiniShopCoordinator` (retry/reconcile + HMAC + state machine + reconciliation alerts) |
| [`service-to-service.test.mjs`](service-to-service.test.mjs) | 10 `node:test` cases (`CT-01`..`CT-03` and `FI-01`..`FI-07`) verified with independent oracles on both sides |

### Breaking Change Rules (`contract-diff.mjs`)

| Code | Meaning | Why It Breaks MiniShop |
| --- | --- | --- |
| `ENDPOINT_REMOVED` | Path or HTTP method from v1 was removed | MiniShop immediately hits `404` after provider deploys |
| `RESPONSE_FIELD_REMOVED` | Response field removed/renamed (e.g. `paymentId` → `txnId`) | Consumer reads `intent.paymentId` as `undefined`, corrupting ledger storage |
| `FIELD_TYPE_CHANGED` | Data type changed (e.g. `amount`: `integer` → `string`) | Amount math, totals, and strict schema checks fail |
| `REQUEST_REQUIRED_ADDED` | New required request field added (e.g. `merchantTaxId`) | Older consumer payloads get rejected with `400`/`422` |
| `ENUM_VALUE_REMOVED` | Enum narrowed (e.g. `EXPIRED` dropped from `status`) | Expiration handling and state machines diverge across services |

> [!TIP]
> Safe **additive changes** — such as adding an optional request field (`metadata`), adding a new response field (`riskScore`), or adding a new endpoint (`GET /payments/intents/{paymentId}`) — are recorded in `additiveChanges` while preserving `compatible: true`.

### Catalog of 10 Tests in `service-to-service.test.mjs`

| Case ID | Category | Simulated Scenario | Independent Oracle |
| --- | --- | --- | --- |
| `CT-01` | Contract Testing | Diff v1 → v2-compatible | `compatible === true`, empty `breakingChanges`, reports all 3 additive changes |
| `CT-02` | Contract Testing | Diff v1 → v2-breaking | `compatible === false`, catches all 4 exact breaking change codes |
| `CT-03` | Contract Testing | Remove `POST /webhooks/wallet-abc` | Catches `ENDPOINT_REMOVED` on `POST /webhooks/wallet-abc` |
| `FI-01` | Fault Injection | `timeout_after_commit`: wallet commits intent, then stalls past MiniShop's timeout | MiniShop queries `GET /payments/intents/:key` and recovers exact `paymentId`; Wallet ABC holds **strictly 1 intent** (0 double-charge) |
| `FI-02` | Fault Injection | `http_502_once`: wallet returns `502 Bad Gateway` on first call | MiniShop retries with same `Idempotency-Key`, succeeds on attempt 2; Wallet ABC holds **strictly 1 intent** |
| `FI-03` | Webhook Idempotency | Deliver duplicate webhook with same `eventId` twice | First `duplicate: false`, second `duplicate: true`, order `PAID`, **strictly 1 ledger row** |
| `FI-04` | State Machine | Late `FAILED` webhook arrives after order is already `PAID` | Rejected with `409 invalid_state_transition`, order remains `PAID`, ledger stays at 1 row |
| `FI-05` | Reconciliation | Valid HMAC webhook with mismatched amount (`120000` vs `240000`) | Rejected with `422`, order stays `PENDING_PAYMENT`, 0 ledger rows, emits `RECONCILIATION_MISMATCH` alert |
| `FI-06` | Webhook Security | Invalid HMAC signature and expired timestamp (> 300s) | Both return `401`, zero order state changes, zero ledger rows |
| `FI-07` | Concurrent In-Flight Lock | 2 simultaneous `POST /payments/intents` fired via `Promise.all` with same `Idempotency-Key` in `in_flight_delay` mode | Strictly `[201, 409]` (`idempotency_in_flight`), post-completion replay returns same `paymentId`, Wallet ABC commits **strictly 1 intent** (0 double-charge) |

### Running the Lab Locally

```bash
# Run all 10 Contract Testing + Fault Injection Mock Lab tests
node --test 06-service-to-service/service-to-service.test.mjs

# CLI diff v1 vs v2-compatible (exit code 0)
node 06-service-to-service/contract-diff.mjs \
  06-service-to-service/contracts/wallet-abc-openapi.v1.json \
  06-service-to-service/contracts/wallet-abc-openapi.v2-compatible.json

# CLI diff v1 vs v2-breaking (prints 4 breaking changes, exit code 1)
node 06-service-to-service/contract-diff.mjs \
  06-service-to-service/contracts/wallet-abc-openapi.v1.json \
  06-service-to-service/contracts/wallet-abc-openapi.v2-breaking.json
```

> [!IMPORTANT]
> The lab runs on an internal HTTP mock (`127.0.0.1` on an ephemeral port) and runs automatically in [GitHub Actions CI](../.github/workflows/api-demo.yml). Before a production release, teams still need verification in the partner's live sandbox with key rotation, real networking, and scheduled reconciliation jobs.

### Reconciliation Table: What QA Needs to See

| MiniShop Order | Payment Ledger | Wallet ABC Record | QA Verdict |
| --- | --- | --- | --- |
| `O-101 PAID, 240,000 VND` | 1 row `PAID, 240,000 VND` | 1 captured transaction with matching `paymentId` | Matched (if IDs and currency also match) |
| `O-102 PENDING` | No row | Wallet reports `240,000 VND` captured | P0 discrepancy: check dropped webhook, query provider, never create a new intent |
| `O-103 PAID, 240,000 VND` | 2 rows for same event/payment | 1 transaction | P0 discrepancy: duplicate ledger; investigate idempotency and notify finance |
| `O-104 PAID, 240,000 VND` | 1 row `PAID, 240,000 VND` | Wallet only captured `120,000 VND` | Amount mismatch: block completion/investigate per policy; row count alone is never enough |

These rows are **illustrative scenarios**, not production records. Real reconciliation requires a consistent time-window snapshot mapping `orderId/paymentId`, currency, amount, terminal state, retry count, and provider source of truth. When a provider lags, transition to a "pending reconciliation" status governed by an agreed SLA rather than marking the order failed just because no callback arrived yet.

## Organizing Cross-Team Testing

1. **Lock the contract** using OpenAPI/JSON Schema with concrete error examples, signing rules, states, and retry semantics. MiniShop (consumer) owns its expectations; Wallet ABC (provider) verifies compliance. Tools like [Pact](https://docs.pact.io/) automate consumer/provider contracts, though they never replace live sandbox payment tests.
2. **Test across layers:** unit tests for state machines/signatures, component tests with fault-injecting wallet mocks, two-sided contract diffs, and sandbox E2E for real money flows and reconciliation. Never make every PR depend solely on an external sandbox.
3. **Trace with correlation IDs:** Link order creation, payment intents, webhook events, ledger rows, and reconciliation jobs. Redact tokens, signatures, and customer PII while retaining IDs and timestamps needed for root-cause analysis.
4. **Schedule reconciliation:** Continuously compare `PAID` orders against the payment ledger and wallet exports, flagging `wallet-paid / shop-pending`, amount mismatches, and orphan payments with clear operational owners before release.

**Rollback vs. Compensation:** A single-database transaction can roll back before commit. Once an external wallet captures money, MiniShop cannot roll back its local database to erase the charge — it must execute explicit **compensation** (refund or reversal) with its own state machine and audit evidence.

## Key Takeaways

Service-to-service testing verifies **contracts + trust boundaries + terminal state**, never individual status codes in isolation. Exposed APIs need authentication and versioning; asynchronous payment flows need idempotency, strict state machines, and reconciliation. For deeper risk checklists, see [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/), [OpenAPI Specification](https://spec.openapis.org/oas/latest.html), and [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html).

---

[← Part 5: Newman & CI](../05-newman/README.md) · [🏠 Home](../README.md)
