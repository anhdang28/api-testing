# 3. API Testing with AI: What Do 1,000 Green Cases Actually Mean?

## Story

In a hypothetical scenario, an AI agent reads the 20 endpoints in the MiniShop ↔ Wallet ABC flow and generates 1,000 test cases. The dashboard flashes 980 PASS. Yet not a single test replays `POST /orders` after a timeout or checks how many times the wallet charged the buyer. QA does not need another impressive vanity number; QA needs **risk-targeted cases, contract-sourced expectations, and independent state evidence**.

## 3.0. Measuring Impact on a Real Project

Take the [20-endpoint MiniShop ↔ Wallet ABC flow](../01-api-testing/README.md). The table below is an **illustrative ROI calculation model**, not production telemetry:

| Stage | Illustrative Calculation | Practical Meaning |
| --- | --- | --- |
| Candidate generation | 20 endpoints × avg. 50 angles = **1,000 proposals** | Review inventory only — not 1,000 validated test cases |
| Deduplicate / filter N/A | 1,000 − 280 = **720 distinct cases** | Merge cases sharing the same partition and oracle; log exclusion reasons |
| Risk-based regression | 300 high-value cases covering checkout/auth/payment | Never automate everything just to inflate ratios |
| Automation scope | 180 stable cases with deterministic setup and oracles | Remaining 120 stay planned manual/exploratory checks |
| Manual baseline | 300 × 4 min = **1,200 min = 20 hrs/run** | Must be measured on real runs before citing as results |
| Post-automation | 20 min CI + 70 min triage + 120 × 4 min manual = **570 min = 9.5 hrs/run** | Estimated savings: **10.5 hrs/run (52.5%)** |

If building the suite takes 60 hours and maintenance takes 4 hours/month across 4 regressions/month, net monthly savings equal `4 × 10.5 − 4 = 38 hrs/month` (~1.6 months payback). This formula only holds when manual execution time, triage overhead, flakiness, and maintenance are measured honestly.

**Metrics to track together:** high-risk requirements backed by recent verified runs; pre-release regressions caught; time from code change to feedback; flaky/false-green rate; failure triage time; escaped production defects; maintenance cost. `PASS/total` alone never proves a new feature left existing flows intact.

> [!IMPORTANT]
> **Never mix coverage metrics:** Fix the denominator `N` of confirmed in-scope requirements first, then report three distinct traceability metrics:
> - `D/N` — Designed (complete case with expected source & oracle)
> - `A/N` — Automated (reviewed test code)
> - `V/N` — Verified (recent execution with real evidence)
>
> A requirement missing a high-risk edge case does not count as covered. 1,000 AI-proposed candidates are **inventory**, never `V/N`.

## 3.1. Working with Codex, Antigravity, and Claude Code

All three tools can read repositories, draft/refactor tests, and load reusable skills; exact behavior depends on versions, permissions, and environments.

| Tool | Compact QA Repo Setup | Best Fit When | What QA Must Control |
| --- | --- | --- | --- |
| **Codex** | Open `api-testing` in Codex/CLI; store persistent rules in `AGENTS.md`; supply spec, case IDs, and target env; register skills per your Codex version | Working directly with code, diffs, terminal runs, and PR reviews | Command/network permissions, data shared with the agent, diff and real run verification |
| **Google Antigravity** | Open the project; place workspace skills in `.agents/skills/<name>/SKILL.md`; scope tasks per case/flow and inspect artifacts/diffs | Managing agent tasks across editor, terminal, and browser in one workspace | Prevent write tests against shared environments; verify actual execution outputs |
| **Claude Code** | Open a terminal at repo root and run `claude`; place repo rules in `CLAUDE.md` or `AGENTS.md`; skills in `.claude/skills/<name>/SKILL.md` | Terminal-first workflows, iterative code review, and modular delegation | Repo context may miss unrecorded business rules; verify commands, secrets, and run evidence |

**One disciplined loop across all three tools:**

| Step | Codex | Antigravity | Claude Code |
| --- | --- | --- | --- |
| Prepare | Open `api-testing`, point agent to casebook + test code, load skill | Open workspace, copy skill to `.agents/skills/design-api-tests/` | Open terminal at root, copy skill to `.claude/skills/design-api-tests/`, run `claude` |
| Assign | Use the design prompt in [AI QA Lab](review-playbook.md) — request matrix only first | Same prompt; require matrix/diff review before running any write requests | Same prompt; require source→case→oracle mapping and open questions |
| Verify | QA locks expected values; implement 1–2 P0s, inspect diff, run fixture | Review artifact/diff; confirm target env before execution | Review diff/commands; run a separate adversarial review pass |
| Record | Log case ID, test path, command, run ID, residual gaps | Same evidence standard | Same evidence standard |

Interfaces and permissions vary, yet **QA output standards stay identical**: sourced expectations, oracle-backed code, and evidence-backed verdicts. If execution is blocked, record `NOT RUN`.

**Example prompt with crisp constraints:**

> Read the MiniShop contract for `POST /orders` and its `Idempotency-Key` rules. Separate confirmed facts, inferences, and open questions. Produce a test matrix with case ID, risk, expected source, and independent side-effect oracle. Do not edit code yet. Flag duplicates and missing oracles.

Only after QA locks the expectations should the agent write test code, execute against an approved environment, and report `file:line`, commands, results, and gaps. See the [AI Review Playbook](review-playbook.md) for the complete two-pass prompts.

**Setup references:** [Codex quickstart](https://learn.chatgpt.com/docs/quickstart) & [Codex skills](https://learn.chatgpt.com/docs/build-skills); [Antigravity skills](https://antigravity.google/docs/skills); [Claude Code overview](https://code.claude.com/docs/en/overview) & [skills](https://code.claude.com/docs/en/skills).

## 3.2. Building an Effective API Testing Skill

The reusable [`design-api-tests` skill](api-testing-skill/SKILL.md) turns a repeatable QA workflow into a structured procedure: read primary sources → filter cases by risk → bind expectations to sources → write tests on request → run and report evidence. The [common cases reference](api-testing-skill/references/common-cases.md) acts as a menu filtered by contract, never a blind multiplication template.

### Common Defects AI Introduces into Test Suites

| Failure Mode | MiniShop Symptom | How QA Catches It |
| --- | --- | --- |
| **False greens** | Asserts `status=201` without auditing orders or inventory | Ask: "If the backend creates 2 orders, does this test turn red?" |
| **Missed risks** | 1,000 tests yet zero post-commit timeouts or duplicate webhooks | Cross-check inventory against high-risk business flows |
| **Invented requirements** | Assumes `403` for every unauthorized call without checking policy | Bind every expectation to a spec/ticket; escalate unknowns as `OPEN QUESTION` |
| **Duplicate bloat** | 20 empty-string variants hitting the exact same validation branch | Merge by equivalence partition unless a variant tests a distinct risk |
| **Brittle assertions** | Hardcodes `orderId=123` or arbitrary `< 200ms` latency | Assert contract invariants, not dynamic IDs or local timings |
| **Loose assertions** | `status < 500` or "body has an id" | Assert exact status, schema, price, state, and side effects |
| **Secret leakage** | Commits environment files with live bearer tokens or customer logs | Use secret stores, review diffs, redact before sharing |
| **Rubber-stamp reviewer** | Second agent simply agrees with the first agent | Require concrete counterexamples showing how a bug slips past assertions |

### Two Distinct Review Passes

1. **QA Design Review:** verify expected sources, risks, partitions, duplicates, and open questions.
2. **Independent Counterexample Review:** read contract and test code cold, hypothesize concrete backend bugs ("server writes 2 orders yet returns the same ID"), and prove whether assertions catch them; check isolation, cleanup, secrets, and reporting honesty.

An AI reviewer never approves business logic on QA's behalf. Unexecuted code is `NOT RUN`, never an inferred PASS.

**Sources:** [OpenAI/Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Antigravity agent skills](https://antigravity.google/docs/skills) · [Claude Code skills](https://code.claude.com/docs/en/skills).

---

[← Part 2: Playwright API Automation](../02-playwright/README.md) · [🏠 Home](../README.md) · [Next: AI Review Playbook →](review-playbook.md) · [Part 4: Postman →](../04-postman/README.md)
