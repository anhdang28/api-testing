# Casebook MiniShop: từ một bug checkout đến bộ test có thể review

> **Cách đọc:** `D` = có thể chạy với demo server trong `02-playwright/example-repo`; `C` = hợp đồng giả định đã ghi nhưng demo chưa hỗ trợ; `Q` = phải hỏi product/dev/provider trước khi chốt expected. Không ký hiệu nào có nghĩa là case đã PASS trên sản phẩm thật.

## 09:02 — khách bấm thanh toán lần thứ hai

Khách U-101 có giỏ 2 áo, tồn kho đúng 2. Request đầu tới server; màn hình báo timeout. QA không bắt đầu từ một checklist 100 dòng. QA đặt bốn câu hỏi: **request nào đã tới server, có mấy order, có mấy lần giữ hàng/thu tiền, trạng thái cuối có khớp không?** Từ đó mới chọn test.

| Case | Thao tác và dữ liệu | Expected có nguồn | Oracle ngoài response | Mức / trạng thái |
| --- | --- | --- | --- | --- |
| ORD-01 | Tạo cart 2 `SKU-RED`, `POST /orders` key mới | `201`, `PENDING_PAYMENT`, 240.000 VND | Audit 1 order, stock 2→0 | P0 · D |
| ORD-02 | Gửi lại **cùng body + key** sau khi nhận `201` | Cùng `orderId`, stock không giảm lần hai | Audit vẫn 1 order; stock vẫn 0; reservation count chưa có oracle | P0 · D |
| ORD-03 | Cùng key, **cartId khác** | `409 idempotency_conflict` trong demo | Cart thứ hai không có order; stock không giảm thêm | P0 · D |
| ORD-04 | Cắt response đầu **sau khi server commit**, rồi retry | Lần retry tìm lại order cũ | Proxy fault injection + audit theo cart/key | P0 · C |
| ORD-05 | Hai buyer cùng checkout khi stock chỉ đủ một người | Một `201`, một `409`; không bán quá 2 | Audit order và stock cuối | P0 · D (demo chỉ có một process) |
| ORD-06 | Order tạo xong nhưng bước giữ hàng lỗi | Không có đơn paid thiếu hàng | Order, reservation, event/compensation | P0 · Q |
| ORD-07 | Double-click cùng cart nhưng client tạo **key mới** mỗi lần | Cần chốt: một order/cart hay hai checkout độc lập được phép? | Trace key do client gửi, audit order/cart, stock, payment | P0 · Q |

**Điểm dễ xanh giả:** Hai response cùng `orderId` không chứng minh server không tạo một bản ghi ẩn. Demo có `GET /qa/orders?cartId=...` chỉ cho admin để soi số order, nhưng **không có reservation records** để chứng minh đúng một reservation. Hệ thống thật cần API audit/read-only query tương đương đã được cấp quyền; không mở endpoint QA này trên production. `Idempotency-Key` chỉ bảo vệ retry **cùng key**. Nếu hai lần click sinh hai key, QA phải hỏi quy tắc một cart có được tạo hai order không; demo hiện chưa ngăn trường hợp này.

## Từ câu chuyện rút ra kỹ thuật thiết kế test

### Phân vùng và giá trị biên

Quy tắc giả định: `SKU-RED` còn 2, `quantity` phải là số nguyên dương. `POST /carts/{id}/items` kiểm kiểu và giá trị dương; **checkout** mới kiểm tồn kho. Vì vậy `quantity=3` có thể được thêm vào cart nhưng `POST /orders` phải từ chối `409 insufficient_stock` mà không tạo order. Không gộp hai bước thành một expected mơ hồ.

| Dữ liệu | Phân vùng | Kết luận tại cart | Kết luận tại checkout |
| --- | --- | --- | --- |
| `null`, `"2"`, `1.5`, `0`, `-1` | Sai kiểu/ngoài miền | `422 invalid_item` trong demo | Không gọi checkout |
| `1` | Biên hợp lệ thấp nhất | Nhận | Tạo đơn, stock 2→1 |
| `2` | Vừa bằng stock | Nhận | Tạo đơn, stock 2→0 |
| `3` | Vượt stock một đơn vị | Nhận | `409 insufficient_stock`, stock vẫn 2 |

Với `GET /products`, `pageSize` hợp lệ là **1–50**. Bộ biên tối thiểu: `0, 1, 2, 49, 50, 51`, kèm chuỗi, số thập phân, thiếu tham số và trang rỗng. Kiểm `total`, thứ tự `id` tăng dần, tập ID giữa hai trang không trùng và pagination ổn định khi dữ liệu không đổi. Nếu danh sách cập nhật trong lúc phân trang, cần chốt snapshot/cursor contract thay vì đòi không bao giờ trùng.

### Bảng quyết định idempotency

| Key | Payload | Trạng thái request trước | Expected MiniShop | Điều chứng minh |
| --- | --- | --- | --- | --- |
| Mới | Hợp lệ | Chưa có | `201`, order mới | 1 order, stock giảm đúng số lượng; reservation record cần oracle riêng |
| Cũ | Giống | Đã commit | `201`, cùng `orderId` | Count không tăng, stock không giảm thêm |
| Cũ | Khác | Đã commit | `409` | Không tạo order/side effect mới |
| Cũ | Giống | Client mất response, server đã commit | Retry trả order cũ | Correlation ID + audit độc lập |
| Cũ | Giống | Request đầu chưa commit | Chỉ một kết quả được commit | Concurrency/fault injection theo kiến trúc thật |

Đây là **quy tắc ứng dụng MiniShop**. HTTP `POST` không tự idempotent chỉ vì có cùng body; [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) phân biệt đặc tính method và cơ chế ở tầng ứng dụng.

### Trạng thái: test đường đi và đường bị cấm

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: POST /orders (giữ tồn kho)
    PENDING_PAYMENT --> PAID: Webhook hợp lệ (HMAC + đúng amount)
    PENDING_PAYMENT --> CANCELLED: Buyer cancel (trả lại tồn kho)
    PENDING_PAYMENT --> PAYMENT_FAILED: Thanh toán thất bại / hết hạn (cần chốt)
    PAID --> [*]: Không hủy qua /cancel (409) · cần luồng refund riêng
    CANCELLED --> [*]: Không nhận webhook PAID muộn (409)
```

> [!WARNING]
> **Các chuyển trạng thái bị cấm không được tự suy đoán:** `CANCELLED → PAID`, `PAID → PENDING_PAYMENT` và `PAID → CANCELLED`. QA cần hỏi rõ quy tắc refund, callback đến trễ và race giữa hủy với thanh toán rồi mới viết expected cho từng transition. Transaction trong một DB có thể rollback; khi ví đã thu tiền, phải có **bù trừ (compensation)** như refund/reversal và đối soát.

## Các case theo loại API và rủi ro

| Nhóm | Case cần nắm | Oracle và lưu ý |
| --- | --- | --- |
| Authentication | Không token, token sai/hết hạn, refresh một lần rồi dùng token cũ, logout rồi dùng lại | `401`; đọc API được bảo vệ. Token hết hạn cần clock fixture, không `sleep` 15 phút. D cho refresh; hết hạn Q. |
| Authorization chức năng | Buyer `POST /products`/`PATCH /products/{id}` | `403` và sản phẩm không đổi. D. |
| Authorization đối tượng (BOLA) | U-102 đọc/hủy order U-101, dùng cartId U-101 | Demo trả `404` để che sự tồn tại; phải so với chính sách thật. D. |
| Mass assignment | Buyer gửi `price=1`, `status=PAID`, `owner=U-102` trong body order | Từ chối field lạ hoặc bỏ qua **theo spec**; amount server tính. Demo bỏ qua field lạ & giữ đúng giá/owner/status (`ORD-SEC-01`, D). |
| Request/response contract | Sai method, Content-Type, JSON hỏng, field bắt buộc thiếu, kiểu sai; kiểm schema thành công/lỗi | Status **và** code lỗi/field, không chỉ `<500`; side effect bằng 0. Một số case D. |
| Resource/paging | ID không tồn tại; trang đầu/cuối/rỗng; filter + sort + limit | `404`; metadata, thứ tự và tập ID đúng. D một phần. |
| Cache | Admin sửa giá, buyer đọc qua cache/ETag | TTL/invalidation theo hợp đồng; cache không trộn dữ liệu người dùng. Q. |
| Rate limit | Burst login/checkout vượt ngưỡng đã chốt; hết thời gian retry | `429`, `Retry-After` nếu contract có; kiểm không ảnh hưởng user khác. Q về ngưỡng. |
| Upload ảnh | JPEG/PNG hợp lệ, 5 MiB và 5 MiB+1, MIME giả, file hỏng, tên chứa path, ảnh độc | Kiểm byte thực, storage/read-back, metadata và quyền; demo chưa có upload. C. |
| Async/timeout | Intent pending, callback đến muộn/lặp/sai thứ tự; timeout sau provider commit | Không đánh dấu paid sớm, retry dùng key/đối soát. C/Q. |
| Contract giữa team | Provider bỏ field bắt buộc, đổi kiểu amount, thêm field tùy chọn | Consumer test phát hiện breaking change; field thêm có thể tương thích nếu contract cho phép. C. |
| Performance | Catalog p95/p99, checkout error rate ở tải mục tiêu | SLO/khối lượng dữ liệu đo trước; không suy ngưỡng 200 ms. Q. |
| Resilience | Ví trả 5xx, timeout, circuit open, queue đầy, callback delivery retry | Không tạo double charge; trạng thái recover/alert rõ. Q. |
| CI/CD | Thay code checkout chạy smoke, contract, critical regression | Report gắn commit/build/env; fail phân biệt setup, test bug, product bug. D cho demo smoke. |

**Ưu tiên không phải số lượng case:** P0 cho sai tiền, sai quyền, duplicate order và mất dữ liệu; P1 cho paging/cache/biên tùy tác động; P2 cho trường hợp hiếm ít rủi ro. Team thật phải xác nhận severity/priority theo quy ước dự án.

## Một case được ghi đủ để người khác chạy lại

```text
Case: ORD-02 — retry cùng key sau response 201
Nguồn: hợp đồng MiniShop demo: cùng key + payload → cùng orderId, stock chỉ giảm một lần
Setup: reset demo, buyer U-101, stock SKU-RED=2, cart chứa quantity=2
Action: POST /orders body {cartId} + key K; lặp y hệt lần hai
Expected response: hai lần 201; cùng orderId; status PENDING_PAYMENT; 240000 VND
Expected side effect: /qa/orders?cartId có đúng 1 order; inventory availableQty=0
Cleanup: POST /orders/{id}/cancel → 200; inventory trở về 2
Evidence cần lưu: build, thời điểm, hai request ID, key đã che một phần,
                   response, audit order, stock trước/sau, kết quả cleanup
Giới hạn: không chứng minh reservation count, response đầu bị mất hoặc
          double-click tạo hai key; các mục này cần oracle/rule/case riêng
```

Khi bug xảy ra, [template bug/report](templates.md) giữ **actual khác expected** và truy vết nguyên nhân. Không ghi PASS cho case chỉ vì code đã viết. [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) là nguồn cho kỹ thuật partition, boundary, decision table và state transition; bảng áp dụng ở đây là thiết kế riêng cho MiniShop.

---

[← Phần 1: Kiến thức API Testing](README.md) · [🏠 Trang chủ](../README.md) · [Đọc tiếp: 12 tình huống nâng cao →](advanced-scenarios.md)
