# 4. Postman: Chaining the Cart → Checkout → Audit Story

![4-Tool API Testing Comparison and GitHub Actions CI Pipeline Map](../assets/map-04-postman-newman-playwright-ci-pipeline.svg)

## Scenario

QA receives a ticket: *"Retrying checkout may create duplicate orders."* Firing a single isolated request is not enough — you must log in, inspect catalog & stock, create a cart, add items, check the total, create an order, replay the retry, **count orders as admin**, verify inventory, and clean up. The [MiniShop Collection](MiniShop.postman_collection.json) runs end-to-end against the [demo server](../02-playwright/example-repo/README.md).

> [!NOTE]
> MiniShop is a simulated educational API. This v2.1 collection is verified **17/17 requests** two ways: directly without HTTP via the [fixture runner](collection-fixture-runner.mjs) (**44 matcher checks PASS**) and over real HTTP with **Newman 6.2.3** against `demo-server.mjs` (**17/17 assertions PASS**). Expected values follow the [demo contract](../01-api-testing/README.md); always adapt to your real spec.

## Collection Architecture & Variable Chaining

```mermaid
flowchart LR
    F1["01 Auth\n(AUTH-01)"] -->|"access_token"| F2["02 Catalog\n(CAT-01, INV-01)"]
    F2 -->|"stock_before"| F3["03 Cart\n(CART-01..03)"]
    F3 -->|"cart_id"| F4["04 Checkout\n(ORD-01..03, INV-01B, AUTH-02, ORD-AUDIT-01)"]
    F4 -->|"order_id, idempotency_key, admin_token"| F5["05 Cleanup\n(ORD-04, INV-02)"]
    F5 --> F6["06 Negative Cases\n(CAT-PAGE-01, CAT-AUTH-01..02)"]
```

The collection organizes **17 requests across 6 folders** by business workflow rather than raw HTTP verb. `AUTH-01`'s pre-request script clears stale tokens/IDs from prior runs; `Idempotency-Key` is generated **once** before `ORD-01` and reused verbatim in `ORD-02`.

### Full Inventory of 17 Requests

| Folder | Case ID | Endpoint | Expected | Key Oracle / Verification |
| --- | --- | --- | --- | --- |
| `01 Auth` | `AUTH-01` | `POST /auth/login` | `200` | Returns valid `accessToken`, clears stale run variables first |
| `02 Catalog` | `CAT-01` | `GET /products?page=1&pageSize=2` | `200` | Validates pagination contract (`data`, `page`, `pageSize`) |
| `02 Catalog` | `INV-01` | `GET /inventory/{{sku}}` | `200` | Saves `stock_before` and confirms sufficient stock (`>= qty`) |
| `03 Cart` | `CART-01` | `POST /carts` | `201` | Creates cart, stores `cart_id` |
| `03 Cart` | `CART-02` | `POST /carts/{{cart_id}}/items` | `200` | Adds `2` units of `SKU-RED` |
| `03 Cart` | `CART-03` | `GET /carts/{{cart_id}}` | `200` | Reads cart back, verifies total `240,000 VND` |
| `04 Checkout` | `ORD-01` | `POST /orders` | `201` | Mints `idempotency_key`, checks `PENDING_PAYMENT` & `totalAmount`, saves `order_id` |
| `04 Checkout` | `ORD-02` | `POST /orders` (retry) | `201` | Replays identical key & payload, asserts **same `order_id`** |
| `04 Checkout` | `ORD-03` | `GET /orders/{{order_id}}` | `200` | Reads order back as buyer, confirms ID & total |
| `04 Checkout` | `INV-01B` | `GET /inventory/{{sku}}` | `200` | Confirms stock decremented **strictly once** (`stock_before - qty`) |
| `04 Checkout` | `AUTH-02` | `POST /auth/login` (admin) | `200` | Obtains `admin_token` for independent audit |
| `04 Checkout` | `ORD-AUDIT-01` | `GET /qa/orders?cartId={{cart_id}}` | `200` | Independent oracle: proves strictly **1 order** exists for the cart |
| `05 Cleanup` | `ORD-04` | `POST /orders/{{order_id}}/cancel` | `200` | Cancels `PENDING_PAYMENT` order |
| `05 Cleanup` | `INV-02` | `GET /inventory/{{sku}}` | `200` | Confirms stock restored to exact `stock_before` |
| `06 Negative` | `CAT-PAGE-01` | `GET /products?page=1&pageSize=51` | `422` | Rejects `pageSize > 50` with `invalid_page_size` |
| `06 Negative` | `CAT-AUTH-01` | `POST /products` (buyer token) | `403` | Blocks buyer from admin write (`forbidden`) |
| `06 Negative` | `CAT-AUTH-02` | `GET /products/P-FORBIDDEN` | `404` | Side-effect oracle: confirms product was not silently created |

## Environment Setup & Manual Execution

1. Import the [collection](MiniShop.postman_collection.json) and [sample environment](example.postman_environment.json) into Postman.
2. Against the local demo: start `npm run demo` inside `02-playwright/example-repo`; the sample environment uses public fixture credentials. Against real staging: override `base_url`, `buyer_email/password`, and `admin_email/password` locally as secret variables — never commit live secrets to Git. In CI, inject secrets via Newman's `--env-var` per [Part 5](../05-newman/README.md).
3. Run folders `01` through `06` in order. Restart the demo server between full runs so stock returns to `2`.
4. Inside `04 Checkout`, `ORD-AUDIT-01` calls `/qa/orders?cartId` as admin to prove **1 order** and `INV-01B` verifies stock dropped once. On real products, replace `/qa/orders` with an authorized audit/read-only oracle.
5. Run `05 Cleanup` after capturing evidence and verify stock returns to `stock_before`.

Postman runs JavaScript assertions in **Post-response** scripts and executes ordered multi-request flows via Collection Runner. See [Postman test scripts](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-scripts).

## Key Assertion Snippet

After creating an order, the collection validates contract fields rather than stopping at `201`:

```javascript
const order = pm.response.json();
pm.test('ORD-01: create pending order with expected total', () => {
  pm.expect(pm.response.code).to.eql(201);
  pm.expect(order.orderId).to.be.a('string').and.not.empty;
  pm.expect(order.status).to.eql('PENDING_PAYMENT');
  pm.expect(order.totalAmount).to.eql(Number(pm.environment.get('expected_total')));
});
pm.environment.set('order_id', order.orderId);
```

`ORD-02` compares the retried `orderId` against the saved `order_id`, and `ORD-AUDIT-01` independently verifies total order count equals `1`.

## Keeping Large Collections Maintainable

- **Separate setup, assertions, and cleanup:** Keep Auth/Catalog preconditions separate from Checkout assertions and Cleanup teardown.
- **Minimal scoped variables:** Stick to `base_url`, test accounts, `sku`, `qty`, `expected_total`, and run-scoped IDs; avoid global variables that bleed across collections.
- **Single source of expectations:** Lock fixture prices/stock upfront instead of reading a response and using it as its own expected value.
- **Avoid hiding failures behind `oneOf([200,201,202])`** when the contract specifies one exact status code.
- **Run by folder intentionally:** Smoke checks on PRs, full regression pre-release. Keep webhook/wallet integration in its own boundary ([Part 6](../06-service-to-service/README.md)).
- **Evidence hygiene:** Capture timestamp, build, environment, case ID, failed assertion, and request ID; strip tokens before sharing exports/reports.

If your team uses Postman v3 collections, check [Postman CLI vs. Newman](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli). [Part 5 (Newman)](../05-newman/README.md) runs this v2.1 JSON collection in CLI and GitHub Actions.

---

[← Part 3: API Testing with AI](../03-ai/README.md) · [🏠 Home](../README.md) · [Part 5: Newman & CI →](../05-newman/README.md)
