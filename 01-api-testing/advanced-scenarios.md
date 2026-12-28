# 12 Advanced Scenarios: Testing End State, Not Just HTTP Responses

![4-Layer API Security Testing Map in MiniShop](../assets/map-03-api-security-bola-rbac-mass-assignment.svg)

> [!NOTE]
> **How to read status labels:**
> - **Runnable in Demo:** Endpoint and automated test exist in `02-playwright/example-repo` or `06-service-to-service` (with explicit boundaries vs. production).
> - **Designed (Needs Real Env/Contract):** Risk, trigger, and independent oracle are defined; requires a real system/SLO to lock expectations before running.

Start with the [Checkout Casebook](casebook.md) if you want partitioning, boundary values, and decision tables first.

## Quick Overview of All 12 Scenarios

| # | Scenario | Risk Area | Demo Status |
| --- | --- | --- | --- |
| 1 | [Token rotates mid-checkout](#1-token-rotates-mid-checkout) | Auth & Session | Partial (`AUTH-LIFE-01`, `AUTH-LOGOUT-01`) |
| 2 | [Buyer swaps `orderId` in the URL](#2-buyer-swaps-orderid-in-the-url) | Security (OWASP API1 / BOLA) | Runnable (`AUTH-BOLA-01`, `AUTH-BOLA-02`) |
| 3 | [Buyer injects forged price and status](#3-buyer-injects-forged-price-and-status) | Security (Mass Assignment) | Runnable (`ORD-SEC-01`) |
| 4 | [Cache serves stale price after admin update](#4-cache-serves-stale-price-after-admin-update) | Consistency & Caching | Designed (no cache layer in demo) |
| 5 | [Rate limit must not lock out unrelated users](#5-rate-limit-must-not-lock-out-unrelated-users) | Resilience & Abuse | Designed (no rate limiter in demo) |
| 6 | [Image upload has valid MIME but corrupt bytes](#6-image-upload-has-valid-mime-but-corrupt-bytes) | Input Validation & Storage | Designed (upload not in demo) |
| 7 | [Order commits then Inventory rejects reservation](#7-order-commits-then-inventory-rejects-reservation) | Distributed Transaction / Saga | Designed (single-process demo) |
| 8 | [Provider times out after committing payment intent](#8-provider-times-out-after-committing-payment-intent) | Timeout & Recovery | Runnable in S2S Fault Mock (`FI-01`, `FI-07`) |
| 9 | [Two buyers race for the last units in stock](#9-two-buyers-race-for-the-last-units-in-stock) | Concurrency / Oversell | Partial (`INV-RACE-01`, `ORD-IDEM-RACE-01` single process) |
| 10 | [Catalog mutates between page 1 and page 2](#10-catalog-mutates-between-page-1-and-page-2) | Pagination & Consistency | Partial (`CAT-PAGE-01`, `CAT-PAGE-02`) |
| 11 | [Provider breaks contract without notifying consumer](#11-provider-breaks-contract-without-notifying-consumer) | Contract Testing | Runnable in S2S Lab (`CT-01..CT-03`) |
| 12 | [CI regression turns green while leaving dirty test data](#12-ci-regression-turns-green-while-leaving-dirty-test-data) | Test Isolation & CI Hygiene | Partial (cleanup verifies restored stock) |

---

## 1. Token rotates mid-checkout

- **Scenario:** Buyer leaves the cart open; the access token expires right when they click Checkout.
- **Setup:** Short-lived token via a clock fixture; cart owned by `U-101`.
- **Trigger:** Call checkout with expired token → call `POST /auth/refresh` → retry checkout.
- **Oracle:** Expired token returns `401`; refresh issues a new pair; reusing the old refresh token returns `401`; strictly 1 order is created and owned by `U-101`.
- **Open questions:** Did the first request reach the server before `401`? Does the refresh token have its own expiry/revocation policy?
- **Demo coverage:** Token rotation and logout revocation are automated (`AUTH-LIFE-01`, `AUTH-LOGOUT-01`); clock-based expiry is not mocked.

## 2. Buyer swaps `orderId` in the URL

- **Scenario:** `U-102` guesses `U-101`'s order ID ([OWASP API1 — BOLA](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/)).
- **Trigger:** `U-102` calls `GET /orders/{id}` and `POST /orders/{id}/cancel`.
- **Oracle:** Demo returns `404` to hide resource existence, leaks no price/status, and leaves the order intact; **owner `U-101` reads back the order** to prove it is still `PENDING_PAYMENT` and cancellable.
- **False-green trap:** Asserting `404` without reading back as the owner. Sharing the `buyer` role still violates object-level authorization.
- **Demo coverage:** Fully automated in `AUTH-BOLA-01` and `AUTH-BOLA-02`.

## 3. Buyer injects forged price and status

- **Scenario:** `POST /orders` payload includes `totalAmount: 1`, `status: "PAID"`, `owner: "U-102"` (Mass Assignment / OWASP API3).
- **Oracle:** Server computes total from catalog + cart and ignores or rejects sensitive fields; read-back proves `totalAmount = 240,000`, `status = PENDING_PAYMENT`, `owner = U-101`.
- **Contract question:** Should unknown fields return `422` or be silently stripped? Either is valid once agreed in the spec — never invent expectations.
- **Demo coverage:** Demo strips extra fields; `ORD-SEC-01` verifies price, owner, and status stay intact on read-back.

## 4. Cache serves stale price after admin update

- **Scenario:** Admin updates the red shirt from `120,000 → 130,000 VND`; `GET /products` still returns cached data — which price does checkout charge?
- **Setup:** Configured cache TTL/version with isolated test data.
- **Trigger:** Read catalog → `PATCH /products/{id}` → re-read catalog/detail → create order.
- **Oracle:** Invalidation/ETag/TTL matches contract; checkout honors the documented price-lock rule; cache never leaks across users.
- **Demo coverage:** Demo has no cache layer, so `PATCH` + read-back does not validate caching behavior.

## 5. Rate limit must not lock out unrelated users

- **Scenario:** A bot hammers `POST /auth/login`; legitimate buyer `U-102` must still be able to check out.
- **Setup:** Agreed thresholds, window length, partition key (IP / user / endpoint), and isolated environment.
- **Trigger:** Send requests just below, at, and above limit; switch identity; wait for window reset.
- **Oracle:** `429` plus `Retry-After` if contracted; zero side effects for blocked calls; unrelated identities unaffected.
- **Pitfall:** Avoid naive loops that ignore window boundaries or key partitioning. Demo has no rate limiter (`OPEN QUESTION`).

## 6. Image upload has valid MIME but corrupt bytes

- **Scenario:** Client sends `Content-Type: image/png` with non-PNG or truncated bytes.
- **Setup:** Admin test account and isolated sandbox storage.
- **Boundaries:** 0-byte file; valid JPEG/PNG; exact `5 MiB`; `5 MiB + 1 byte`; spoofed MIME/extension; path traversal filename `../avatar.png`; truncated corrupt image.
- **Oracle:** Validate magic bytes/real decode, true byte size, admin auth, storage metadata, and safe read-back URL; rejected files leave zero orphan objects in storage.
- **Demo coverage:** `POST /products/{id}/images` is in the 20-endpoint design but not implemented on the demo server.

## 7. Order commits then Inventory rejects reservation

- **Scenario:** Order Service commits a row to its DB, then Inventory Service returns `5xx`.
- **Fault injection:** Fake Inventory returns `5xx` at two distinct points — **before write** and **after write** — as separate test cases.
- **Oracle:** Order never reaches `PAID`; final order and reservation states reconcile; retries/compensations are idempotent; alerts and audit traces exist.
- **Key distinction:** Single-DB transactions can roll back; cross-service workflows require **compensation / sagas**. Demo deducts stock in one process and cannot prove this case.

## 8. Provider times out after committing payment intent

- **Scenario:** MiniShop calls Wallet ABC; the wallet commits `paymentId` but the HTTP response stalls/drops over the network.
- **Trigger:** Inject post-commit delay (`timeout_after_commit`) or concurrent double-submit (`in_flight_delay` + `Promise.all`), then trigger recovery.
- **Oracle:** MiniShop queries `GET /payments/intents/{idempotencyKey}` before retrying or locks in-flight duplicates (`409 idempotency_in_flight`); Wallet ABC commits strictly 1 intent with zero double-charge.
- **Demo coverage:** Automated in the Service-to-Service Fault Injection Lab (`FI-01`, `FI-02`, `FI-07`). See [Part 6](../06-service-to-service/README.md).

## 9. Two buyers race for the last units in stock

- **Scenario:** Stock is 2; `U-101` and `U-102` both check out `quantity = 2` at the same instant.
- **Trigger:** Synchronize both requests via a barrier across multiple instances and repeat over statistically meaningful runs.
- **Oracle:** Total reserved/sold never exceeds 2; one gets `201` and one gets `409`; zero orphan orders; final stock is `0`.
- **Demo coverage:** `INV-RACE-01` and `ORD-IDEM-RACE-01` use `Promise.all` on a single Node process — proving demo invariants, **not** multi-instance database locking.

## 10. Catalog mutates between page 1 and page 2

- **Scenario:** Client reads page 1, admin inserts a new product, client reads page 2; offset pagination may duplicate or skip items.
- **Trigger:** Record page 1 IDs → insert new product → fetch page 2.
- **Oracle:** If the contract guarantees cursor/snapshot stability, duplicates/skips are bugs; if offset pagination is explicitly documented, record the consistency trade-off rather than filing an invalid bug.
- **Static dataset:** Still test `pageSize = 0 / 1 / 50 / 51`, stable `id` ordering, `total`, and empty pages (`CAT-PAGE-01`, `CAT-PAGE-02`).

## 11. Provider breaks contract without notifying consumer

- **Scenario:** Wallet ABC changes `amount` from integer to string or removes `paymentId`.
- **Oracle:** Consumer/provider contract diff catches breaking changes before deploy while allowing backward-compatible additive fields so tests stay resilient.
- **Demo coverage:** Automated in `06-service-to-service/contract-diff.mjs` (`CT-01..CT-03`). Live sandbox verification is still needed for signing, money movement, and reconciliation. See [OpenAPI](https://spec.openapis.org/oas/latest.html) and [Pact](https://docs.pact.io/).

## 12. CI regression turns green while leaving dirty test data

- **Scenario:** `ORD-02` passes but cancel/cleanup fails; the next run starts with stock `0` instead of `2` and cascades into unrelated failures.
- **Oracle:** Treat cleanup verification as part of the test verdict, not an afterthought; log remaining IDs and ownership.
- **CI hygiene:** Use isolated test data/tenants; remember `--bail` stops early and can skip Cleanup folders, so pair it with teardown hooks or sweeper jobs.
- **Performance boundary:** Measure `p95`/`p99` and error rates with dedicated load tooling (e.g., k6) against agreed SLOs; green Playwright/Newman smoke runs never prove load capacity.

---

> [!TIP]
> **How to apply these 12 scenarios:** Filter by endpoint risk → attach expected sources → design fault triggers and independent oracles → then decide manual vs. automated. Keep cases lacking environment/access as `PROPOSED / BLOCKED` rather than counting them toward verified coverage.

**Primary references:** [ISTQB CTFL v4.0.1](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) · [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/).

---

[← MiniShop Casebook](casebook.md) · [🏠 Home](../README.md) · [Next: QA Templates →](templates.md)
