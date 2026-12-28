# 5. Newman: API Regression in the Terminal and CI

## Scenario

A PR changes inventory deduction logic. QA already maintains a [17-request Postman collection](../04-postman/README.md): order creation, retry, admin audit count, stock verification, cleanup, and negative cases. Newman executes that exact JSON v2.1 collection in CI with reliable exit codes and per-request reporting. Newman does not invent oracles for you — assertion quality still depends on QA design. See [Newman docs](https://learning.postman.com/docs/collections/using-newman-cli/installing-running-newman).

## Running Against the MiniShop Demo

From the repository root, open two terminals:

```bash
# Terminal 1: public educational fixture, state resets on restart
cd 02-playwright/example-repo
npm run demo
```

```bash
# Terminal 2: from the api-testing root
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail --reporters cli
```

The demo environment contains **public fixture-only** credentials, `127.0.0.1:3000`, and starting stock `2`. Restart the server between full runs, and never commit exported environments containing live tokens.

**Verified local demo output (`newman@6.2.3`):**

```text
┌─────────────────────────┬─────────────────┬─────────────────┐
│                         │        executed │          failed │
├─────────────────────────┼─────────────────┼─────────────────┤
│              iterations │               1 │               0 │
│                requests │              17 │               0 │
│            test-scripts │              17 │               0 │
│      prerequest-scripts │               2 │               0 │
│              assertions │              17 │               0 │
└─────────────────────────┴─────────────────┴─────────────────┘
```

The [GitHub Actions CI workflow](../.github/workflows/api-demo.yml) executes 6 automated gates on every `push` / `pull_request`:
1. Repository validator (`scripts/validate-repo.mjs`: links, Mermaid, SVG hygiene, JSON & sanitization)
2. Pinned dependency install (`npm ci --ignore-scripts`) + Node contract fixture smoke (`5/5` tests, no HTTP)
3. Service-to-Service OpenAPI Contract Diff & Wallet Fault Injection Lab (`10/10` tests)
4. Postman collection fixture check (`17/17` requests, `44` matcher checks)
5. TypeScript strict typecheck (`tsc --noEmit`) + Playwright API regression (`15/15` HTTP tests)
6. Launch `demo-server.mjs`, poll `/health`, run Newman CLI (`17/17` HTTP requests with `--bail`), and cleanly stop the server via `trap EXIT`.

## Running Against a Real Staging Environment

The collection uses an admin account for `/qa/orders`; swap that request for your system's authorized audit or read-only oracle before targeting staging. Keep QA accounts and test SKUs isolated. Example CI command:

```bash
mkdir -p newman-out
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail \
  --env-var "base_url=$API_BASE_URL" \
  --env-var "buyer_email=$QA_BUYER_EMAIL" \
  --env-var "buyer_password=$QA_BUYER_PASSWORD" \
  --env-var "admin_email=$QA_ADMIN_EMAIL" \
  --env-var "admin_password=$QA_ADMIN_PASSWORD" \
  --reporters cli,json \
  --reporter-json-export newman-out/checkout.json
```

Pull all secrets from the CI secret store. Raw JSON reports can capture tokens, passwords, and payloads; `newman-out/` is gitignored. Redact artifacts before sharing. See [Newman CLI options](https://learning.postman.com/docs/collections/using-newman-cli/newman-options).

## Understanding `--bail`, Exit Codes, and Cleanup

| Signal | QA Action |
| --- | --- |
| Exit code `0` | Executed assertions passed; still verify total requests executed and scope before signing off. |
| Non-zero exit code | Classify as setup/network error, stale assertion, or real product bug; start at the first failing request. |
| `--bail` stops after order creation | Cleanup folder was skipped. Look up the order by cart/key/request ID, clean up sandbox state, and record evidence. |
| `ORD-AUDIT-01` fails | Inspect `orderId`, audit count, and stock; never weaken assertions to `>= 1` just to turn CI green. |
| `INV-02` fails | Check order cancellation logic and whether another concurrent run mutated shared stock. |

`--folder "04 Checkout"` is **not standalone**: it depends on tokens, `cart_id`, and `stock_before` from earlier folders. For fast PR smoke runs, create a self-contained folder with its own setup and cleanup. Never run parallel iterations against shared stock fixtures.

## When to Keep Newman vs. Switch Tools

Newman shines for established **v2.1** Postman collections. [Postman recommends Postman CLI for v3 collections](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli), so verify your export format first. When suites grow into complex fixtures, strict typing, parallel execution, and frequent PR code reviews, Playwright / pytest / REST Assured are easier to maintain. For load and SLO verification, use dedicated performance tools like k6; a green Newman run never proves throughput capacity.

---

[← Part 4: Postman](../04-postman/README.md) · [🏠 Home](../README.md) · [Part 6: Service-to-Service Integration →](../06-service-to-service/README.md)
