# Verification Log — MiniShop Demo Execution Evidence

This log records **actual execution evidence** for every automated suite in the repository on a local environment, while cleanly separating **what has been proven** from **what sits outside demo scope**.

## Verification Environment

| Detail | Value |
| --- | --- |
| Run Date | 2026-12-28 (+07) |
| Operating System | macOS |
| Runtime | Node.js `v22+` / `v26.13.1` |
| Pinned Dependencies | `@playwright/test@1.65.1`, `typescript@5.9.3`, `@types/node@22.15.30`, `newman@6.2.3` |

## Execution Summary (6/6 Suites PASS)

| # | Suite | Command | Actual Result | Verified Scope |
| --- | --- | --- | --- | --- |
| 1 | **Node Contract Fixture** | `npm run test:fixture --prefix 02-playwright/example-repo` | **5/5 PASS**, 0 fail | Checkout retry/cleanup; webhook HMAC & duplicate; auth/BOLA/refresh; concurrent checkout; invalid JSON roots (`null`, `[]`, `{broken}`) |
| 2 | **Service-to-Service Contract & Fault Lab** | `node --test 06-service-to-service/service-to-service.test.mjs` | **10/10 PASS**, 0 fail | OpenAPI v1↔v2 breaking diff (`CT-01..CT-03`), `timeout_after_commit`, `http_502_once`, `in_flight_delay` concurrent `Promise.all` lock (`409 idempotency_in_flight`), duplicate/out-of-order/mismatch/auth webhooks (`FI-01..FI-07`) |
| 3 | **Postman Collection Fixture Runner** | `node 04-postman/collection-fixture-runner.mjs` | **17/17 requests**, **17 test blocks**, **44 matcher checks PASS** | All 17 required case IDs, environment variable chaining, and assertion scripts on the in-memory handler |
| 4 | **TypeScript Strict Typecheck** | `npm run typecheck --prefix 02-playwright/example-repo` | **0 errors** | `tsc --noEmit` with `strict: true` across `playwright.config.ts` and all `tests/*.ts` |
| 5 | **Playwright API Regression (HTTP)** | `npm run test:demo --prefix 02-playwright/example-repo` | **15/15 PASS**, 0 fail | Real HTTP traffic to `http://127.0.0.1:3000`: auth refresh/logout, BOLA read/cancel, idempotency retry/conflict/concurrent `Promise.all`, stock boundary, mass assignment, catalog paging/RBAC/404, stock race, webhook HMAC/replay/duplicate & PAID cancel guard |
| 6 | **Newman CLI Regression (HTTP)** | `npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json -e 04-postman/example.postman_environment.json --bail --reporters cli` | **17/17 requests**, **17/17 assertions**, **0 failed** | All 6 Postman v2.1 folders over real HTTP against `demo-server.mjs` (Auth → Catalog → Cart → Checkout/Audit → Cleanup → Negative) |

## Out of Local Demo Scope (Do Not Infer PASS)

> [!IMPORTANT]
> The 6/6 PASS results above verify the **in-memory MiniShop demo server** and **Wallet ABC HTTP fault mock**. Never infer from demo runs that the production concerns below are proven:

- **Remote GitHub Actions CI Runs:** [CI Workflow](../../.github/workflows/api-demo.yml) mirrors the verified local commands; remote CI status is only confirmed after pushing to GitHub.
- **Multi-Instance & Database Concurrency:** The demo runs in a single in-memory Node.js process; it does not prove database transaction isolation, distributed Redis/DB locking, or network partitions.
- **Live External Wallet Sandbox & Financial Reconciliation:** No real provider sandbox, asynchronous message queues, or scheduled production reconciliation jobs are connected.
- **Performance & Load (SLO):** Local response latencies (~1–12 ms) measure an in-memory handler and do not represent production `p95/p99` SLOs under load.

## Log Maintenance Rule

Whenever code changes or suites re-run on CI/staging, update this log with fresh evidence including commit SHA, runtime/package versions, exact commands, `pass/fail/skip` counts, and cleanup status. Never edit a verdict without running the tests.

---

[← MiniShop Example Repo](README.md) · [🏠 Home](../../README.md)
