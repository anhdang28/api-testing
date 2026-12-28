# MiniShop Demo + Playwright API Tests

> [!NOTE]
> This is an **educational Node.js fixture**, not a production e-commerce backend. The demo server stores all state in memory and resets when the process restarts.

The demo server implements the core of the [20-endpoint flow](../../01-api-testing/README.md): auth/refresh/logout, product list/detail/admin writes, inventory read, cart, order/cancel, HMAC webhooks, and two demo-only audit endpoints (`/qa/orders`, `/qa/payments`). It **intentionally omits** image uploads, internal reservation APIs, real Wallet ABC payment intents, caching/rate limits, and refunds.

## Inventory of 15 Playwright API Test Cases

| Case ID | File | Scenario | Independent Oracle / Side Effect |
| --- | --- | --- | --- |
| `AUTH-LIFE-01` | [auth.spec.ts](tests/auth.spec.ts) | Refresh token rotates token pair | Previous access token and refresh token both return `401` |
| `AUTH-LOGOUT-01` | [auth.spec.ts](tests/auth.spec.ts) | Logout revokes active session | Calling `/inventory/SKU-RED` with revoked token returns `401` |
| `AUTH-BOLA-01` | [auth.spec.ts](tests/auth.spec.ts) | Buyer `U-102` reads `U-101`'s order | Returns `404`; `U-101` still reads `200` |
| `AUTH-BOLA-02` | [auth.spec.ts](tests/auth.spec.ts) | Buyer `U-102` attempts to cancel `U-101`'s order | Returns `404`; owner read-back confirms status remains `PENDING_PAYMENT` |
| `ORD-IDEM-01` | [orders.spec.ts](tests/orders.spec.ts) | Retry `POST /orders` with same key & payload | Same `orderId`, admin audit shows `1` order, stock decremented once, cleanup restores stock |
| `ORD-IDEM-02` | [orders.spec.ts](tests/orders.spec.ts) | Same `Idempotency-Key` with a different `cartId` | `409 idempotency_conflict`; second cart has `0` orders; stock untouched |
| `ORD-BOUND-01` | [orders.spec.ts](tests/orders.spec.ts) | Stock boundary: `quantity = 3` when stock `= 2` | `409 insufficient_stock`; `0` orders created; stock remains `2` |
| `ORD-SEC-01` | [orders.spec.ts](tests/orders.spec.ts) | Mass assignment: send `totalAmount: 1, status: PAID, owner: U-102` | Read-back confirms server kept `240,000 VND`, `PENDING_PAYMENT`, `owner: U-101` |
| `CAT-PAGE-01` | [products.spec.ts](tests/products.spec.ts) | Pagination boundary `pageSize = 51` (> 50) | `422 invalid_page_size` |
| `CAT-PAGE-02` | [products.spec.ts](tests/products.spec.ts) | Valid product list (`page=1&pageSize=2`) | Verifies `data`, `page`, `pageSize`, `total` metadata |
| `CAT-AUTH-01` | [products.spec.ts](tests/products.spec.ts) | Buyer calls `POST /products` (RBAC) | `403` + follow-up `GET /products/P-HACK` returns `404` |
| `CAT-NOTFOUND-01` | [products.spec.ts](tests/products.spec.ts) | Fetch non-existent product ID | `404 not_found` |
| `INV-RACE-01` | [concurrency.spec.ts](tests/concurrency.spec.ts) | Two buyers race for the last 2 units (`Promise.all`) | Strictly `[201, 409]`, admin audit `1` order, final stock `0` |
| `ORD-IDEM-RACE-01` | [concurrency.spec.ts](tests/concurrency.spec.ts) | Single buyer fires 2 simultaneous `POST /orders` with same `Idempotency-Key` (`Promise.all`) | Same `orderId`, admin audit `1` order, stock decremented once and restored to `2` on cancel |
| `PAY-WEBHOOK-03` | [webhook.spec.ts](tests/webhook.spec.ts) | Bad signature → expired timestamp → wrong amount → valid PAID → duplicate event → tampered payload → cancel PAID order | Order moves to `PAID`, strictly `1` ledger row, cancelling PAID returns `409` with stock still `0` |

In addition, [demo-server.contract.test.mjs](demo-server.contract.test.mjs) runs **5 contract smoke tests** via `node --test` (no npm install or localhost port required), including malformed JSON roots (`null`, `[]`, `{broken}`).

---

## Running Locally

```bash
cd 02-playwright/example-repo
npm ci --ignore-scripts
npm run typecheck
npm run test:demo
```

`test:demo` launches MiniShop at `127.0.0.1:3000`, executes all **15 Playwright API tests**, and stops the server. Tests log in via `/auth/login` using public fixture accounts: `buyer@example.test`, `other@example.test`, `admin@example.test` (shared password `demo-only-password` — demo only).

To run **Postman / Newman**, start the server in terminal 1 with `npm run demo`, then execute the collection per [Part 4](../../04-postman/README.md) or [Part 5](../../05-newman/README.md). Restart the demo server before each full run so stock resets to `2`. (`POST /qa/reset` exists strictly in the demo and must never be deployed to production.)

```bash
# Run 5 contract smoke tests without installing packages or opening a port:
npm run test:fixture
```

This invokes `handleRequest` directly via the Node.js built-in test runner; it does not replace Playwright HTTP runs or real network testing.

---

## Reusing This Test Harness Against a Real Staging Environment

```bash
export API_BASE_URL='https://staging.example.test'
export QA_BUYER_EMAIL='<buyer test>'
export QA_BUYER_PASSWORD='<secret from CI>'
export QA_OTHER_EMAIL='<other buyer>'
export QA_OTHER_PASSWORD='<secret from CI>'
export QA_ADMIN_EMAIL='<admin test>'
export QA_ADMIN_PASSWORD='<secret from CI>'
npm test
```

> [!WARNING]
> Before pointing this suite at a real staging environment:
> 1. Align expected statuses/fields with the real spec and **replace or remove** assertions calling `/qa/orders`, `/qa/payments`, and `/qa/reset` with authorized audit/read-only APIs.
> 2. `webhook.spec.ts` auto-skips outside demo mode until wired to a real sandbox signing fixture.
> 3. Use isolated test SKUs/stock and **never run write tests against production**.

---

## Demo Server Contract Summary

| Endpoint | Primary Expected | Side Effects / Notes |
| --- | --- | --- |
| `POST /auth/login` | `200`, `accessToken`, `refreshToken` | 15-minute access token; refresh rotates both tokens |
| `POST /auth/logout` | `200`, `{ loggedOut: true }` | Revokes current access token immediately |
| `GET /products?page=&pageSize=` | `200`, `data/page/pageSize/total` | `pageSize > 50` → `422 invalid_page_size` |
| `POST /carts`, `POST /carts/{id}/items` | `201`, `200` | Owner-scoped carts; `quantity` must be a positive integer |
| `POST /orders` | `201`, `PENDING_PAYMENT`, `240,000 VND` | Same key/body → same order; same key/different body → `409`; exceeding stock → `409` |
| `POST /orders/{id}/cancel` | `200` while pending | Restores stock; `PAID` orders return `409 invalid_order_state` |
| `POST /webhooks/wallet-abc` | HMAC-SHA256 over `timestamp + "." + rawBody` | Skew > 300s → `401`; valid event sets `PAID`; duplicates never multiply ledger rows |
| `GET /qa/orders`, `/qa/payments` | Admin only (`403` for buyers) | Demo audit oracles, not public APIs |

See real execution results in [verification.md](verification.md).

---

[← Part 2: Playwright API Automation](../README.md) · [🏠 Home](../../README.md) · [View Verification Log →](verification.md)
