# 1. API Testing Fundamentals: From One Duplicate Order to Oracle-Driven QA

![API Testing Beyond 201 Created Mindset and 6-Part Roadmap](../assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)

> **Quick navigation in Part 1:** [1.1 What Is an API & 20 Endpoints](#11-what-is-an-api-and-what-types-exist) · [1.2 Test Categories QA Must Consider](#12-test-categories-qa-must-consider-when-designing-api-tests) · [Detailed Casebook](casebook.md) · [12 Advanced Scenarios](advanced-scenarios.md) · [Templates](templates.md) · [Tool Selection](tools.md)

## Opening Story

At 09:00, buyer `U-101` adds two `SKU-RED` shirts to their cart. At 09:02, they click Checkout; the browser reports a timeout. They click again and end up with two order IDs. A QA engineer cannot stop at a UI screenshot: you must trace the order-creation request, the idempotency key, inventory reservation, wallet intent, webhook callback, and final persisted state.

That is why this section starts with **one concrete e-commerce flow** before naming testing concepts and techniques. Everything below is a **simulated contract for MiniShop**, not a real production system.

## 1.1. What Is an API and What Types Exist?

In this story, the web storefront is the **client** and MiniShop is the **server**. The client sends a request such as `POST /orders`; the server responds with a status code, headers, and body. An API is the contract defining which operations clients can invoke, what payloads they send, and what outcomes they receive. A `201 Created` status only confirms the HTTP response — QA still must verify the total amount, that strictly one order exists, and that inventory and payment records agree.

| Classification Lens | MiniShop Example | What QA Needs to Watch |
| --- | --- | --- |
| By caller | Storefront web/app calling MiniShop | Buyer/admin authorization, strict user data isolation |
| By service boundary | MiniShop calling Wallet ABC | Separate request/response contract, timeout, and retry rules |
| By call direction | MiniShop **exposes** a webhook for Wallet ABC | Sender authentication, replay/duplicate protection, fast durable ack |
| By interaction style | Sync: `GET /products`; Async: create intent → receive webhook | Never treat `202 Accepted` or `PENDING` as payment completion |
| By test objective | Functional, contract, security, performance, reliability | Each answers a different risk question; none replaces the others |

### Simulated Contract Used Across This Repository

- Buyer `U-101`, second buyer `U-102`, admin `U-900`.
- `SKU-RED` costs **120,000 VND** with initial stock **2** in an isolated test environment; shipping and promos are excluded for clarity. A cart of 2 shirts totals **240,000 VND**.
- `POST /orders` requires `cartId` and `Idempotency-Key`. Same key + same payload returns the same `orderId` without deducting stock twice; same key + different payload returns `409`.
- New orders start in `PENDING_PAYMENT`. Only an authenticated wallet callback reporting success transitions an order to `PAID`; failure/expiry leads to `PAYMENT_FAILED` or cancellation per agreed rules.
- `GET /products` supports `page` and `pageSize` up to 50, ordered by ascending `id`. `POST /products/{id}/images` accepts JPEG/PNG up to 5 MiB.
- These error codes and limits are **simulated demo decisions**, not universal rules for every API.
- Playwright/Postman checkout suites use a **demo fixture that holds callbacks** so orders remain `PENDING_PAYMENT` for inspection and cleanup. Inbound callbacks and outbound wallet faults are covered in the Service-to-Service section.

### 20 Endpoints Across the MiniShop ↔ Wallet ABC Flow

| # | Endpoint | Role in the Flow | Caller |
| --- | --- | --- | --- |
| 1 | `POST /auth/login` | Issue access/refresh tokens | Storefront → MiniShop |
| 2 | `POST /auth/refresh` | Rotate expired access token | Storefront → MiniShop |
| 3 | `POST /auth/logout` | Revoke active session/token | Storefront → MiniShop |
| 4 | `GET /products` | Catalog list, filter, paging, cache | Storefront → MiniShop |
| 5 | `GET /products/{id}` | Product detail | Storefront → MiniShop |
| 6 | `POST /products` | Create product | Admin → MiniShop |
| 7 | `PATCH /products/{id}` | Update price/metadata | Admin → MiniShop |
| 8 | `POST /products/{id}/images` | Upload product image | Admin → MiniShop |
| 9 | `GET /inventory/{sku}` | Read available stock | Storefront/Admin → MiniShop |
| 10 | `POST /inventory/reservations` | Reserve stock for an order | Order Service → Inventory Service |
| 11 | `DELETE /inventory/reservations/{id}` | Release stock on cancel/failure | Order Service → Inventory Service |
| 12 | `POST /carts` | Create shopping cart | Buyer → MiniShop |
| 13 | `POST /carts/{id}/items` | Add SKU to cart | Buyer → MiniShop |
| 14 | `GET /carts/{id}` | Read cart and computed total | Buyer → MiniShop |
| 15 | `DELETE /carts/{id}/items/{sku}` | Remove SKU from cart | Buyer → MiniShop |
| 16 | `POST /orders` | Checkout cart, create order, guard retries | Buyer → MiniShop |
| 17 | `GET /orders/{id}` | Read order status | Buyer/Admin → MiniShop |
| 18 | `POST /orders/{id}/cancel` | Cancel unpaid order | Buyer → MiniShop |
| 19 | `POST /payments/intents` | Request wallet payment intent | MiniShop → Wallet ABC |
| 20 | `POST /webhooks/wallet-abc` | Deliver payment result callback | Wallet ABC → MiniShop |

Endpoints #19 and #20 belong to **two different systems** even though they participate in one business flow. [Part 6 (Service-to-Service)](../06-service-to-service/README.md) breaks down that boundary. Internal endpoints #10–11 are not necessarily public; their access rules must match real service architecture.

## 1.2. Test Categories QA Must Consider When Designing API Tests

A QA engineer never runs every category mechanically on every endpoint. You filter by **contract, risk, and API type**, documenting why irrelevant items are excluded. `GET /products` has no transaction rollback; `POST /orders` critically needs idempotency, concurrency, and cross-service reconciliation checks.

To turn topics into **concrete tests with steps, data, expected results, and oracles**, read the [MiniShop Casebook](casebook.md) and [12 Advanced Scenarios](advanced-scenarios.md). Each clearly labels what runs on the local demo versus what requires a real contract/environment.

| Category | MiniShop Test Focus | Evidence Required for a Valid Verdict |
| --- | --- | --- |
| Valid request | Buyer creates cart, adds 2× `SKU-RED` | Method, path, headers, body valid; response and read-back match |
| Input validation | Missing `sku`, string/null `quantity`, unknown fields, broken JSON | Spec-defined error code/field; zero side effects |
| Boundary values | Quantity `0/1/2/3` with stock `2`; image `5 MiB` vs `5 MiB + 1` | Boundaries derived from confirmed rules, never arbitrary guesses |
| Missing resource | `GET /products/{id}` with unknown ID; cancel non-existent order | `404` or contracted code; no leak of other records |
| Authentication | Missing, invalid, expired, revoked tokens; reused refresh token | `401` / rotation per contract; tokens redacted from logs |
| Function-level auth (RBAC) | Buyer calls `POST /products` | `403` and read-back confirms product was not created |
| Object-level auth (BOLA) | `U-102` reads or cancels `U-101`'s order | `403` or `404` per policy; zero state/price leakage |
| Property-level security | Buyer injects `totalAmount: 1` or `status: PAID` on checkout | Sensitive fields ignored or rejected; server computes price |
| Response / contract | `POST /orders` returns typed `orderId`, `status`, `totalAmount`; stable error codes | Validate schema **and** business values, not just HTTP status |
| Lists & pagination | Page 1/2, empty, tail, `pageSize=0/50/51`, combined filters | Zero duplicates/gaps across pages; stable ordering |
| Caching | Admin updates price while `GET /products` serves cached data | TTL/invalidation matches contract; zero cross-user private cache leaks |
| Asynchronous flow | Payment intent starts `PENDING`; webhook arrives later | Never mark `PAID` before a verified success event |
| Timeout & recovery | MiniShop times out calling Wallet ABC after wallet commits | Query status / reconcile before retrying; zero double-charges |
| Retry / idempotency | `POST /orders` & `POST /payments/intents` sequential and concurrent `Promise.all` retries; key reuse with different payload | Strictly 1 order/intent; `409` on payload mismatch or in-flight duplicate |
| Concurrency | Two buyers racing for the last 2 units | Total reserved/sold never exceeds 2; terminal state stays consistent |
| Transaction & rollback | Order saved but inventory reserve fails; payment fails | Zero `PAID` orders without stock; proven rollback or compensation |
| Data consistency | Cross-check cart, order, reservation, payment ledger | Matching `orderId`, amount, currency; zero orphan rows |
| Rate limiting | Burst login/checkout above configured threshold | `429` + `Retry-After` per contract; never blocks unrelated users |
| Performance | `GET /products` and checkout under target load | `p95`/`p99` and error rate against **agreed SLOs**, never arbitrary `200ms` |
| File / image upload | Valid JPEG/PNG, spoofed MIME, corrupt bytes, > 5 MiB, traversal name | Verify real magic bytes/decode and safe read-back; never trust headers alone |
| Multi-API reconciliation | Order `PAID` vs wallet failed; duplicate/out-of-order webhooks | Order/ledger/wallet agree; mismatch raises reconciliation alert |
| Post-test cleanup | Cancel pending orders, release stock, remove test fixtures | Compare before/after state; never clean up before capturing evidence |
| CI/CD regression | PR modifies checkout or pricing logic | Repeatable smoke/contract/critical suites with reproducible failure logs |

**Concrete Example — `ORD-IDEM-01`:** Create a cart with 2 shirts, send `POST /orders` with `Idempotency-Key: run-001`, receive `201`, then replay the **exact same payload and key**. Full-contract expectation: both responses return the same `orderId`, strictly 1 order, 1 reservation, total 240,000 VND, and zero duplicate wallet charges. The Playwright/Postman demo proves **1 order and single stock deduction** (including concurrent `Promise.all` in `ORD-IDEM-RACE-01`). The harder variant — **server commits before the first response is lost** — is proven via the Wallet ABC `timeout_after_commit` fault mock (`FI-01`) and `in_flight_delay` concurrent lock (`FI-07`) in [Part 6](../06-service-to-service/README.md).

This single case draws on three test design techniques: **equivalence partitioning** (new vs. existing key, identical vs. modified payload), **decision tables** (key × payload × prior request state), and **state transitions** (`PENDING_PAYMENT` → `PAID`/`FAILED`), following [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf). Note that application-level idempotency keys on `POST` are distinct from HTTP method idempotency defined in [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html).

## 1.3. Templates and Process Scaling by Team Size

See [Templates with MiniShop Examples](templates.md) covering manual cases, automation specs, bug reports, run reports, and release reports. A solo QA can keep lightweight matrices inside tickets; multi-QA teams need shared IDs, peer review, and traceability; multi-service organizations need versioned contracts and cross-team risk sign-off. Documentation scales with coordination risk, never page count.

## 1.4. Tool Selection

See the [Tool Selection Guide](tools.md). For MiniShop, Postman accelerates exploration and dev pairing; Playwright fits code-reviewed API regression in CI; Newman executes exported v2.1 collections; Pact/OpenAPI diffs guard cross-team boundaries; k6 validates load against SLOs. Pick tools by team stack, maintainability, environment isolation, and testing goal.

## Primary References

[RFC 9110 — HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html) · [ISTQB CTFL v4.0.1](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) · [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) · [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/).

---

[🏠 Home](../README.md) · [Next: MiniShop Casebook →](casebook.md) · [Part 2: Playwright API Automation →](../02-playwright/README.md)
