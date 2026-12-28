# MiniShop Demo + Playwright API Tests

> [!NOTE]
> Đây là **fixture giáo dục chạy bằng Node.js**, không phải hệ thống bán hàng production. Demo server giữ dữ liệu in-memory và reset khi process dừng.

Demo server triển khai phần lõi của [20 endpoint trong câu chuyện](../../01-api-testing/README.md): auth/refresh/logout, product list/detail/admin write, inventory read, cart, order/cancel, webhook HMAC và hai API audit (`/qa/orders`, `/qa/payments`) dành riêng cho demo. **Chưa triển khai** upload ảnh, reservation API nội bộ, payment intent của ví ABC, cache/rate limit hay refund.

## Danh sách 15 Playwright API Test Cases

| Case ID | File | Kịch bản kiểm tra | Oracle độc lập / Side effect |
| --- | --- | --- | --- |
| `AUTH-LIFE-01` | [auth.spec.ts](tests/auth.spec.ts) | Refresh token xoay cặp token mới | Access token cũ & refresh token cũ đều bị trả `401` |
| `AUTH-LOGOUT-01` | [auth.spec.ts](tests/auth.spec.ts) | Logout thu hồi phiên hiện tại | Gọi lại `/inventory/SKU-RED` bằng token cũ trả `401` |
| `AUTH-BOLA-01` | [auth.spec.ts](tests/auth.spec.ts) | Buyer `U-102` đọc đơn của `U-101` | Trả `404`; `U-101` vẫn đọc được `200` |
| `AUTH-BOLA-02` | [auth.spec.ts](tests/auth.spec.ts) | Buyer `U-102` hủy đơn của `U-101` | Trả `404`; `U-101` đọc lại đơn vẫn `PENDING_PAYMENT` |
| `ORD-IDEM-01` | [orders.spec.ts](tests/orders.spec.ts) | Retry `POST /orders` cùng key & payload | Cùng `orderId`, admin audit đúng `1` order, stock giảm 1 lần, cleanup trả stock |
| `ORD-IDEM-02` | [orders.spec.ts](tests/orders.spec.ts) | Cùng `Idempotency-Key` nhưng khác `cartId` | `409 idempotency_conflict`; cart thứ 2 có `0` order; stock không giảm thêm |
| `ORD-BOUND-01` | [orders.spec.ts](tests/orders.spec.ts) | Biên tồn kho: mua `quantity = 3` khi stock `= 2` | `409 insufficient_stock`; `0` order được tạo; stock giữ nguyên `2` |
| `ORD-SEC-01` | [orders.spec.ts](tests/orders.spec.ts) | Mass assignment: gửi `totalAmount: 1, status: PAID, owner: U-102` | Đọc lại order: server giữ `240.000 VND`, `PENDING_PAYMENT`, `owner: U-101` |
| `CAT-PAGE-01` | [products.spec.ts](tests/products.spec.ts) | Biên phân trang `pageSize = 51` (> 50) | `422 invalid_page_size` |
| `CAT-PAGE-02` | [products.spec.ts](tests/products.spec.ts) | Danh sách sản phẩm hợp lệ (`page=1&pageSize=2`) | Kiểm đủ metadata `data`, `page`, `pageSize`, `total` |
| `CAT-AUTH-01` | [products.spec.ts](tests/products.spec.ts) | Buyer gọi `POST /products` (RBAC) | `403` + đọc lại `GET /products/P-HACK` phải trả `404` |
| `CAT-NOTFOUND-01` | [products.spec.ts](tests/products.spec.ts) | Đọc ID sản phẩm không tồn tại | `404 not_found` |
| `INV-RACE-01` | [concurrency.spec.ts](tests/concurrency.spec.ts) | 2 buyer cùng checkout 2 chiếc cuối (`Promise.all`) | Đúng `[201, 409]`, admin audit `1` order, stock cuối `0` |
| `ORD-IDEM-RACE-01` | [concurrency.spec.ts](tests/concurrency.spec.ts) | 1 buyer gửi đồng thời 2 request `POST /orders` cùng `Idempotency-Key` (`Promise.all`) | Cùng `orderId`, admin audit `1` order, stock chỉ trừ 1 lần và cleanup trả về `2` |
| `PAY-WEBHOOK-03` | [webhook.spec.ts](tests/webhook.spec.ts) | Sai chữ ký → timestamp cũ → sai amount → PAID hợp lệ → lặp event → xung đột payload → thử hủy đơn PAID | Order chuyển `PAID`, đúng `1` ledger row, hủy đơn PAID trả `409` và stock vẫn `0` |

Ngoài ra, [demo-server.contract.test.mjs](demo-server.contract.test.mjs) chạy **5 contract smoke test** trực tiếp bằng `node --test` (không cần cài package hay mở cổng localhost), gồm cả kiểm tra JSON root sai (`null`, `[]`, `{broken`).

---

## Chạy thử trên máy local

```bash
cd 02-playwright/example-repo
npm ci --ignore-scripts
npm run typecheck
npm run test:demo
```

`test:demo` tự bật MiniShop ở `127.0.0.1:3000`, chạy **15 Playwright API tests** rồi tắt server. Test đăng nhập qua `/auth/login` bằng tài khoản fixture công khai: `buyer@example.test`, `other@example.test`, `admin@example.test` (mật khẩu chung `demo-only-password` — chỉ dành cho demo).

Để chạy **Postman / Newman**, bật server ở terminal thứ nhất bằng `npm run demo`, sau đó chạy collection theo [phần 4](../../04-postman/README.md) hoặc [phần 5](../../05-newman/README.md). Restart demo server trước mỗi full run để stock về `2`. (`POST /qa/reset` chỉ tồn tại trong demo, không triển khai trên production.)

```bash
# Chạy nhanh 5 contract smoke không cần cài package hay mở port:
npm run test:fixture
```

Lệnh trên gọi `handleRequest` trực tiếp bằng Node built-in test runner; không thay thế Playwright HTTP run hay kiểm network thực.

---

## Tái sử dụng khung test cho môi trường Staging thật

```bash
export API_BASE_URL='https://staging.example.test'
export QA_BUYER_EMAIL='<buyer test>'
export QA_BUYER_PASSWORD='<secret từ CI>'
export QA_OTHER_EMAIL='<buyer khác>'
export QA_OTHER_PASSWORD='<secret từ CI>'
export QA_ADMIN_EMAIL='<admin test>'
export QA_ADMIN_PASSWORD='<secret từ CI>'
npm test
```

> [!WARNING]
> Trước khi chạy trên staging thật:
> 1. Đối chiếu spec/status/field và **thay thế hoặc bỏ** các assertion gọi `/qa/orders`, `/qa/payments`, `/qa/reset` bằng API audit/read-only được cấp quyền.
> 2. `webhook.spec.ts` tự skip ngoài demo cho đến khi tích hợp sandbox signing fixture thật.
> 3. Dùng SKU/stock cô lập và **không bao giờ chạy test ghi dữ liệu trên production**.

---

## Tóm tắt hợp đồng Demo Server

| Endpoint | Expected chính | Side effect / Lưu ý |
| --- | --- | --- |
| `POST /auth/login` | `200`, `accessToken`, `refreshToken` | Access token 15 phút; refresh xoay cả hai token |
| `POST /auth/logout` | `200`, `{ loggedOut: true }` | Thu hồi access token ngay lập tức |
| `GET /products?page=&pageSize=` | `200`, `data/page/pageSize/total` | `pageSize > 50` → `422 invalid_page_size` |
| `POST /carts`, `POST /carts/{id}/items` | `201`, `200` | Cart thuộc owner; `quantity` phải nguyên dương |
| `POST /orders` | `201`, `PENDING_PAYMENT`, `240.000 VND` | Cùng key/body → cùng order; key cũ/body khác → `409`; vượt stock → `409` |
| `POST /orders/{id}/cancel` | `200` khi pending | Trả stock; order `PAID` trả `409 invalid_order_state` |
| `POST /webhooks/wallet-abc` | HMAC-SHA256 trên `timestamp + "." + rawBody` | Lệch > 300s → `401`; event hợp lệ đổi `PAID`; event trùng không nhân ledger |
| `GET /qa/orders`, `/qa/payments` | Chỉ admin (`403` với buyer) | Oracle count cho demo, không phải public API |

Xem kết quả chạy kiểm chứng thực tế tại [verification.md](verification.md).

---

[← Phần 2: Playwright API Automation](../README.md) · [🏠 Trang chủ](../../README.md) · [Xem Verification Log →](verification.md)
