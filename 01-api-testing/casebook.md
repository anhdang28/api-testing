# MiniShop Casebook: From One Checkout Bug to a Reviewable Test Suite

> **Legend:** `D` = runnable against the demo server in `02-playwright/example-repo` (or S2S mock); `C` = documented in the simulated contract but not yet implemented in the demo; `Q` = open question requiring product/dev/provider sign-off before locking expected results. None of these flags implies a PASS on a live production system.

## 09:02 — Buyer Clicks Checkout a Second Time

Buyer `U-101` has 2 shirts in cart and stock is exactly 2. The first request reaches the server; the UI shows a timeout. QA does not start from a blind 100-row checklist. QA asks four questions: **which requests reached the server, how many orders exist, how many stock holds/wallet charges occurred, and does the final state agree?**

| Case | Action & Test Data | Contracted Expected | Independent Oracle | Priority / Status |
| --- | --- | --- | --- | --- |
| ORD-01 | Create cart with 2× `SKU-RED`, `POST /orders` fresh key | `201`, `PENDING_PAYMENT`, 240,000 VND | Admin audit 1 order, stock 2→0 | P0 · D |
| ORD-02 | Replay **same body + key** after `201` (sequential & concurrent `Promise.all`) | Same `orderId`, stock never deducted twice | Audit stays 1 order; stock stays 0; separate reservation table out of demo scope | P0 · D |
| ORD-03 | Same key, **different `cartId`** | `409 idempotency_conflict` in demo | Second cart has 0 orders; stock unchanged | P0 · D |
| ORD-04 | Drop response **after commit**, then reconcile/retry | Recovery retrieves original resource without duplicate charge | Fault injection mock + independent wallet/audit store (`FI-01`, `FI-07`) | P0 · D (S2S mock) |
| ORD-05 | Two buyers race for the last 2 units | One `201`, one `409`; zero oversell | Audit order count = 1, final stock = 0 | P0 · D (single-process demo) |
| ORD-06 | Order created then reservation fails | Zero `PAID` orders without stock | Order, reservation, compensation event | P0 · Q |
| ORD-07 | Double-click same cart but client generates a **new key** per click | Must confirm: 1 order/cart or multiple checkouts allowed? | Trace client keys, audit orders/cart, stock, payment | P0 · Q |

**False-green trap:** Two responses with the same `orderId` do not prove the server avoided writing a shadow record. The demo exposes admin-only `GET /qa/orders?cartId=...` to verify order counts (never expose QA endpoints in production), though it still lacks a separate reservation ledger. Also remember: `Idempotency-Key` only protects **same-key** retries. If two clicks generate two different keys, QA must confirm the business rule for cart locking (`ORD-07`).

## Test Design Techniques Derived from the Story

### Equivalence Partitioning & Boundary Values

Simulated rule: `SKU-RED` stock = 2, `quantity` must be a positive integer. `POST /carts/{id}/items` validates type and positivity; **checkout** enforces stock availability. Therefore `quantity=3` can be added to a cart, while `POST /orders` must reject it with `409 insufficient_stock` and create zero orders.

| Input | Partition | Cart Result | Checkout Result |
| --- | --- | --- | --- |
| `null`, `"2"`, `1.5`, `0`, `-1` | Invalid type / out of domain | `422 invalid_item` in demo | Checkout not called |
| `1` | Lower valid boundary | Accepted | Order created, stock 2→1 |
| `2` | Exact stock boundary | Accepted | Order created, stock 2→0 |
| `3` | Stock + 1 (exceeds stock) | Accepted | `409 insufficient_stock`, stock stays 2 |

For `GET /products`, valid `pageSize` is **1–50**. Minimum boundary set: `0, 1, 2, 49, 50, 51`, plus string, decimal, omitted param, and empty page. Verify `total`, ascending `id` sort, zero duplicate IDs across pages, and pagination stability.

### Idempotency Decision Table

| Key | Payload | Prior Request State | MiniShop Expected | Independent Proof |
| --- | --- | --- | --- | --- |
| New | Valid | None | `201`, new order/intent | 1 record, stock deducted once |
| Reused | Identical | Committed | `201`, same `orderId`/`paymentId` | Count unchanged, zero extra stock/charge |
| Reused | Modified | Committed | `409 idempotency_conflict` | Zero new records or side effects |
| Reused | Identical | Response dropped after commit | Reconcile via status query / retry returns original ID | Correlation ID + independent audit/wallet store |
| Reused | Identical | First request still in-flight | Reject concurrent duplicate `409 idempotency_in_flight` (or serialize) — strictly 1 commit | Concurrent `Promise.all` + in-flight lock / DB unique constraint |

These are **MiniShop application rules**. HTTP `POST` is not inherently idempotent by body alone; [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) distinguishes HTTP method semantics from application-level idempotency keys.

### State Transitions: Test Both Allowed and Forbidden Paths

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: POST /orders (reserve stock)
    PENDING_PAYMENT --> PAID: Verified webhook (HMAC + exact amount)
    PENDING_PAYMENT --> CANCELLED: Buyer cancel (release stock)
    PENDING_PAYMENT --> PAYMENT_FAILED: Payment failed / expired (confirm spec)
    PAID --> [*]: Cannot cancel via /cancel (409) · separate refund flow
    CANCELLED --> [*]: Late PAID webhook rejected (409)
```

> [!WARNING]
> **Never guess forbidden transitions:** `CANCELLED → PAID`, `PAID → PENDING_PAYMENT`, and `PAID → CANCELLED`. Clarify refund policies, late callbacks, and cancel-vs-pay races before locking expected results. A single DB can roll back; once a wallet captures funds, you need **compensation** (refund/reversal) and reconciliation.

## Risk-Based API Test Matrix

| Category | Key Scenarios | Oracle & Practical Notes |
| --- | --- | --- |
| Authentication | Missing/invalid/expired/revoked token, refresh rotation, logout revocation | `401` on protected endpoints. Test expiry via clock fixture, never `sleep(15m)`. Refresh/logout: D; expiry: Q. |
| Function-level Auth | Buyer calls `POST /products` or `PATCH /products/{id}` | `403` + read-back proves product unchanged. D. |
| Object-level Auth (BOLA) | `U-102` reads/cancels `U-101`'s order or uses `U-101`'s `cartId` | Demo returns `404` to hide existence; confirm policy in real spec. D. |
| Mass Assignment | Buyer injects `price=1`, `status=PAID`, `owner=U-102` | Strip or reject **per spec**; server computes amount (`ORD-SEC-01`, D). |
| Request / Response Contract | Wrong method, `Content-Type`, broken JSON, missing/typed fields, error schemas | Assert exact status **and** error code/fields, never just `<500`; zero side effects. Partial D. |
| Resource / Paging | Non-existent ID; first/last/empty page; filter + sort + limit | `404`; accurate metadata, sort order, and ID sets. Partial D. |
| Caching | Admin updates price; buyer reads through cache/ETag | TTL/invalidation per contract; zero cross-user leaks. Q. |
| Rate Limiting | Burst login/checkout over limit; reset after window | `429` + `Retry-After` if contracted; unrelated users unaffected. Q. |
| Image Upload | Valid JPEG/PNG, 5 MiB vs 5 MiB+1, fake MIME, corrupt file, path traversal | Validate true magic bytes, storage read-back, metadata, and auth. C. |
| Async / Timeout | Pending intent, late/duplicate/out-of-order callbacks, post-commit timeout | Never mark `PAID` early; reconcile by key/ledger. D (S2S mock) / Q (prod). |
| Cross-Team Contract | Provider removes required field, changes `amount` type, adds optional field | OpenAPI diff catches breaking changes while allowing additive ones. D (`CT-01..03`). |
| Performance | Catalog `p95/p99`, checkout error rate at target load | Measure against agreed SLOs; never invent `200ms`. Q. |
| Resilience | Wallet `5xx`, timeouts, circuit open, full queues, callback retries | Zero double-charges; clear recovery/alerts. Partial D (`FI-01..07`). |
| CI/CD | Checkout PR triggers smoke, contract, critical regression | Reports linked to commit/build/env; separate setup, test, and product failures. D. |

**Prioritize by risk, not case count:** P0 for money errors, authorization bypasses, duplicate orders, and data loss; P1 for paging/cache/boundaries based on impact; P2 for low-risk edge cases.

## A Fully Reproducible Case Example

```text
Case: ORD-02 — retry same key after 201 response
Source: MiniShop demo contract: same key + payload → same orderId, stock decremented once
Setup: reset demo, buyer U-101, SKU-RED stock=2, cart quantity=2
Action: POST /orders {cartId} + key K; repeat identical request
Expected response: both 201; identical orderId; status PENDING_PAYMENT; 240000 VND
Expected side effect: /qa/orders?cartId returns total=1; inventory availableQty=0
Cleanup: POST /orders/{id}/cancel → 200; inventory restored to 2
Evidence: build, timestamp, request IDs, masked key, responses, audit count, stock before/after, cleanup result
Limitations: does not prove separate reservation table or double-click with fresh keys; covered by separate oracles/cases
```

When defects appear, use the [Bug & Report Templates](templates.md) to capture **actual vs. expected** cleanly. Never mark a case PASS simply because code was written. Technique definitions reference [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf).

---

[← Part 1: API Testing Fundamentals](README.md) · [🏠 Home](../README.md) · [Next: 12 Advanced Scenarios →](advanced-scenarios.md)
