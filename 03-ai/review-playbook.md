# AI QA Lab: Two-Pass Agent Workflow Without Fake Coverage

## Immediate Hands-On Exercise

Give the agent the [MiniShop contract](../01-api-testing/README.md) and [casebook](../01-api-testing/casebook.md), asking for a `POST /orders` test matrix. If it produces 50 differently named tests that all merely assert `201`, QA wasted review time without improving defect detection.

```mermaid
flowchart LR
    S["Contract & Risk\n(MiniShop Spec)"] --> A1["Pass 1: Design Agent\nMatrix + Gaps + Open Questions"]
    A1 --> QA1["QA Locks Expected\n& Merges Duplicates"]
    QA1 --> Impl["Write Test Code\nwith Independent Oracles"]
    Impl --> A2["Pass 2: Reviewer Agent\nFind False-Green Counterexamples"]
    A2 --> Run["Real Execution\n& Evidence / Verdict"]
```

## Pass 1 — Design Agent Drafts, QA Locks Expectations

Prompt usable in Codex, Antigravity, or Claude Code (adjust paths to match your workspace):

```text
Read 01-api-testing/README.md and 01-api-testing/casebook.md.
Design tests ONLY for POST /orders and its direct side effects.

Return a table: case ID | source rule | partition/decision/state | setup |
request | expected response | independent oracle | risk | automate? | gap.

Classify every assumption into 3 labels: CONFIRMED from demo contract, INFERRED, OPEN QUESTION.
Never invent status codes or limits outside the contract. Merge duplicates: two cases differing
only in sample values within the same partition and oracle need an explicit reason to keep both.
Do not edit code yet; do not report PASS.
```

QA reviews the draft with four checks:

1. **Source:** Which contract line specifies `409` on key reuse with a modified body? If none, mark `OPEN QUESTION`.
2. **Risk:** Are post-commit timeouts, concurrent `Promise.all` double-submits, duplicate webhooks, or cross-buyer BOLA reads missing? Ask whether double-clicking reuses the key or mints a fresh one (`ORD-07`).
3. **Oracle:** If the backend returns a clean `201` while inserting two orders, which assertion fails?
4. **Cost:** Do 10 `quantity` variants add signal beyond the confirmed equivalence partitions and boundaries?

## Pass 2 — Independent Reviewer Hunts for Counterexamples

Hand a fresh reviewer agent the **contract + matrix + code** cold:

```text
Review this suite as an adversary trying to sneak bugs past it.
For every P0/P1 test, describe one concrete backend bug where the test would still PASS;
identify the missing assertion/oracle and how to prove it.
Check for duplicates, unsourced expectations, shared-state collisions, failed cleanup,
and token/secret leaks in diffs/reports. Score 0–10 on risk coverage, bug-catching power,
repeatability, and reporting honesty.
Do not edit code; return path:line findings prioritized for QA decision.
```

**Example a strong reviewer must flag:**

```typescript
const first = await request.post('/orders', options);
const second = await request.post('/orders', options);
expect(first.status()).toBe(201);
expect(second.status()).toBe(201);
```

This passes even when the server silently writes **two orders**. The hardened implementation in [orders.spec.ts](../02-playwright/example-repo/tests/orders.spec.ts) compares `orderId`, audits `/qa/orders?cartId` as admin, checks inventory before/after, and cleans up — while [concurrency.spec.ts](../02-playwright/example-repo/tests/concurrency.spec.ts) and [service-to-service.test.mjs](../06-service-to-service/service-to-service.test.mjs) extend coverage to concurrent `Promise.all` same-key requests and `timeout_after_commit`.

## Filtering Common Cases Without Mechanical Duplication

| Endpoint | Applicable Common Cases | Excluded / Deferred & Why |
| --- | --- | --- |
| `GET /products` | Page boundaries, filter/sort, cache, 404 detail | No transaction rollback on read-only list |
| `POST /orders` | Auth, ownership, validation, idempotency, concurrency, timeout, consistency | Image upload irrelevant |
| `POST /webhooks/wallet-abc` | Signature, replay window, duplicate, out-of-order, mismatch, timeout | Buyer JWT is not how webhooks authenticate |
| `POST /products/{id}/images` | File type, size, real magic bytes, RBAC, storage | Not implemented in demo; design-only |

The [common cases library](api-testing-skill/references/common-cases.md) is a menu by API archetype. Every retained case must cover a **distinct risk, partition, or state transition**.

## Measuring AI by QA Time Saved and Defects Caught

Using the 20-endpoint / 1,000-candidate model from [Part 3](README.md), track a compact batch ledger:

| Column | How to Populate |
| --- | --- |
| `source_version`, `endpoint`, `risk` | Exact spec/ticket revision and business risk |
| `candidate_id`, `duplicate_of`, `decision` | Keep, merge, defer, or drop with rationale |
| `expected_source`, `oracle` | No source/oracle means not a confirmed case |
| `implementation`, `run_id`, `verdict` | Test path, build/env/timestamp, and real evidence |
| `review_minutes`, `execution_minutes`, `maintenance_minutes` | Measured effort vs. manual baseline |

Never measure QA productivity by **lines of AI-generated code**. Run periodic mutation checks: deliberately make the backend insert two orders, skip HMAC checks, or write two ledger rows — the corresponding tests must turn red.

## Public Repository Guardrails

- Feed agents only simulated contracts or approved public artifacts; never paste live tokens, internal URLs, customer emails, or real payment IDs.
- Read access never implies permission to run write tests against shared staging environments. Confirm environment and scope before running.
- Review diffs, new files, reports, and terminal logs before committing. `.gitignore` is a backstop, never a replacement for secret scanning and review.
- If execution cannot run due to environment or permission limits, record `NOT RUN` with the attempted command and reason.

## Tool References

Reusable skill: [SKILL.md](api-testing-skill/SKILL.md). Codex: [quickstart](https://learn.chatgpt.com/docs/quickstart), [skills](https://learn.chatgpt.com/docs/build-skills). Antigravity: [workspace skills](https://antigravity.google/docs/skills). Claude Code: [overview](https://code.claude.com/docs/en/overview), [skills](https://code.claude.com/docs/en/skills).

---

[← Part 3: API Testing with AI](README.md) · [🏠 Home](../README.md) · [View Reusable Skill →](api-testing-skill/SKILL.md) · [Part 4: Postman →](../04-postman/README.md)
