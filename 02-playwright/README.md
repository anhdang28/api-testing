# 2. Playwright API Automation: Turning Suspicion into Oracle-Backed Tests

![Idempotency Key, 409 Conflict and Stock Concurrency Map](../assets/map-02-idempotency-concurrency-and-double-order.svg)

## Story

Two `201` responses returning the same `orderId` look reassuring at first glance. Yet if the backend silently inserts a duplicate shadow order, a test that only compares HTTP responses still turns green. That is why case [ORD-02](../01-api-testing/casebook.md) verifies three independent layers: the response body, **admin audit count by cart**, and remaining inventory. All tests are implemented with Playwright in the [runnable example repo](example-repo/README.md).

## Choosing the Test Layer Before Writing Code

| Layer | MiniShop Question | Environment, Speed & Limitations |
| --- | --- | --- |
| Component / Service | Does Order Service reject a reused key with a different payload? | Fast, fake dependencies; does not prove a real wallet works |
| API Integration | Are cart → order → inventory transitions consistent? | Runs against MiniShop demo; requires state reset and side-effect oracles |
| API E2E Sandbox | Does Order → Wallet ABC → webhook → ledger reconcile? | Close to production behavior; slower, depends on sandbox & cross-team contract |
| Load / Chaos | Does checkout survive peak load and provider timeouts? | Requires dedicated tooling and environment; never extrapolate from one Playwright test |

Playwright provides `APIRequestContext` for HTTP calls along with assertions, fixtures, reporting, and CI ergonomics. The `request` fixture used here never launches a browser. When combining UI and API tests, verify which browser context or cookie jar is shared. See [Playwright API testing docs](https://playwright.dev/docs/api-testing).

## What Is Inside the Example Repo?

```text
example-repo/
├── demo-server.mjs                 # In-memory MiniShop fixture for learning/testing
├── demo-server.contract.test.mjs   # 5 Node contract smoke tests, no localhost port needed
├── package.json                    # Pinned Playwright & TypeScript versions
├── package-lock.json               # Lockfile for deterministic npm ci runs
├── playwright.config.ts            # baseURL, webServer, workers=1
├── tsconfig.json                   # strict typecheck, noEmit
├── verification.md                 # Local execution evidence log
└── tests/
    ├── support.ts                  # login, demo reset, cart setup helpers
    ├── auth.spec.ts                # token rotation, logout revocation, BOLA read & cancel
    ├── orders.spec.ts              # retry, 409 conflict, stock boundary, mass assignment, cleanup
    ├── products.spec.ts            # paging, 404, buyer RBAC rejection + 404 read-back
    ├── concurrency.spec.ts         # two buyers racing last stock + single buyer concurrent Promise.all same-key retry
    └── webhook.spec.ts             # HMAC signature, replay window, mismatch, duplicate, PAID cancel guard
```

**Quick run:** `cd 02-playwright/example-repo && npm ci --ignore-scripts && npm run typecheck && npm run test:demo`. Playwright automatically launches the demo server on `127.0.0.1:3000`, resets state before each test, runs **15 API tests over HTTP**, and shuts the server down. In restricted environments where binding localhost is blocked, `npm run test:fixture` still verifies 5 core scenarios directly against the request handler. See the full case inventory in [example-repo/README.md](example-repo/README.md).

### QA Decisions Reflected in the Code

1. **Independent Oracles:** `orders.spec.ts` queries `/qa/orders?cartId` as an admin to count orders rather than merely comparing two buyer responses. That helper endpoint exists only in the demo; real systems require an authorized audit API or read-only database query.
2. **Data Isolation:** Fresh UUID keys and new carts per test; demo state resets via `/qa/reset` with `workers=1`. Never expose a reset endpoint like this in production.
3. **Negative Tests with Side-Effect Checks:** A buyer calling `POST /products` receives `403`, followed by `GET /products/P-HACK` asserting `404`; a standalone `403` is not sufficient proof.
4. **Object-Level & Property-Level Security:** `U-102` cannot read or cancel `U-101`'s order (`404` plus owner read-back proving status stayed `PENDING_PAYMENT`); submitting `totalAmount: 1, status: 'PAID', owner: 'U-102'` in checkout cannot overwrite server-computed fields (`ORD-SEC-01`).
5. **Async Callbacks & State Transitions with Proof:** `webhook.spec.ts` tests invalid signature, expired timestamp, mismatched amount, valid `PAID`, duplicate event, payload tampering with the same `eventId`, and attempting to cancel a `PAID` order (`409` with stock remaining `0`), verifying the admin payment ledger has strictly 1 row. It uses a public demo secret, never a real provider secret.
6. **Cleanup & Boundaries:** Pending orders are cancelled in `finally` with inventory restoration verified. If the initial checkout response drops before `orderId` is parsed, cleanup requires lookup by cart/key or a scheduled sandbox sweeper; see [Part 6](../06-service-to-service/README.md) for post-commit timeout fault injection.

**Open business question:** Does the frontend reuse the exact same `Idempotency-Key` when a buyer double-clicks checkout? If the client generates a fresh key each click, the demo can create two orders from the same cart while stock remains. The current contract only guarantees idempotency for **same-key** retries; [ORD-07](../01-api-testing/casebook.md) intentionally leaves that product/client decision open rather than faking a PASS.

### What the Demo Suite Does Not Prove

The in-memory server handles requests inside a single Node.js process. `Promise.all` concurrency tests (`INV-RACE-01` and `ORD-IDEM-RACE-01`) verify invariants on the demo, **not** distributed locking or database transaction isolation across multiple production instances. The demo also omits file uploads, caching, rate limits, circuit breakers, live payment providers, and load testing. Those are designed in the [casebook](../01-api-testing/casebook.md) and [Service-to-Service lab](../06-service-to-service/README.md) and require real environments/contracts to validate fully.

## Reviewing Test Automation Like Production Code

| Reviewer Question | Counterexample Test |
| --- | --- |
| If the server creates 2 orders but returns the same ID, does the test fail? | Comparing `orderId` alone misses it; the admin audit count catches it. |
| If `403` is returned yet the product is still inserted, does the test fail? | A follow-up `GET` read-back catches it. |
| If a duplicate webhook writes 2 ledger rows, does the test fail? | The payment ledger count catches it. |
| If a test fails mid-way, is test data cleaned up? | `finally` cleans up when `orderId` is known; lost-ID gaps are documented explicitly. |
| Where do expected results come from? | The MiniShop simulated contract; case IDs and sources live in Part 1. |

**Sources:** [Playwright API testing](https://playwright.dev/docs/api-testing) · [Playwright test configuration](https://playwright.dev/docs/test-configuration) · [GitHub Actions Node.js](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs).

---

[← Part 1: API Testing Fundamentals](../01-api-testing/README.md) · [🏠 Home](../README.md) · [View Example Repo →](example-repo/README.md) · [Part 3: API Testing with AI →](../03-ai/README.md)
