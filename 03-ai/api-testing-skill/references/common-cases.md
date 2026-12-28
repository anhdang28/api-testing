# Common API Case Ideas — Filter by Contract

This reference library guides the skill; it is **never a mandatory checklist to copy blindly onto every endpoint**. Every case entering a suite requires an expected source, a clear risk, and an observable oracle.

| API Archetype | Scenarios to Consider | Anti-False-Green Question |
| --- | --- | --- |
| GET detail | Valid ID, missing ID, malformed ID; other user (BOLA); caching | Does returned data belong to the right owner and version? |
| GET list | Empty list, first/last page, `pageSize` boundaries, filter + sort, cross-page duplicates | Are any items duplicated or skipped across pages or mutations? |
| POST create | Valid, missing/typed fields, boundaries, duplicate, retry, downstream failure | Was strictly one resource and side effect created? |
| PUT / PATCH | Allowed fields, forbidden fields (mass assignment), version conflict, state transition | Were unrelated fields left untouched? |
| DELETE / cancel | Existing vs. missing, repeated call, authorization, cleanup/compensation | Are child records or reservations left orphaned? |
| Auth / token | Missing/invalid/expired/revoked token, refresh rotation, RBAC/BOLA/property auth | Is any data leaked or old token accepted after logout? |
| Async / webhook | Pending → terminal, late/duplicate/out-of-order callbacks, bad HMAC, timeout | Do terminal state and ledger agree? |
| Upload | File type, true magic bytes, size boundaries, path traversal names, corrupt bytes, RBAC | Can the stored file be read safely with proper ownership? |
| Transaction / retry | Post-commit timeout, same vs. different idempotency key, concurrent `Promise.all` | Could funds or stock ever be deducted twice or half-rolled back? |

MiniShop example: `POST /orders` needs idempotency, concurrency, and inventory reconciliation; `GET /products` needs pagination/caching but not transaction rollback. Risk taxonomy references [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/); test design references [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf).
