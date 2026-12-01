---
name: design-api-tests
description: Design risk-based API test cases from a supplied contract or ticket, and implement traceable tests when asked. Use for API case design or review; do not invent missing business rules.
---

# Design API tests from evidence

Use the user's API contract, ticket, examples and current tests as the test basis. If no expected-result source exists, stop at questions and proposed cases; do not label guesses as confirmed coverage.

1. Identify endpoint, roles, data/state, side effects, risks and explicit requirement IDs. Separate **confirmed**, **inferred** and **open question**.
2. Read [common cases](references/common-cases.md) only for endpoint types present. Pick applicable partitions, boundaries, decisions, state transitions and failure modes. Merge duplicate cases and name what each remaining case uniquely proves.
3. Produce a matrix: `case ID | source/requirement | risk | input/state | action | expected | evidence/oracle | automate/manual | gap`. Include request, response and post-condition where relevant.
4. If asked to implement, map each chosen case to a test file/title. Use isolated data and secrets from the approved environment; do not embed credentials or customer data. Do not weaken an assertion to make a run green.
5. Run only within the authorized environment and scope. Record the exact command, build, environment, PASS/FAIL/BLOCKED/NOT RUN, evidence and cleanup outcome. A drafted test or a response status alone is not verified business coverage.
6. Review high-risk cases with a second reader or reviewer agent when available: give it the source and code, ask for missed outcomes and false-green counterexamples. QA resolves ambiguous business expectations.

Return a concise case matrix and a gap list. For a run, include requirement-to-test-to-evidence links and residual risk. Never claim a percentage without an explicit, frozen denominator.
