# 1. Kiến thức API Testing: Từ Một Đơn Hàng Bị Tạo Hai Lần

![Bản đồ Tư duy API Testing Beyond 201 Created và Lộ trình 6 Phần](../assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)

> **Điều hướng nhanh trong phần 1:** [1.1 API & 20 Endpoint](#11-api-là-gì-có-những-loại-nào) · [1.2 Bộ case QA cần cân nhắc](#12-bộ-case-qa-phải-cân-nhắc-khi-thiết-kế-test-api) · [Casebook chi tiết](casebook.md) · [12 tình huống nâng cao](advanced-scenarios.md) · [Template](templates.md) · [Chọn công cụ](tools.md)

## Câu chuyện mở đầu

09:00, khách U-101 thêm hai áo `SKU-RED` vào giỏ. 09:02, họ bấm thanh toán; trình duyệt báo timeout. Họ bấm lại và nhìn thấy hai mã đơn. Người làm QA không thể kết luận chỉ bằng ảnh màn hình: phải lần theo request tạo đơn, khóa chống gửi lặp, tồn kho, giao dịch ví, callback và trạng thái cuối.

Đó là lý do phần này bắt đầu bằng **một luồng bán hàng**, rồi mới gọi tên các khái niệm và kỹ thuật test. Toàn bộ dữ liệu sau đây là **hợp đồng giả định cho MiniShop**, không mô tả hệ thống có thật.

## 1.1. API là gì, có những loại nào?

Trong câu chuyện trên, website là **client**, MiniShop là **server**. Client gửi request như `POST /orders`; server trả response gồm status, headers và body. API là giao diện quy định client được gọi thao tác nào, truyền dữ liệu gì và nhận kết quả nào. Một `201 Created` chỉ xác nhận phản hồi của request; QA còn cần kiểm tra đơn có đúng số tiền, chỉ tồn tại một lần, tồn kho và thanh toán có nhất quán không.

| Góc phân loại | Ví dụ MiniShop | Điều QA cần hiểu |
| --- | --- | --- |
| Theo người dùng | API website/app gọi MiniShop | Quyền của buyer/admin, dữ liệu của đúng người |
| Theo ranh giới service | MiniShop gọi ví ABC | Hai bên có hợp đồng request/response, timeout và retry riêng |
| Theo chiều gọi | MiniShop **expose** webhook để ví ABC gọi vào | Xác thực nguồn gửi, chống callback lặp, trả lời nhanh |
| Theo tương tác | Đồng bộ: `GET /products`; bất đồng bộ: tạo thanh toán rồi nhận callback | Không lấy `202 Accepted` làm bằng chứng đã thanh toán |
| Theo mục đích test | Functional, contract, security, performance, reliability | Mỗi loại trả lời một câu hỏi khác nhau; không thay thế nhau |

### Hợp đồng giả định dùng xuyên suốt repo

- Buyer `U-101`, buyer khác `U-102`, admin `U-900`.
- `SKU-RED` có giá **120.000 VND**, tồn kho ban đầu **2** trong môi trường test cô lập; không có phí vận chuyển/khuyến mãi trong ví dụ. Giỏ 2 sản phẩm có tổng **240.000 VND**.
- `POST /orders` nhận `cartId` và `Idempotency-Key`. Cùng key + cùng payload trả cùng `orderId` và không giữ tồn kho lần hai; cùng key + payload khác trả `409`.
- Đơn mới có trạng thái `PENDING_PAYMENT`. Chỉ callback ví đã xác thực với kết quả thành công mới chuyển đơn sang `PAID`; thất bại/hết hạn dẫn tới `PAYMENT_FAILED` hoặc hủy theo quy tắc đã chốt.
- `GET /products` hỗ trợ `page`, `pageSize` tối đa 50; thứ tự mặc định theo `id` tăng dần. `POST /products/{id}/images` nhận JPEG/PNG tối đa 5 MiB.
- Các mã lỗi và giới hạn trên là **quyết định của ví dụ**, không phải quy tắc chung của mọi API.
- Bộ test checkout bằng Playwright/Postman dùng **fake wallet tạm giữ callback** để order còn `PENDING_PAYMENT` cho bước kiểm và hủy. Test callback thật được tách sang phần service-to-service.

### 20 endpoint trong luồng MiniShop ↔ ví ABC

| # | Endpoint | Vai trò trong câu chuyện | Người gọi |
| --- | --- | --- | --- |
| 1 | `POST /auth/login` | Lấy access token | Website → MiniShop |
| 2 | `POST /auth/refresh` | Đổi access token khi hết hạn | Website → MiniShop |
| 3 | `POST /auth/logout` | Thu hồi phiên/token theo hợp đồng | Website → MiniShop |
| 4 | `GET /products` | Danh sách, lọc, phân trang, cache | Website → MiniShop |
| 5 | `GET /products/{id}` | Chi tiết sản phẩm | Website → MiniShop |
| 6 | `POST /products` | Tạo sản phẩm | Admin → MiniShop |
| 7 | `PATCH /products/{id}` | Sửa giá/thông tin | Admin → MiniShop |
| 8 | `POST /products/{id}/images` | Upload ảnh sản phẩm | Admin → MiniShop |
| 9 | `GET /inventory/{sku}` | Xem tồn kho khả dụng | Website/admin → MiniShop |
| 10 | `POST /inventory/reservations` | Giữ hàng cho đơn | Order service → Inventory service |
| 11 | `DELETE /inventory/reservations/{id}` | Giải phóng hàng khi hủy/thất bại | Order service → Inventory service |
| 12 | `POST /carts` | Tạo giỏ | Buyer → MiniShop |
| 13 | `POST /carts/{id}/items` | Thêm sản phẩm vào giỏ | Buyer → MiniShop |
| 14 | `GET /carts/{id}` | Đọc giỏ và tổng tiền | Buyer → MiniShop |
| 15 | `DELETE /carts/{id}/items/{sku}` | Bỏ một sản phẩm khỏi giỏ | Buyer → MiniShop |
| 16 | `POST /orders` | Chốt giỏ, tạo đơn, chống retry trùng | Buyer → MiniShop |
| 17 | `GET /orders/{id}` | Đọc trạng thái đơn | Buyer/admin → MiniShop |
| 18 | `POST /orders/{id}/cancel` | Hủy đơn trước khi thanh toán hoàn tất | Buyer → MiniShop |
| 19 | `POST /payments/intents` | MiniShop yêu cầu ví tạo giao dịch | MiniShop → Ví ABC |
| 20 | `POST /webhooks/wallet-abc` | Ví báo kết quả thanh toán | Ví ABC → MiniShop |

API #19 và #20 thuộc **hai hệ thống khác nhau** dù được liệt kê trong cùng luồng. Phần [service-to-service](../06-service-to-service/README.md) giải thích ranh giới này. Endpoint nội bộ #10–11 không nhất thiết public; quyền truy cập của chúng phải được xác định theo kiến trúc thật.

## 1.2. Bộ case QA phải cân nhắc khi thiết kế test API

Một QA không chạy mọi mục dưới đây cho mọi endpoint. Họ chọn theo **hợp đồng, rủi ro và loại API**, rồi ghi lý do mục nào không áp dụng. Ví dụ `GET /products` không có transaction rollback; `POST /orders` lại rất cần kiểm tra retry, concurrency và dữ liệu liên service.

Để đi từ danh sách chủ đề đến **test có bước, dữ liệu, expected và oracle**, xem [casebook MiniShop](casebook.md) và [12 tình huống nâng cao](advanced-scenarios.md). Casebook có bảng quyết định idempotency, biên `quantity`/`pageSize`, phân quyền, state transition và case hoàn chỉnh; các tình huống nâng cao đi sâu vào token, cache, rate limit, upload, transaction, timeout ví, concurrency, contract và CI. Mỗi bài đánh dấu rõ phần chạy được với demo và phần cần hợp đồng/môi trường thật.

| Nhóm | Case MiniShop cần thiết kế | Bằng chứng/điều kiện để kết luận |
| --- | --- | --- |
| Request hợp lệ | Buyer tạo giỏ, thêm `SKU-RED` số lượng 2 | Method, path, headers, body đúng; response và giỏ đọc lại khớp |
| Input data | Thiếu `sku`, `quantity` là chuỗi/null, field lạ, JSON lỗi | Mã lỗi và field lỗi theo spec; không có side effect |
| Giá trị biên | Số lượng 0/1/2/3 khi tồn kho 2; ảnh đúng 5 MiB và lớn hơn 5 MiB | Biên được lấy từ quy tắc đã xác nhận; không dùng số tùy ý |
| Tài nguyên không tồn tại | `GET /products/{id}` với ID chưa có; hủy đơn không có | 404 hoặc mã đã thỏa thuận; không lộ dữ liệu khác |
| Xác thực token | Không token, sai token, hết hạn, token bị thu hồi, refresh token dùng lại | 401/luồng refresh đúng hợp đồng; token không lộ trong log |
| Phân quyền chức năng | Buyer gọi `POST /products` | Từ chối và sản phẩm không được tạo |
| Phân quyền theo đối tượng | U-102 đọc/hủy đơn của U-101 | Bị từ chối theo chính sách 403 hoặc 404; không rò rỉ trạng thái/giá |
| Bảo mật theo property | Buyer sửa giá hoặc `status: PAID` trong body tạo đơn | Field nhạy cảm bị bỏ qua hoặc từ chối; giá tính từ server |
| Response/contract | `POST /orders` trả `orderId`, `status`, tổng tiền đúng kiểu; error có mã ổn định | Kiểm schema **và** giá trị nghiệp vụ, không chỉ status |
| Danh sách & paging | Trang 1/2, rỗng, cuối danh sách, `pageSize=0/50/51`, filter kết hợp | Không trùng/thiếu item giữa trang; thứ tự ổn định |
| Cache | Giá sản phẩm đổi nhưng `GET /products` còn cache | TTL/invalidation theo hợp đồng; không cache dữ liệu riêng tư sai người |
| Bất đồng bộ | Tạo payment intent trả pending; callback đến sau | Không đánh dấu PAID trước sự kiện thành công đã xác thực |
| Timeout & phục hồi | MiniShop timeout khi gọi ví; ví xử lý xong rồi mới trả | Truy vấn trạng thái/đối soát trước retry; không thu tiền hai lần |
| Gửi lại/idempotency | `POST /orders` cùng key/payload 2 lần; cùng key payload khác | Một order/một reservation; trường hợp khác payload trả 409 theo demo |
| Concurrency | Hai buyer cùng mua 2 chiếc khi tồn kho chỉ 2 | Tổng số lượng giữ/bán không vượt 2; kết quả cuối nhất quán |
| Transaction & rollback | Tạo order thành công nhưng giữ hàng thất bại; thanh toán thất bại | Không có đơn “PAID” thiếu hàng; hoàn tác hoặc bù trừ có bằng chứng |
| Tính nhất quán dữ liệu | So sánh giỏ, đơn, reservation, payment record | Cùng `orderId`, số tiền, tiền tệ; không có bản ghi mồ côi |
| Rate limiting | Gọi login/checkout vượt ngưỡng demo đã cấu hình | 429, header/thời gian retry nếu có trong hợp đồng; không khóa nhầm user khác |
| Hiệu năng | `GET /products` và checkout tại tải mục tiêu | p95/p99 và tỉ lệ lỗi theo SLO **đã thỏa thuận**; không đặt ngưỡng 200 ms tùy ý |
| File/image upload | JPEG/PNG đúng loại, sai MIME, file hỏng, quá 5 MiB, tên nguy hiểm | File thực được lưu/đọc được; không chỉ tin extension hoặc Content-Type client gửi |
| Đối soát nhiều API | Đơn `PAID` nhưng ví báo failed; webhook lặp/đến sai thứ tự | Ledger/order/payment nhất quán; cảnh báo và cách xử lý sai lệch |
| Dọn dữ liệu sau test | Hủy đơn pending, giải phóng reservation, xóa ảnh/sản phẩm test | So sánh trước/sau; không dọn trước khi thu đủ evidence |
| CI/CD regression | PR đổi logic khuyến mãi/checkout | Smoke/contract/critical flow chạy lặp, fail có log tái hiện được |

**Ví dụ case cụ thể — ORD-IDEM-01:** Tạo giỏ 2 áo, gửi `POST /orders` với key `run-001`, nhận `201` rồi gửi lại **cùng payload và key**. Expected theo hợp đồng đầy đủ: hai response cùng `orderId`, một order, một reservation, tổng tiền 240.000 VND, không có hai giao dịch ví. Playwright/Postman demo hiện chứng minh **một order và stock giảm một lần**; demo chưa có reservation/payment intent để chứng minh hai mục còn lại. Biến thể khó hơn là **server đã tạo đơn nhưng response đầu bị mất**: dùng fault injection ở proxy hoặc test harness, rồi retry cùng key; đối chiếu `orderId` trả ở lần hai với dữ liệu server qua cart/key/correlation ID. Không được giả vờ một request hoàn tất bình thường đã kiểm kịch bản timeout. Cả hai biến thể cần dữ liệu test cô lập và kiểm tra trạng thái server, vì hai response giống nhau chưa chứng minh chỉ có một đơn.

Từ case này rút ra ba kỹ thuật: **phân vùng tương đương** (key mới/cũ, payload giống/khác), **bảng quyết định** (key × payload × kết quả request trước) và **chuyển trạng thái** (`PENDING_PAYMENT` → `PAID`/`FAILED`). Đây là cách dùng kỹ thuật thiết kế test theo [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf), không phải công thức phải áp cho mọi endpoint. `POST` có thể dùng idempotency key theo hợp đồng ứng dụng; tính idempotent của method theo [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) là khái niệm khác.

## 1.3. Template và quy trình theo quy mô team

Xem [template có ví dụ MiniShop](templates.md): manual test case, automation case, bug report, báo cáo chạy và báo cáo phát hành. Một QA solo có thể giữ case ngắn ngay trong ticket; team nhiều QA cần ID, owner, review và traceability chung; tổ chức nhiều service cần contract, môi trường và báo cáo rủi ro liên team. Mức tài liệu tăng theo nhu cầu phối hợp và rủi ro, không theo số trang.

## 1.4. Chọn công cụ

Xem [bảng chọn công cụ](tools.md). Với MiniShop, Postman giúp khám phá luồng và trao đổi với dev; Playwright phù hợp regression API có code trong CI; Newman chạy collection v2.1 đã export; Pact phù hợp khi hai team giữ contract riêng; k6 dùng cho tải theo mục tiêu hiệu năng. Công cụ được chọn theo ngôn ngữ team, khả năng bảo trì, độ ổn định môi trường và mục tiêu test.

## Nguồn chính

[RFC 9110 — HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html) · [ISTQB CTFL v4.0.1](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) · [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) · [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/).

---

[🏠 Trang chủ](../README.md) · [Đọc tiếp: Casebook MiniShop →](casebook.md) · [Phần 2: Playwright API Automation →](../02-playwright/README.md)
