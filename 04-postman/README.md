# 4. Postman: chạy câu chuyện giỏ hàng → đơn hàng

## Tình huống

QA nhận ticket “khách retry checkout có thể tạo hai đơn”. Thử một request đơn lẻ không đủ: phải login, lấy sản phẩm, tạo giỏ, thêm hàng, xem tổng, tạo đơn, gửi lại, **đếm order bằng admin**, kiểm stock rồi hủy để dọn dữ liệu. [Collection MiniShop](MiniShop.postman_collection.json) chạy được với [demo server](../02-playwright/example-repo/README.md) khi máy cho phép mở localhost.

**Lưu ý:** MiniShop là API giả định; collection đã được kiểm tra cú pháp JSON/JavaScript và chạy **17/17 request** qua [runner fixture không dùng HTTP](collection-fixture-runner.mjs). Trong workspace hiện tại chưa chạy Newman qua HTTP vì localhost bị chặn. Expected result lấy từ [hợp đồng demo](../01-api-testing/README.md), không áp cho API ngoài đời nếu spec khác.

## Cấu trúc collection

```text
MiniShop QA — checkout regression
├── 01 Auth            Login, lấy access token
├── 02 Catalog         Kiểm product list và stock trước test
├── 03 Cart            Tạo giỏ → thêm SKU → đọc tổng
├── 04 Checkout        Tạo đơn → retry → đọc đơn/stock → admin audit
├── 05 Cleanup         Hủy đơn pending → kiểm stock phục hồi
└── 06 Negative cases  pageSize=51, buyer bị cấm tạo product
```

Collection có **17 request trong 6 folder**. Mỗi request có case ID trong tên, expected status và assertion chính. Folder đặt theo luồng nghiệp vụ, không chỉ theo HTTP method. Login xóa ID/token cũ trước run; `cart_id`, `order_id`, `stock_before` được lưu sau response để request sau dùng; `Idempotency-Key` chỉ sinh **một lần** trước Create order và được dùng lại ở Retry order. Nếu bước setup fail trong Collection Runner, dừng luồng và điều tra trước khi chạy Checkout/Cleanup; không dùng ID còn sót từ run khác.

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
