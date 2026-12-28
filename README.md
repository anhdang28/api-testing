# API Testing — MiniShop Lab

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-API_Testing-2EAD33?logo=playwright&logoColor=white)
![Postman](https://img.shields.io/badge/Postman_%26_Newman-v2.1-FF6C37?logo=postman&logoColor=white)
![Visual Maps](https://img.shields.io/badge/Visual_Maps-Hero_%2B_5_SVG_Maps-7c3aed)
![GitHub Actions](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)

![API Testing, Idempotency, Contract Verification, HMAC Webhooks and Fault Injection Banner](./assets/hero-api-testing-banner.jpg)

> 🌐 **Language:** **English** (`main` branch) · [Tiếng Việt (`vi` branch)](https://github.com/anhdang28/api-testing/tree/vi)

> **A `201 Created` response can still hide a critical bug.**  
> This repository brings together API testing fundamentals, risk-based test design, and runnable automation code through the simulated **MiniShop ↔ Wallet ABC** flow — moving from high-risk business failures (duplicate orders on retry, wrong inventory deductions, BOLA authorization leaks, late/duplicate webhooks) to **Playwright**, **Postman**, **Newman**, **CI/CD**, and **disciplined AI-assisted testing**.

> [!NOTE]
> **Scope transparency:** MiniShop and Wallet ABC are simulated (in-memory educational fixtures) designed for learning, knowledge sharing, and demonstrating QA engineering rigor — never real company data or production systems.

---

## Architecture & Visual Maps

![API Testing Beyond 201 Created Mindset and 6-Part Roadmap](./assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)

| Visual Map (`assets/`) | Scope | Featured In |
| :--- | :--- | :--- |
| **[map-01-api-testing-roadmap-and-oracle-mindset.svg](./assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)** | Preventing false greens with **3 Independent Oracle layers**, 6-part roadmap & 4 automated suites | [Part 1: API Testing Fundamentals](./01-api-testing/README.md) |
| **[map-02-idempotency-concurrency-and-double-order.svg](./assets/map-02-idempotency-concurrency-and-double-order.svg)** | Anatomy of **Safe Retry (`201`)**, **Key Reuse with Different Payload (`409`)**, **Concurrent Same-Key (`Promise.all`)**, and **Stock Race (`[201, 409]`)** | [Part 2: Playwright API](./02-playwright/README.md) |
| **[map-03-api-security-bola-rbac-mass-assignment.svg](./assets/map-03-api-security-bola-rbac-mass-assignment.svg)** | 4 API security layers (**BOLA/IDOR**, **RBAC**, **Mass Assignment**, **Logout Revocation**) backed by read-back `404` proof | [12 Advanced Scenarios](./01-api-testing/advanced-scenarios.md) |
| **[map-04-postman-newman-playwright-ci-pipeline.svg](./assets/map-04-postman-newman-playwright-ci-pipeline.svg)** | **6-folder / 17-request Postman** flow, **4 tools on 1 contract**, and Fail-Fast CI pipeline | [Part 4: Postman](./04-postman/README.md) |
| **[map-05-service-to-service-contract-diff-and-faults.svg](./assets/map-05-service-to-service-contract-diff-and-faults.svg)** | **OpenAPI 3.1 Contract Diff** (5 Breaking Change classes), **HMAC Webhooks**, and **Fault Injection (`timeout_after_commit`, `502`, `in_flight_delay`, `FI-01..07`)** | [Part 6: Service-to-Service](./06-service-to-service/README.md) |

---

## Core Business Problem

A buyer adds 2× `SKU-RED` shirts (available stock = 2, unit price 120,000 VND) to their cart and clicks **Checkout**. The browser stalls and times out, so they click again. If a test suite only asserts HTTP `201 Created`, it can turn **falsely green** while the backend silently creates 2 orders, reserves inventory incorrectly, or records 2 wallet charges.

```mermaid
flowchart LR
    Buyer["Buyer / Admin"] -->|REST API + JWT| MiniShop["MiniShop API\n(Auth · Catalog · Cart · Order)"]
    MiniShop -->|Reserve / Release| Inventory["Inventory\n(Stock = 2)"]
    MiniShop -->|POST /payments/intents| Wallet["Wallet ABC\n(External Service)"]
    Wallet -->|POST /webhooks/wallet-abc HMAC-SHA256| MiniShop
    MiniShop -->|Independent Oracle| Audit["Audit & Ledger\n(/qa/orders · /qa/payments)"]
```

---

## Learning Path (6 Parts)

| Part | Core Focus | Docs & Hands-On Code |
| --- | --- | --- |
| **[1. API Testing Fundamentals](01-api-testing/README.md)** | Contract analysis, test design techniques (ISTQB), API security (OWASP API Top 10) & oracle selection | 20 endpoints, [Casebook](01-api-testing/casebook.md), [12 Advanced Scenarios](01-api-testing/advanced-scenarios.md), [Templates](01-api-testing/templates.md), [Tool Selection](01-api-testing/tools.md) |
| **[2. Playwright API Automation](02-playwright/README.md)** | Headless API automation: idempotency (sequential & concurrent), BOLA, RBAC, mass assignment, stock race & webhooks | [In-memory demo server](02-playwright/example-repo/README.md), 15 Playwright HTTP specs & 5 Node contract smoke tests |
| **[3. API Testing with AI](03-ai/README.md)** | Two-pass agent workflow (design → counterexample review) to prevent fake coverage and false greens | ROI model, Codex / Antigravity / Claude Code setup, [Review Playbook](03-ai/review-playbook.md), [Reusable Skill](03-ai/api-testing-skill/SKILL.md) |
| **[4. Postman](04-postman/README.md)** | Multi-step chained API flows, negative cases, and side-effect verification | [17-request Collection](04-postman/MiniShop.postman_collection.json), sample environment & fixture runner |
| **[5. Newman & CI](05-newman/README.md)** | Running v2.1 collections in CLI/CI, `--bail` trade-offs, exit codes, cleanup & report sanitization | Local/staging commands & [GitHub Actions workflow](.github/workflows/api-demo.yml) |
| **[6. Service-to-Service Integration](06-service-to-service/README.md)** | Testing service boundaries: exposed APIs, HMAC webhooks, OpenAPI contract diff & fault injection | [OpenAPI v1/v2 Contract Diff](06-service-to-service/contract-diff.mjs), [Wallet Fault Mock](06-service-to-service/fault-injection-mock.mjs) & 10 tests `CT-01..FI-07` |

---

## QA Engineering Highlights

- **Risk-Based & Contract-Driven Design:** Every expected result traces back to an explicit contract source, clearly separating `CONFIRMED`, `INFERRED`, and `OPEN QUESTION` instead of guessing from implementation behavior.
- **Anti-False-Green Independent Oracles:** Assertions never stop at HTTP status codes; every test verifies end state and side effects (counting orders via admin audit, reconciling inventory before/after, inspecting the payment ledger, and proving denied writes return `404` on read-back).
- **Real-World Risk Coverage (Functional + Security + Reliability):** Sequential and concurrent `Promise.all` `Idempotency-Key` retries, `409 idempotency_conflict` & `409 idempotency_in_flight` locks, `timeout_after_commit` query-before-retry recovery, BOLA/IDOR (`U-102` reading/cancelling `U-101`'s order), RBAC (`403`), Mass Assignment guards, token rotation/revocation, stock concurrency races, and HMAC-SHA256 webhook verification with replay windows.
- **Multi-Tool Verification Wired into CI:** One MiniShop contract verified simultaneously across **Node.js built-in test runner**, **Playwright API (`TypeScript strict`)**, **Postman Collection v2.1**, and **Newman CLI** inside a single [CI pipeline](.github/workflows/api-demo.yml).
- **Disciplined AI-Assisted QA:** Includes a reusable [Skill](03-ai/api-testing-skill/SKILL.md) and [Review Playbook](03-ai/review-playbook.md) applying a second adversarial pass to catch weak assertions, duplicate cases, and inflated coverage claims.

---

## Verified Local Results

See full environment details, commands, and explicit scope boundaries in [verification.md](02-playwright/example-repo/verification.md).

| Verification Target | Command | Result | Verified Scope |
| --- | --- | --- | --- |
| Node Contract Fixture | `npm run test:fixture` | **5/5 PASS** | Retry, webhook HMAC/duplicate, auth/BOLA, concurrency, invalid JSON |
| Service-to-Service Contract & Fault Lab | `node --test 06-service-to-service/service-to-service.test.mjs` | **10/10 PASS** | OpenAPI v1↔v2 breaking diff (`CT-01..CT-03`), `timeout_after_commit`, `502`, `in_flight_delay` concurrent `Promise.all` lock, duplicate/out-of-order/mismatch/auth webhooks (`FI-01..FI-07`) |
| Postman Fixture Runner | `node 04-postman/collection-fixture-runner.mjs` | **17/17 PASS** (44 checks) | Environment variables, chaining & assertion scripts (no HTTP) |
| TypeScript Strict Check | `npm run typecheck` | **0 errors** | All Playwright specs & config (`strict: true`) |
| Playwright API Suite (HTTP) | `npm run test:demo` | **15/15 PASS** | Auth/logout/BOLA, idempotency (sequential + concurrent `Promise.all`), boundary, mass assignment, stock race, webhook |
| Newman CLI Regression (HTTP) | `npx newman@6.2.3 run ...` | **17/17 PASS** (17 assertions) | All 6 folders against `http://127.0.0.1:3000` |

> [!IMPORTANT]
> The results above verify the **local in-memory demo server** and **Wallet ABC HTTP fault mock**. Production concerns such as multi-instance distributed database races, a live third-party wallet sandbox, load/SLO benchmarking, and remote CI runs are explicitly tracked outside the local demo scope.

---

## Quick Start

Requirement: **Node.js 22+** (recommended).

```bash
# 1. Run contract smoke tests without installing packages or binding a localhost port
npm run test:fixture --prefix 02-playwright/example-repo

# 2. Run the Service-to-Service Contract Diff & Fault Injection Mock Lab (10 tests)
node --test 06-service-to-service/service-to-service.test.mjs

# 3. Run the 17-request Postman collection directly against the in-memory handler (no Newman needed)
node 04-postman/collection-fixture-runner.mjs

# 4. Install dependencies and run Typecheck + 15 Playwright API tests over HTTP
cd 02-playwright/example-repo
npm ci --ignore-scripts
npm run typecheck
npm run test:demo
```

Run **Newman CLI** against the demo server (open 2 terminals from the repo root):

```bash
# Terminal 1: Start the MiniShop demo server at http://127.0.0.1:3000
npm run demo --prefix 02-playwright/example-repo

# Terminal 2: Execute the 17-request collection with Newman
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail --reporters cli
```

---

## Repository Structure

```text
api-testing/
├── .github/workflows/api-demo.yml        # CI pipeline: repo validator + fixture + S2S + typecheck + Playwright + Newman
├── assets/                               # 16:9 Hero Banner + 5 SVG Visual Maps (map-01..map-05)
├── scripts/validate-repo.mjs             # Automated validator: links, Mermaid, SVG hygiene, JSON & sanitization
├── 01-api-testing/                       # Theory, 20 endpoints, casebook, 12 scenarios, templates & tool guide
├── 02-playwright/
│   ├── README.md                         # Test layer strategy & automation code review
│   └── example-repo/                     # MiniShop demo server, 15 Playwright specs, verification log
├── 03-ai/
│   ├── README.md                         # ROI metrics, Codex / Antigravity / Claude Code setup
│   ├── review-playbook.md                # Two-pass agent review & anti-false-green checks
│   └── api-testing-skill/                # Reusable SKILL.md + common cases library
├── 04-postman/                           # Collection v2.1 (17 requests), sample environment & fixture runner
├── 05-newman/                            # Running Newman locally/staging/CI, --bail trade-offs & report safety
└── 06-service-to-service/                # MiniShop ↔ Wallet ABC integration: OpenAPI diff & fault injection lab
    ├── contracts/                        # OpenAPI 3.1 specs: v1 baseline, v2-compatible, v2-breaking
    ├── contract-diff.mjs                 # Breaking & additive change detector across two OpenAPI contracts
    ├── fault-injection-mock.mjs          # Wallet ABC fault mock + resilient MiniShop coordinator
    └── service-to-service.test.mjs       # 10 tests (CT-01..CT-03, FI-01..FI-07) using node:test
```

---

## Authoring Principles

- **Never guess expected results:** Every expectation traces back to the simulated contract in [Part 1](01-api-testing/README.md); unresolved rules are explicitly labeled `OPEN QUESTION`.
- **No fake coverage claims:** Clearly separate **designed cases**, **automated code**, and **executed runs with evidence**.
- **Data safety:** Never commit real tokens, real passwords, customer data, or internal URLs; all demo accounts use `.test` domains and public fixture-only secrets.

---

*Inspired in high-level structure by [api-testing-tutorial](https://github.com/hongbietcode/api-testing-tutorial) and rebuilt from the ground up with story-driven scenarios, independent oracles, and primary technical references (RFC 9110, ISTQB CTFL v4.0.1, OpenAPI, OWASP API Security Top 10:2023).*
