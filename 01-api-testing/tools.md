# 1.4. Choosing the Right API Testing Tool for the Problem

## Scenario

MiniShop has three distinct needs: QA needs to **explore** a new endpoint, the team needs **regression** on every PR, and ops needs to know whether checkout survives peak traffic. No single tool excels at all three.

| Tool | Best Fit When | Trade-Offs to Weigh | MiniShop Example |
| --- | --- | --- | --- |
| **curl / Lightweight HTTP client** | Single-request debugging, quick reproduction, header inspection | Lacks structured assertions and reporting at scale | Replaying an exact `POST /orders` request with a reused key |
| **Postman** | Manual QA or hybrid teams sharing collections, environments, and scripts | Large JSON diffs are harder to code-review; requires strict secret hygiene | Exploring cart → order → payment intent |
| **Newman** | Existing Postman Collection v2.1 suites running in CLI/CI | Does not support collection v3; verify format before adopting | Running checkout regression collection in GitHub Actions |
| **Postman CLI** | Modern Postman workflows and v3 collections in CI | Different auth/CLI ergonomics than Newman; review licensing/policy | Running newer v3 Postman collections |
| **Playwright API** | JS/TS teams wanting versioned code in Git, strict types, and optional UI pairing | Requires coding discipline, fixtures, and solid data cleanup | Verifying checkout retries, concurrency, and independent audit oracles |
| **REST Assured** | Java/JVM backend teams keeping tests close to service code | Adds JVM stack if team is not on Java | Testing Order Service inside a Java microservice repo |
| **pytest + HTTP client** | Python teams needing flexible fixtures and parametrization | Requires choosing HTTP client, schema validator, and reporter | Data-driven validation matrices |
| **Pact / OpenAPI Diff** | Two teams own consumer and provider and need early breaking-change alerts | Contracts never replace E2E auth, business rules, or sandbox payments | Catching MiniShop ↔ Wallet ABC schema breaks pre-deploy |
| **k6** | Measuring load, `p95`/`p99`, and error rates against SLOs | Never fire high load at shared environments without coordination | Simulating flash-sale traffic on `GET /products` and checkout |

### Scaling Tooling by Team Maturity

| Team Profile | Practical Starting Stack | When to Level Up |
| --- | --- | --- |
| 1–2 QAs, few APIs, no CI yet | Postman + compact collection + case/bug templates | Add CLI runner and Git-reviewed collections once regressions repeat |
| JS/TS team shipping continuously | Postman for exploration; Playwright API for CI regression | Add contract diff when splitting services; k6 once load SLOs exist |
| Java backend organization | REST Assured close to services; Postman for investigation | Add provider contract verification and per-service pipelines |
| Multi-service / payment-critical | Contract tests + fault injection + reconciliation + targeted load tests | Add correlation tracing, isolated environments, and risk-based gates |

This matrix reflects **practical trade-offs**, not a universal ranking. Decide based on stack alignment, environment access, test data setup, maintenance cost, CI integration, and team skills.

**Sources:** [Postman test scripts](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-scripts) · [Newman](https://learning.postman.com/docs/collections/using-newman-cli/installing-running-newman) · [Postman CLI vs Newman](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli) · [Playwright API](https://playwright.dev/docs/api-testing) · [REST Assured](https://rest-assured.io/docs/usage/) · [Pact](https://docs.pact.io/) · [k6](https://grafana.com/docs/k6/latest/testing-guides/api-load-testing/).

---

[← QA Templates](templates.md) · [🏠 Home](../README.md) · [Part 2: Playwright API Automation →](../02-playwright/README.md)
