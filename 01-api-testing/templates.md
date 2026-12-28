# 1.3. Templates: Enough Evidence for Anyone to Reproduce

## Scenario

A developer says: "It didn't create two orders on my machine." QA shares a screenshot missing the request ID, idempotency key, callback timestamp, and post-action order state. The bug stalls. Good templates ensure **another engineer can verify expectations, rebuild preconditions, and confirm the outcome**, not just fill boxes.

## Scaling Process by Team Size

| Context | Minimum Documentation | Review & Reporting |
| --- | --- | --- |
| Solo QA, small product | Compact test matrix in ticket + redacted request/response + crisp bug steps | QA & dev confirm expected results; manual smoke before release |
| 2–5 QAs, frequent releases | Case IDs, shared collection/test code, dedicated test env, per-build reports | Peer review on cases/PRs; CI runs critical APIs; daily failure triage |
| Multi-team / payment-critical services | Versioned contracts, requirement → case → run traceability, reconciliation, residual risk summary | Consumer/provider contract review; QA lead risk brief; release owner sign-off |

These tiers are **practical guidelines**, not rigid prescriptions.

## Manual Test Case Template

```markdown
ID: ORD-IDEM-01
Objective: Retrying order creation after timeout does not create a second order
Expected Source: MiniShop Contract, Idempotency-Key Rules v1
Risk / Priority: P0 — risk of double inventory hold / double-charge
Environment / Build: staging / <build>
Preconditions: U-101 has cart with 2x SKU-RED, isolated stock = 2; record cartId
Request 1: POST /orders, body {cartId}, Idempotency-Key = run-001
Request 2: Replay identical Request 1 with same key
Expected: identical orderId; total 240000 VND; 1 order, 1 reservation,
          zero duplicate payment intents; response matches contract
Actual: <fill after execution>
Evidence: <requestId, redacted response, independent GET/audit query>
Verdict: PASS / FAIL / BLOCKED / NOT RUN
Cleanup: <cancel pending order and verify stock restored>
```

On real projects, **never invent** `201`, `409`, or stock rules without spec confirmation. The sample above uses the simulated contract in [Part 1](README.md).

## Automation Test Case Template

Automation specs add code paths and explicit oracle descriptions:

```markdown
Case ID / Requirement: ORD-IDEM-01 / ORDER-R04
Test File + Title: tests/orders.spec.ts :: retry with same key creates one order
Setup: buyer token, isolated cart, test SKU with sufficient stock
Action: POST /orders twice with identical body and Idempotency-Key
Assertions: status/contract, identical orderId,
            stock decremented once; independent admin/DB read-only oracle
            confirming strictly 1 order (+ reservation check where available)
Teardown: cancel pending order, verify stock restored
Run: <CI job, commit, build, environment, timestamp>
Result: <PASS/FAIL/FLAKY/BLOCKED; evidence link>
```

Asserting only two `201` responses causes **false greens** if two orders are silently written. Hardcoding dynamic IDs or arbitrary response times causes **false reds**. Assert business invariants instead.

## Bug Report Template

```markdown
Title: Checkout retry with same Idempotency-Key creates two orders and two reservations
Environment / Build / Timezone: <staging, build, timestamp>
Severity / Priority: <business impact / fix urgency>
Expected Source: <confirmed spec or decision>
Preconditions: <test user, cartId, initial stock>
Steps: 1) create cart with 2x SKU-RED; 2) POST /orders with key K;
       3) replay identical payload + key K; 4) query orders/reservations
Expected: strictly 1 order, 1 reservation, identical orderId
Actual: <two orderIds, two reservations, amounts/statuses>
Evidence: <request IDs, redacted responses, logs, read-only DB output>
Reproducibility: <x/y runs; timing-sensitive?>
Impact / Workaround: <buyer and operations impact>
```

Separate **observations** from **hypotheses**. "Server idempotency logic is broken" is a hypothesis until verified in code or logs.

## Execution & Release Report Template

```markdown
Scope: MiniShop checkout API; spec v1; build <id>; staging <env>
Execution Window: <start–end, timezone>
Cases: 30 planned; 27 executed; 24 pass; 2 fail; 1 blocked; 3 not run
Requirement Coverage: <x/N confirmed requirements; list explicit gaps>
Defects: <ID, severity, status>
Evidence: <CI run / Newman report / trace / read-only DB check>
Residual Risks: <e.g., duplicate webhook blocked due to partner sandbox outage>
QA Recommendation: <ready / ready with risks / not ready / blocked + rationale>
Release Decision: <release owner decision — never infer solely from pass %>
```

The numbers above are **illustrative**, not execution results. A high pass rate alone never guarantees high-risk flows were protected.

### Real Evidence Report Example in This Repo

The [MiniShop Demo Verification Log](../02-playwright/example-repo/verification.md) records all 6 verified local suites (`npm run test:fixture` **5/5 PASS**, Service-to-Service lab **10/10 PASS**, Postman fixture runner **17/17 PASS**, TypeScript **0 errors**, Playwright HTTP **15/15 PASS**, and Newman HTTP **17/17 PASS**) alongside runtime versions, exact commands, and explicit out-of-scope boundaries (live Wallet ABC sandbox, multi-instance DB races, load SLOs, and remote CI runs). Never report `% coverage` without a confirmed requirement denominator.

**Methodology reference:** [ISTQB CTFL — Test Monitoring, Completion & Traceability](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf).

---

[← 12 Advanced Scenarios](advanced-scenarios.md) · [🏠 Home](../README.md) · [Next: Tool Selection →](tools.md)
