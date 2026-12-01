# MiniShop demo + Playwright API tests

Đây là **fixture giáo dục chạy bằng Node.js**, không phải hệ thống bán hàng thật. Demo server giữ dữ liệu trong memory và reset khi process dừng. Nó triển khai phần lõi của [20 endpoint trong câu chuyện](../../01-api-testing/README.md): auth/refresh/logout, product list/detail/admin write, inventory read, cart, order/cancel, webhook và hai API audit chỉ dành cho demo. **Chưa triển khai** upload ảnh, reservation API nội bộ, payment intent của ví ABC, cache/rate limit hay refund.

## Chạy trên máy có quyền mở localhost

```bash
cd 02-playwright/example-repo
npm install
npm run typecheck
npm run test:demo
```

`test:demo` bật MiniShop ở `127.0.0.1:3000`, chạy Playwright API tests rồi tắt server. Test tạo buyer/admin token qua `/auth/login` từ tài khoản giả `buyer@example.test`, `other@example.test`, `admin@example.test`; mật khẩu chung `demo-only-password`. Đây là **credential công khai của fixture**, không dùng cho hệ thống khác.

Để tự thử Postman/Newman, chạy `npm run demo` trong terminal thứ nhất, rồi import/chạy [collection](../../04-postman/README.md) ở terminal thứ hai. Restart demo server trước một lần chạy toàn collection để stock về 2. `POST /qa/reset` có trong demo và yêu cầu admin; không triển khai endpoint này trên production.

```bash
# Nếu môi trường chặn localhost hoặc chưa cài Playwright:
npm run test:fixture
```

Lệnh trên dùng Node built-in test runner gọi handler trực tiếp, kiểm checkout retry và webhook duplicate. Nó **không** thay thế Playwright HTTP run hoặc kiểm network thực.

## Dùng với một MiniShop thật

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

Trước khi chạy trên staging, đối chiếu spec/status/field và **đổi hoặc bỏ** test dùng `/qa/orders`, `/qa/payments`, `/qa/reset` vì đó là endpoint của demo. `webhook.spec.ts` tự skip ngoài demo cho tới khi có sandbox signing fixture. Dữ liệu SKU/stock phải cô lập. Không chạy test ghi dữ liệu trên production. Pin `@playwright/test` ở `package.json`; khi có quyền cài package, commit lockfile để CI dùng `npm ci`.

## Hợp đồng demo cần nhớ

| Endpoint | Expected chính | Side effect |
| --- | --- | --- |
| `POST /auth/login` | `200`, access/refresh token | Access token 15 phút; refresh xoay cả hai token, demo chưa mô phỏng expiry riêng của refresh token |
| `GET /products?page=&pageSize=` | `200`, `data/page/pageSize/total` | `pageSize > 50` → `422 invalid_page_size` |
| `POST /carts`, `POST /carts/{id}/items` | `201`, `200` | Cart thuộc owner; quantity nguyên dương |
| `POST /orders` | `201`, `PENDING_PAYMENT`, 240.000 VND | Cùng key/body → cùng order; key cũ/body khác → `409` |
| `POST /orders/{id}/cancel` | `200` khi pending | Trả stock; order paid không hủy bằng endpoint này |
| `POST /webhooks/wallet-abc` | Chữ ký HMAC-SHA256 trên raw body | Event hợp lệ đổi order sang PAID; event trùng không nhân ledger |
| `GET /qa/orders`, `/qa/payments` | Chỉ admin | Oracle count cho test, không phải public API |

**Giới hạn quan trọng:** Test retry hiện nhận response `201` đầu rồi mới gửi lại. Kịch bản server commit nhưng response mất cần fault injection ở proxy và cách tra order theo cart/key để cleanup. Demo không đo được hiệu năng, resilience của nhiều instance hay ví thật.
