# 6. MiniShop tích hợp ví ABC: test ở ranh giới hai service

![Bản đồ Service-to-Service: OpenAPI 3.1 Contract Diff, Webhook HMAC và Fault Injection](../assets/map-05-service-to-service-contract-diff-and-faults.svg)

## Tình huống

Khách đặt đơn `O-101` trị giá **240.000 VND**. MiniShop nhờ ví ABC tạo giao dịch. Trình duyệt chờ rồi timeout, nhưng ví đã ghi nhận thanh toán. Một phút sau ví gửi callback hai lần. Nếu hệ thống chỉ test `POST /orders` trả `201`, QA có thể bỏ sót đơn bị thu tiền hai lần, đơn mãi pending hoặc đơn được đánh dấu paid dù callback giả mạo.

Ví ABC và toàn bộ endpoint dưới đây là **giả định để thiết kế test**. Khi kiểm sản phẩm thật, hai team phải thống nhất contract, sandbox, chữ ký, trạng thái và trách nhiệm đối soát trước khi viết expected result.

Sơ đồ sau mô tả **kiến trúc mục tiêu giả định**, không phải đầy đủ những gì demo server in-memory đã triển khai.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant M as MiniShop
    participant W as Ví ABC
    B->>M: POST /orders (cartId, Idempotency-Key)
    M->>M: Tạo order PENDING_PAYMENT, giữ hàng
    M->>W: POST /payments/intents (orderId, amount, currency, key)
    W-->>M: paymentId, PENDING
    M-->>B: orderId, PENDING_PAYMENT
    W->>M: POST /webhooks/wallet-abc (event PAID)
    M->>M: Xác thực, ghi nhận event, cập nhật order
    M-->>W: 2xx sau khi tiếp nhận bền vững
    B->>M: GET /orders/{id}
    M-->>B: PAID
```

**Expose API** nghĩa là MiniShop mở một endpoint có contract để hệ thống khác gọi vào, ở đây là `POST /webhooks/wallet-abc`. Nó không đồng nghĩa với mở công khai cho mọi người: cần giới hạn truy cập, xác thực thông điệp, HTTPS, vận hành version và giám sát. `POST /payments/intents` là API **ví ABC expose** cho MiniShop gọi ra; webhook là API **MiniShop expose** cho ví gọi vào.

## Hợp đồng tối thiểu phải chốt trước khi test

| Quyết định | Ví dụ MiniShop ↔ ABC | QA hỏi ai? |
| --- | --- | --- |
| Định danh | `orderId`, `paymentId`, `eventId`, correlation/request ID | Hai bên map ID thế nào khi retry? |
| Tiền | Số tiền theo đơn vị nhỏ nhất, `currency=VND`; MiniShop không nhận amount do buyer tự sửa | Ví làm tròn và hoàn tiền ra sao? |
| Tạo giao dịch | Cùng idempotency key + payload trả cùng `paymentId`; khác payload báo conflict | Key có hiệu lực bao lâu? |
| Callback | Chữ ký trên **raw body**, timestamp và khoảng thời gian hợp lệ, event ID duy nhất | Thuật toán/khóa xoay vòng và clock skew? |
| Trạng thái | `PENDING → PAID` khi event hợp lệ; `FAILED`, `EXPIRED`, `REFUNDED` theo state machine đã thống nhất | Có cho phép callback đến sai thứ tự? |
| Timeout/retry | Timeout không xác nhận giao dịch thất bại; query status/đối soát trước khi tạo mới | Ai retry, số lần, backoff, dead letter? |
| Response webhook | Trả 2xx sau khi event được ghi nhận bền vững; xử lý nặng qua queue nếu cần | Ví retry khi non-2xx như thế nào? |

Các ví dụ về xác thực webhook, giao trùng và thứ tự sự kiện có trong [tài liệu Stripe về webhook](https://docs.stripe.com/webhooks); đó là **nguồn tham khảo về nguyên tắc**, không phải đặc tả của ví ABC. Quy tắc idempotency cũng phải lấy từ hợp đồng thực tế; [Stripe mô tả một cách triển khai](https://docs.stripe.com/api/idempotent_requests).

## Bộ case QA ở hai phía

| Tình huống | Cách kích thích | Oracle cần kiểm |
| --- | --- | --- |
| Happy path | Tạo đơn → tạo intent → ví báo thành công | Một order, một payment, đúng 240.000 VND, `PAID`, reservation đúng |
| Buyer retry checkout | Gửi lại cùng key/payload sau timeout | Cùng order/payment; không giữ hàng hoặc thu tiền thêm lần nữa |
| MiniShop retry gọi ví | Giả timeout sau khi ví đã tạo intent | Truy vấn/dùng lại cùng key; không có hai `paymentId` có thể thu tiền |
| Callback giả mạo | Sai chữ ký, body bị sửa, timestamp ngoài cửa sổ | 4xx theo contract; không đổi order/payment; không lộ secret |
| Callback trùng | Gửi lại cùng `eventId` 2–3 lần | Chỉ một chuyển trạng thái/ledger entry; phản hồi retry theo contract |
| Callback sai thứ tự | `FAILED` đến sau `PAID`, hoặc event cũ đến sau event mới | State machine quyết định rõ; không đưa `PAID` lùi về `FAILED` vô cớ |
| Sai amount/currency/orderId | Callback hợp lệ về chữ ký nhưng payload không khớp đơn | Không đánh dấu paid; tạo cảnh báo đối soát, lưu evidence an toàn |
| Không nhận callback | Ví đã thu tiền nhưng webhook bị mất/timeout | Job đối soát tìm và sửa sai lệch theo chính sách; không tự đoán thất bại |
| Inventory lỗi giữa luồng | Order tạo rồi giữ hàng thất bại | Không có đơn đã paid nhưng không có hàng; bù trừ/hoàn tiền nếu cần |
| Concurrency | Hai request checkout cùng cart hoặc hai buyer tranh tồn kho | Không bán vượt tồn; trạng thái cuối và ledger nhất quán |
| Contract thay đổi | Ví thêm field, bỏ field bắt buộc, đổi kiểu amount | Consumer/provider contract test phát hiện breaking change trước deploy |
| Hiệu năng và giới hạn | Burst callback, rate limit, ví chậm | Queue/timeout/backoff không mất event; ngưỡng lấy từ SLO đã chốt |

**Case chi tiết PAY-WEBHOOK-03 — callback lặp:** Tạo một order pending và một intent trong sandbox. Ký callback thành công bằng bộ fixture/secret test của ABC; gửi cùng raw body, signature và `eventId` hai lần. Kiểm cả hai HTTP response theo contract; sau đó đọc order và payment ledger bằng API/read-only query độc lập. Expected: order `PAID`, **một** bản ghi ghi nhận tiền, **một** lần chuyển trạng thái, amount/currency/paymentId khớp. Nếu chỉ thấy hai response 2xx, case chưa đủ bằng chứng. Dọn order/fixture theo cơ chế sandbox và ghi lại event ID đã dùng.

### Thực hành bằng demo server trong repo

[Test Playwright webhook](../02-playwright/example-repo/tests/webhook.spec.ts) tạo order pending, rồi gửi tuần tự: chữ ký sai → timestamp cũ → amount không khớp → event PAID hợp lệ → cùng event gửi lại → cùng `eventId` nhưng nội dung khác → thử hủy đơn đã `PAID` (`409 invalid_order_state`). Sau đó đọc `/orders/{id}`, `/inventory/SKU-RED` và `/qa/payments?orderId=...` bằng admin để chứng minh order `PAID`, stock giữ `0` và đúng **một ledger entry**. [Fixture smoke Node](../02-playwright/example-repo/demo-server.contract.test.mjs) kiểm luồng cốt lõi mà không cần mở cổng.

Cơ chế ký & xác thực chống giả mạo / replay trong demo server:

```javascript
// Ký trên chuỗi `${timestamp}.${rawBody}` (không ký trên JSON đã parse lại)
const expected = createHmac('sha256', webhookSecret)
  .update(`${timestamp}.${rawBody}`)
  .digest('hex');

// 1. Chặn replay attack ngoài cửa sổ 300 giây
if (!Number.isInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) {
  return error(res, 401, 'invalid_timestamp');
}
// 2. So sánh hằng số thời gian (constant-time) tránh timing attack
if (received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
  return error(res, 401, 'invalid_signature');
}
```

Hợp đồng **chỉ của demo**: header `X-Wallet-Timestamp` là Unix seconds, chấp nhận lệch tối đa 300 giây; `X-Wallet-Signature` là hex HMAC-SHA256 trên chuỗi `timestamp + "." + rawBody`, secret giả `demo-webhook-secret`. Ví ABC thật có thể dùng chuẩn ký khác; không mang thuật toán/giới hạn demo sang sản phẩm mà chưa đọc spec. Demo trong `02-playwright` kiểm **MiniShop nhận webhook**; để thực hành luôn phía **MiniShop gọi `POST /payments/intents` gặp sự cố mạng** và **so sánh contract OpenAPI v1 ↔ v2**, hãy dùng **Contract Testing & Fault Injection Mock Lab** ngay trong thư mục này.

## Thực hành: Contract Testing & Fault Injection Mock Lab

Để chứng minh hai bài toán cốt lõi ở ranh giới service mà không cần gọi ví thật hay cài thêm thư viện ngoài, thư mục `06-service-to-service/` cung cấp một lab hoàn chỉnh dùng các module có sẵn của Node.js 22+ (`node:http`, `node:crypto`, `node:test`, `node:assert/strict`):

```mermaid
flowchart LR
    V1["OpenAPI v1 Baseline"] --> Diff["contract-diff.mjs"]
    V2["OpenAPI v2 Candidate"] --> Diff
    Diff --> Gate["CI Compatibility Gate (CT-01..CT-03)"]

    Coord["MiniShop Coordinator"] -->|"POST /payments/intents (Idempotency-Key)"| Mock["Wallet ABC Fault Mock"]
    Mock -->|"timeout_after_commit / http_502_once / in_flight_delay"| Coord
    Coord -->|"GET /payments/intents/:key (Reconcile)"| Mock
    Mock -->|"Signed Webhook (HMAC-SHA256)"| Coord
    Coord --> Audit["Oracle: Order + Ledger + Alerts (FI-01..FI-07)"]
```

### Cấu trúc file của Lab

| File | Vai trò |
| --- | --- |
| [`contracts/wallet-abc-openapi.v1.json`](contracts/wallet-abc-openapi.v1.json) | Hợp đồng OpenAPI 3.1 chuẩn v1 (`POST /payments/intents`, `POST /webhooks/wallet-abc`) |
| [`contracts/wallet-abc-openapi.v2-compatible.json`](contracts/wallet-abc-openapi.v2-compatible.json) | Tiến hóa tương thích ngược: thêm request optional `metadata`, response optional `riskScore` và endpoint mới `GET /payments/intents/{paymentId}` |
| [`contracts/wallet-abc-openapi.v2-breaking.json`](contracts/wallet-abc-openapi.v2-breaking.json) | Cố ý cài 4 breaking change thực tế so với v1 để kiểm chứng khả năng bắt lỗi của CI gate |
| [`contract-diff.mjs`](contract-diff.mjs) | Bộ so sánh contract `diffContracts(baselineSpec, candidateSpec)` phát hiện breaking change & ghi nhận additive change |
| [`fault-injection-mock.mjs`](fault-injection-mock.mjs) | `createWalletAbcMock` (bơm lỗi `timeout_after_commit`, `http_502_once`, `in_flight_delay`) và `createMiniShopCoordinator` (retry/reconcile + HMAC + state machine + đối soát) |
| [`service-to-service.test.mjs`](service-to-service.test.mjs) | Bộ 10 test `node:test` (`CT-01`..`CT-03` và `FI-01`..`FI-07`) kiểm bằng oracle độc lập ở cả hai phía |

### Các quy tắc phát hiện Breaking Change (`contract-diff.mjs`)

| Mã lỗi | Ý nghĩa | Tại sao là breaking change với MiniShop? |
| --- | --- | --- |
| `ENDPOINT_REMOVED` | Xóa path hoặc HTTP method đã có ở v1 | MiniShop gọi sang nhận `404` ngay sau khi provider deploy |
| `RESPONSE_FIELD_REMOVED` | Xóa/đổi tên field response (ví dụ `paymentId` → `txnId`) | Consumer đọc `intent.paymentId` bị `undefined`, gãy lưu ledger |
| `FIELD_TYPE_CHANGED` | Đổi kiểu dữ liệu (ví dụ `amount`: `integer` → `string`) | So sánh số tiền, tính tổng hoặc validate schema bị lệch kiểu |
| `REQUEST_REQUIRED_ADDED` | Thêm field bắt buộc mới trong request (ví dụ `merchantTaxId`) | Consumer bản cũ chưa gửi field này sẽ bị từ chối `400`/`422` |
| `ENUM_VALUE_REMOVED` | Thu hẹp enum (ví dụ bỏ `EXPIRED` khỏi `status`) | Logic xử lý hết hạn và state machine hai bên mất đồng bộ |

> [!TIP]
> Các thay đổi mang tính mở rộng an toàn (**additive changes**) như thêm field request không bắt buộc (`metadata`), thêm field response mới (`riskScore`), hoặc mở thêm endpoint (`GET /payments/intents/{paymentId}`) được ghi nhận trong `additiveChanges` và vẫn giữ `compatible: true`.

### Danh mục 10 test trong `service-to-service.test.mjs`

| Case ID | Nhóm | Tình huống mô phỏng | Oracle kiểm chứng độc lập |
| --- | --- | --- | --- |
| `CT-01` | Contract Testing | So sánh v1 → v2-compatible | `compatible === true`, `breakingChanges` rỗng, liệt kê đủ 3 additive change |
| `CT-02` | Contract Testing | So sánh v1 → v2-breaking | `compatible === false`, bắt chính xác cả 4 mã lỗi breaking change |
| `CT-03` | Contract Testing | Xóa endpoint `POST /webhooks/wallet-abc` | Bắt `ENDPOINT_REMOVED` đúng path `POST /webhooks/wallet-abc` |
| `FI-01` | Fault Injection | `timeout_after_commit`: ví commit xong rồi mới delay quá timeout của MiniShop | MiniShop query `GET /payments/intents/:key`, khôi phục đúng `paymentId`; ví ABC có **đúng 1 intent** (0 double-charge) |
| `FI-02` | Fault Injection | `http_502_once`: lần đầu ví trả `502 Bad Gateway` | MiniShop retry cùng `Idempotency-Key`, khôi phục ở lần 2; ví ABC có **đúng 1 intent** |
| `FI-03` | Webhook Idempotency | Gửi trùng webhook cùng `eventId` 2 lần | Lần 1 `duplicate: false`, lần 2 `duplicate: true`, order `PAID`, **đúng 1 ledger row** |
| `FI-04` | State Machine | Webhook `FAILED` đến trễ sau khi đơn đã `PAID` | Từ chối `409 invalid_state_transition`, đơn vẫn `PAID`, ledger giữ 1 row |
| `FI-05` | Reconciliation | Webhook chữ ký HMAC hợp lệ nhưng sai tiền (`120000` vs `240000`) | Từ chối `422`, đơn giữ `PENDING_PAYMENT`, 0 ledger row, ghi nhận alert `RECONCILIATION_MISMATCH` |
| `FI-06` | Webhook Security | Chữ ký HMAC sai và timestamp hết hạn (> 300 giây) | Đều trả `401`, không đổi trạng thái đơn và không phát sinh ledger row |
| `FI-07` | Concurrent In-Flight Lock | 2 request `POST /payments/intents` bắn đồng thời (`Promise.all`) với cùng `Idempotency-Key` trong chế độ `in_flight_delay` | Đúng `[201, 409]` (`idempotency_in_flight`), replay sau khi hoàn tất trả lại đúng `paymentId`, ví ABC commit **đúng 1 intent** (0 double-charge) |

### Cách chạy Lab tại máy local

```bash
# Chạy đầy đủ 10 test Contract Testing + Fault Injection Mock Lab
node --test 06-service-to-service/service-to-service.test.mjs

# Chạy CLI so sánh trực tiếp v1 với v2-compatible (exit code 0)
node 06-service-to-service/contract-diff.mjs \
  06-service-to-service/contracts/wallet-abc-openapi.v1.json \
  06-service-to-service/contracts/wallet-abc-openapi.v2-compatible.json

# Chạy CLI so sánh v1 với v2-breaking (in 4 breaking changes, exit code 1)
node 06-service-to-service/contract-diff.mjs \
  06-service-to-service/contracts/wallet-abc-openapi.v1.json \
  06-service-to-service/contracts/wallet-abc-openapi.v2-breaking.json
```

> [!IMPORTANT]
> Lab chạy trên mock HTTP nội bộ (`127.0.0.1` với ephemeral port) và được tích hợp tự động vào [GitHub Actions CI](../.github/workflows/api-demo.yml). Trước khi release lên production, team vẫn cần kiểm chứng bổ sung trên sandbox thật của đối tác với khóa xoay vòng, mạng thực và job đối soát định kỳ.

### Đối soát: bảng mà QA muốn nhìn thấy

| Order MiniShop | Payment ledger | Dữ liệu ví ABC | Quyết định QA |
| --- | --- | --- | --- |
| `O-101 PAID, 240000 VND` | Một row `PAID, 240000 VND` | Một giao dịch thành công cùng `paymentId` | Khớp nếu ID/currency cũng đúng |
| `O-102 PENDING` | Không có row | Ví báo đã thu `240000 VND` | Sai lệch P0: tra webhook mất, query provider, không tự tạo intent mới |
| `O-103 PAID, 240000 VND` | Hai row cho cùng event/payment | Một giao dịch | Sai lệch P0: duplicate ledger; kiểm idempotency và báo tài chính |
| `O-104 PAID, 240000 VND` | Một row `PAID, 240000 VND` | Ví chỉ thu `120000 VND` | Sai amount: chặn hoàn tất/điều tra theo chính sách, không coi count khớp là đủ |

Các dòng là **tình huống minh họa**, không phải dữ liệu chạy. Đối soát cần một snapshot cùng khoảng thời gian, map `orderId/paymentId`, loại tiền, amount, trạng thái cuối, lần retry và nguồn sự thật của provider. Khi provider trễ, dùng trạng thái “đang chờ đối soát” với SLA đã chốt; không kết luận failed chỉ vì chưa có callback.

## Cách tổ chức test giữa hai team

1. **Chốt contract** bằng OpenAPI/schema và ví dụ lỗi, chữ ký, trạng thái, retry. Consumer team MiniShop sở hữu kỳ vọng của mình; provider team ABC xác nhận khả năng đáp ứng. [Pact](https://docs.pact.io/) có thể kiểm contract consumer/provider, nhưng không thay thế test thanh toán thật ở sandbox.
2. **Test ở nhiều lớp:** unit cho state machine/chữ ký, component với fake wallet cho failure injection, contract test hai phía, end-to-end sandbox cho luồng tiền và reconciliation. Không phụ thuộc duy nhất vào môi trường ví bên ngoài trong mỗi PR.
3. **Quan sát bằng correlation ID:** nối request tạo đơn, intent, event, ledger và job đối soát. Log ẩn token, signature, dữ liệu khách; lưu ID và timestamp đủ để điều tra.
4. **Đối soát định kỳ:** so tập đơn `PAID` với payment ledger và dữ liệu ví; báo các ca `paid ở ví / pending ở MiniShop`, sai amount, orphan payment. Quy định owner và cách xử lý thủ công trước khi release.

**Rollback khác bù trừ:** transaction trong một database có thể rollback khi lỗi trước commit. Sau khi ví đã thu tiền, MiniShop không thể rollback database để “xóa” khoản thu ở ví; phải dùng nghiệp vụ bù trừ như refund/reversal có trạng thái và bằng chứng riêng. Đây là điểm cần test cùng với timeout và retry.

## Rút ra kiến thức

Test service-to-service là kiểm **hợp đồng + ranh giới tin cậy + trạng thái cuối**, không chỉ status từng request. API expose cần xác thực và version; luồng bất đồng bộ cần idempotency, state machine và đối soát. Rủi ro chi tiết tham khảo [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/), [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) và [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html).

---

[← Phần 5: Newman & CI](../05-newman/README.md) · [🏠 Trang chủ](../README.md)
