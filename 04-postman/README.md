# 4. Postman: chạy câu chuyện giỏ hàng → đơn hàng

![Bản đồ So sánh 4 Công cụ Kiểm thử API và Pipeline GitHub Actions CI](../assets/map-04-postman-newman-playwright-ci-pipeline.svg)

## Tình huống

QA nhận ticket “khách retry checkout có thể tạo hai đơn”. Thử một request đơn lẻ không đủ: phải login, lấy sản phẩm, tạo giỏ, thêm hàng, xem tổng, tạo đơn, gửi lại, **đếm order bằng admin**, kiểm stock rồi hủy để dọn dữ liệu. [Collection MiniShop](MiniShop.postman_collection.json) chạy được với [demo server](../02-playwright/example-repo/README.md) khi máy cho phép mở localhost.

> [!NOTE]
> MiniShop là API giả định dùng để thực hành. Collection v2.1 đã được kiểm chứng **17/17 request** theo cả hai cách: chạy không cần HTTP qua [fixture runner](collection-fixture-runner.mjs) (**44 matcher checks PASS**) và chạy qua HTTP thật bằng **Newman 6.2.3** tới `demo-server.mjs` (**17/17 assertions PASS**). Expected result lấy từ [hợp đồng demo](../01-api-testing/README.md), không áp mặc định cho hệ thống ngoài đời nếu spec khác.

## Cấu trúc collection & Luồng truyền biến

```mermaid
flowchart LR
    F1["01 Auth\n(AUTH-01)"] -->|"access_token"| F2["02 Catalog\n(CAT-01, INV-01)"]
    F2 -->|"stock_before"| F3["03 Cart\n(CART-01..03)"]
    F3 -->|"cart_id"| F4["04 Checkout\n(ORD-01..03, INV-01B, AUTH-02, ORD-AUDIT-01)"]
    F4 -->|"order_id, idempotency_key, admin_token"| F5["05 Cleanup\n(ORD-04, INV-02)"]
    F5 --> F6["06 Negative Cases\n(CAT-PAGE-01, CAT-AUTH-01..02)"]
```

Collection có **17 request trong 6 folder**. Mỗi request gắn case ID rõ ràng, expected status và assertion có oracle. Folder đặt theo luồng nghiệp vụ, không chỉ theo HTTP method. Pre-request của `AUTH-01` xóa toàn bộ ID/token cũ trước run; `Idempotency-Key` chỉ sinh **một lần** trước `ORD-01` và được tái sử dụng nguyên vẹn ở `ORD-02`.

### Danh mục 17 request trong collection

| Folder | Case ID | Endpoint | Expected | Kiểm chứng / Oracle chính |
| --- | --- | --- | --- | --- |
| `01 Auth` | `AUTH-01` | `POST /auth/login` | `200` | Trả `accessToken` hợp lệ, reset biến run cũ trước khi chạy |
| `02 Catalog` | `CAT-01` | `GET /products?page=1&pageSize=2` | `200` | Đúng contract phân trang (`data`, `page`, `pageSize`) |
| `02 Catalog` | `INV-01` | `GET /inventory/{{sku}}` | `200` | Lưu `stock_before` và xác nhận đủ hàng (`>= qty`) |
| `03 Cart` | `CART-01` | `POST /carts` | `201` | Tạo giỏ mới, lưu `cart_id` |
| `03 Cart` | `CART-02` | `POST /carts/{{cart_id}}/items` | `200` | Thêm `2` áo `SKU-RED` vào giỏ |
| `03 Cart` | `CART-03` | `GET /carts/{{cart_id}}` | `200` | Đọc lại giỏ, xác nhận tổng tiền `240.000 VND` |
| `04 Checkout` | `ORD-01` | `POST /orders` | `201` | Sinh `idempotency_key`, kiểm `PENDING_PAYMENT` & `totalAmount`, lưu `order_id` |
| `04 Checkout` | `ORD-02` | `POST /orders` (retry) | `201` | Gửi lại cùng key & payload, xác nhận trả **cùng `order_id`** |
| `04 Checkout` | `ORD-03` | `GET /orders/{{order_id}}` | `200` | Đọc lại đơn bằng buyer, xác nhận khớp ID và trạng thái |
| `04 Checkout` | `INV-01B` | `GET /inventory/{{sku}}` | `200` | Xác nhận stock giảm **đúng 1 lần** (`stock_before - qty`) |
| `04 Checkout` | `AUTH-02` | `POST /auth/login` (admin) | `200` | Lấy `admin_token` phục vụ bước audit độc lập |
| `04 Checkout` | `ORD-AUDIT-01` | `GET /qa/orders?cartId={{cart_id}}` | `200` | Oracle độc lập: chứng minh chỉ tồn tại **đúng 1 order** cho cart |
| `05 Cleanup` | `ORD-04` | `POST /orders/{{order_id}}/cancel` | `200` | Hủy đơn `PENDING_PAYMENT`, trả trạng thái `CANCELLED` |
| `05 Cleanup` | `INV-02` | `GET /inventory/{{sku}}` | `200` | Xác nhận tồn kho phục hồi đúng bằng `stock_before` |
| `06 Negative` | `CAT-PAGE-01` | `GET /products?page=1&pageSize=51` | `422` | Vượt biên tối đa `50` bị từ chối với mã `invalid_page_size` |
| `06 Negative` | `CAT-AUTH-01` | `POST /products` (buyer token) | `403` | Buyer bị chặn tạo sản phẩm (`forbidden`) |
| `06 Negative` | `CAT-AUTH-02` | `GET /products/P-FORBIDDEN` | `404` | Side-effect oracle: xác nhận sản phẩm không bị tạo ngầm |

## Setup environment và chạy tay

1. Import [collection](MiniShop.postman_collection.json) và [environment mẫu](example.postman_environment.json) vào Postman.
2. Với demo: chạy `npm run demo` trong `02-playwright/example-repo`; environment mẫu đã có URL và credential **giả, công khai**. Với staging thật: đổi `base_url`, `buyer_email/password`, `admin_email/password` trong giá trị local; đặt mật khẩu dạng secret nếu Postman hỗ trợ, không export giá trị thật vào Git. Newman nhận secret qua `--env-var` như [phần 5](../05-newman/README.md). Dùng fake wallet **chưa gửi callback** trong luồng này để order còn pending và có thể hủy.
3. Chạy collection từ folder 01 đến 06 theo thứ tự; xem `access_token` và `admin_token` chỉ tồn tại trong environment local. Restart demo trước mỗi full run để stock lại bằng 2.
4. Trong `04 Checkout`, request `ORD-AUDIT-01` dùng admin đọc `/qa/orders?cartId` để chứng minh **một order**; `INV-01B` kiểm stock chỉ giảm một lần. Demo chưa có bảng reservation riêng, nên **một reservation** vẫn là gap. Trên hệ thống thật, thay `/qa/orders` bằng oracle read-only được cấp quyền.
5. Chạy `05 Cleanup` sau khi đã lưu bằng chứng. Kiểm stock quay về mức trước test; nếu dọn thất bại, ghi lại dữ liệu còn tồn và báo người quản lý môi trường.

Postman chạy test JavaScript ở **Post-response** và có thể dùng Collection Runner để chạy nhiều request theo thứ tự; request/folder/collection có các tầng script riêng. [Nguồn Postman](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-scripts).

## Một script đáng xem

Sau Create order, collection không chỉ hỏi “có 201 không”:

```javascript
const order = pm.response.json();
pm.test('ORD-01 tạo đơn pending đúng số tiền', () => {
  pm.expect(pm.response.code).to.eql(201);
  pm.expect(order.orderId).to.be.a('string').and.not.empty;
  pm.expect(order.status).to.eql('PENDING_PAYMENT');
  pm.expect(order.totalAmount).to.eql(Number(pm.environment.get('expected_total')));
});
pm.environment.set('order_id', order.orderId);
```

Script Retry order so `orderId` mới trả về với `order_id` đã lưu. Nếu server trả 201 nhưng một order khác, test đỏ. Việc đọc DB/order list để chứng minh không có bản ghi ẩn vẫn là bước review riêng.

## Nâng cao: collection cho nhiều API mà vẫn bảo trì được

- **Tách setup và kiểm chứng:** Auth/Catalog tạo tiền đề; Checkout giữ case nghiệp vụ; Cleanup chỉ chạy sau khi đã lưu evidence.
- **Biến vừa đủ:** `base_url`, test account, `sku`, `qty`, `expected_total`, ID sinh trong run. Tránh global variable vì có thể va giữa collection.
- **Một nguồn expected:** giá/tồn kho của môi trường test phải được chốt; không tự lấy response hiện tại làm expected cho chính nó.
- **Không che lỗi bằng `oneOf([200,201,202])`** khi hợp đồng chỉ định một mã. Nếu spec cho phép nhiều mã, ghi điều kiện của từng mã.
- **Run theo folder:** smoke ngắn mỗi PR, luồng đầy đủ trước release. Không chạy folder payment/webhook bằng token buyer; đó là ranh giới service khác ở [phần 6](../06-service-to-service/README.md).
- **Evidence:** lưu thời điểm, build, environment, case ID, assertion fail và request ID; xóa token khỏi report/export.

Nếu dùng Postman v12 collection v3, kiểm khả năng runner CLI trước khi chọn Newman; [Postman CLI là hướng được Postman khuyến nghị cho collection mới](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli). Phần [Newman](../05-newman/README.md) dùng collection JSON v2.1 của ví dụ này.

---

[← Phần 3: API Testing với AI](../03-ai/README.md) · [🏠 Trang chủ](../README.md) · [Phần 5: Newman & CI →](../05-newman/README.md)
