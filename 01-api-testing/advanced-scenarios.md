# 12 Tình Huống Nâng Cao: Test Trạng Thái Cuối, Không Chỉ Response

![Bản đồ 4 Lớp Kiểm thử Bảo mật API trong MiniShop](../assets/map-03-api-security-bola-rbac-mass-assignment.svg)

> [!NOTE]
> **Cách đọc ký hiệu trạng thái:**
> - **Demo có test chạy được:** Đã có endpoint và test trong `02-playwright/example-repo` (nhưng vẫn nêu rõ giới hạn so với production).
> - **Thiết kế (cần môi trường/contract thật):** Đã xác định rủi ro, cách kích thích và oracle, cần hệ thống/SLO thật chốt expected trước khi chạy.

Bắt đầu từ [Casebook checkout](casebook.md) nếu muốn xem kỹ thuật partition, boundary và decision table trước.

## Tổng quan nhanh 12 tình huống

| # | Tình huống | Nhóm rủi ro | Trạng thái trên Demo |
| --- | --- | --- | --- |
| 1 | [Token bị xoay trong lúc khách checkout](#1-token-bị-xoay-trong-lúc-khách-checkout) | Auth & Session | Một phần (`AUTH-LIFE-01`, `AUTH-LOGOUT-01`) |
| 2 | [Buyer đổi `orderId` trong URL](#2-buyer-đổi-orderid-trong-url) | Security (OWASP API1 / BOLA) | Demo chạy được (`AUTH-BOLA-01`, `AUTH-BOLA-02`) |
| 3 | [Buyer gửi giá và trạng thái tự chế](#3-buyer-gửi-giá-và-trạng-thái-tự-chế) | Security (Mass Assignment) | Demo chạy được (`ORD-SEC-01`) |
| 4 | [Cache giữ giá cũ sau khi admin sửa](#4-cache-giữ-giá-cũ-sau-khi-admin-sửa) | Consistency & Caching | Thiết kế (demo không có cache) |
| 5 | [Rate limit không làm người dùng khác bị khóa](#5-rate-limit-không-làm-người-dùng-khác-bị-khóa) | Resilience & Abuse | Thiết kế (demo chưa có limiter) |
| 6 | [Upload ảnh đúng MIME nhưng nội dung hỏng](#6-upload-ảnh-đúng-mime-nhưng-nội-dung-hỏng) | Input Validation & Storage | Thiết kế (demo chưa có upload) |
| 7 | [Order commit rồi Inventory từ chối giữ hàng](#7-order-commit-rồi-inventory-service-từ-chối-giữ-hàng) | Distributed Transaction / Saga | Thiết kế (demo 1 process) |
| 8 | [Provider timeout nhưng đã tạo payment intent](#8-provider-timeout-nhưng-đã-tạo-payment-intent) | Timeout & Recovery | Thiết kế (cần proxy fault injection) |
| 9 | [Hai buyer tranh stock cuối](#9-hai-buyer-tranh-stock-cuối) | Concurrency / Oversell | Một phần (`INV-RACE-01` trên 1 process) |
| 10 | [Paging khi catalog thay đổi giữa hai trang](#10-paging-khi-catalog-thay-đổi-giữa-hai-trang) | Pagination & Consistency | Một phần (`CAT-PAGE-01`, `CAT-PAGE-02`) |
| 11 | [Provider đổi contract mà không báo consumer](#11-provider-đổi-contract-mà-không-báo-consumer) | Contract Testing | Thiết kế (cần OpenAPI/Pact) |
| 12 | [Regression CI xanh nhưng dữ liệu test không được dọn](#12-regression-ci-xanh-nhưng-dữ-liệu-test-không-được-dọn) | Test Isolation & CI Hygiene | Một phần (cleanup kiểm stock phục hồi) |

---

## 1. Token bị xoay trong lúc khách checkout

- **Tình huống:** Buyer mở trang giỏ lâu, access token hết hạn đúng lúc bấm checkout.
- **Setup:** Token có vòng đời ngắn bằng clock fixture; cart thuộc `U-101`.
- **Kích thích:** Dùng access token cũ → gọi `POST /auth/refresh` → retry request checkout.
- **Kiểm tra (Oracle):** Request cũ trả `401`; refresh cấp cặp token mới; refresh token cũ dùng lại bị từ chối (`401`); order chỉ được tạo một lần và thuộc `U-101`.
- **Câu hỏi cần chốt:** Request đầu có đến server trước khi client nhận `401` không? Refresh token có expiry/revocation riêng không?
- **Phạm vi Demo:** Đã kiểm token rotation và logout revocation (`AUTH-LIFE-01`, `AUTH-LOGOUT-01`); chưa có clock fixture cho expiry.

## 2. Buyer đổi `orderId` trong URL

- **Tình huống:** `U-102` đoán ID đơn của `U-101` ([OWASP API1 — BOLA](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/)).
- **Kích thích:** `U-102` gọi `GET /orders/{id}` và `POST /orders/{id}/cancel`.
- **Kiểm tra (Oracle):** Demo trả `404` để không lộ sự tồn tại, không rò rỉ giá/trạng thái, không hủy đơn; sau đó **đọc lại bằng owner `U-101`** để xác nhận đơn vẫn `PENDING_PAYMENT` và owner vẫn hủy được.
- **Điểm dễ xanh giả:** Chỉ assert `404` mà không đọc lại bằng owner. Cùng role `buyer` vẫn có thể vi phạm object-level authorization.
- **Phạm vi Demo:** Đã tự động hóa đầy đủ ở `AUTH-BOLA-01` và `AUTH-BOLA-02`.

## 3. Buyer gửi giá và trạng thái tự chế

- **Tình huống:** Body `POST /orders` bị chèn thêm `totalAmount: 1`, `status: "PAID"`, `owner: "U-102"` (Mass Assignment / OWASP API3).
- **Kiểm tra (Oracle):** Server tự tính tiền từ catalog + cart, bỏ qua hoặc từ chối property nhạy cảm; đọc lại order/ledger để xác nhận `totalAmount = 240.000`, `status = PENDING_PAYMENT`, `owner = U-101`.
- **Câu hỏi contract:** Field lạ nên trả `422` hay bị bỏ qua? Cả hai đều có thể hợp lệ nếu đã thống nhất; không tự đặt expected.
- **Phạm vi Demo:** Demo server bỏ qua field lạ; test `ORD-SEC-01` xác nhận giá, owner và trạng thái không bị thay đổi.

## 4. Cache giữ giá cũ sau khi admin sửa

- **Tình huống:** Admin đổi áo đỏ `120.000 → 130.000 VND`; `GET /products` còn trả giá cũ, vậy checkout tính giá nào?
- **Setup:** Cache có TTL/version được cấu hình rõ và test data riêng.
- **Kích thích:** Đọc catalog → `PATCH /products/{id}` đổi giá → đọc lại catalog/chi tiết → tạo order.
- **Kiểm tra (Oracle):** Invalidation/ETag/TTL khớp contract; số tiền order tuân đúng quy tắc chốt giá tại thời điểm quy định; cache không trộn dữ liệu giữa các user.
- **Phạm vi Demo:** Demo không có lớp cache, nên chỉ kiểm `PATCH` + read-back chứ chưa kết luận cache đúng.

## 5. Rate limit không làm người dùng khác bị khóa

- **Tình huống:** Bot gọi `POST /auth/login` liên tục; buyer hợp lệ `U-102` vẫn cần checkout bình thường.
- **Setup:** Chốt ngưỡng, cửa sổ thời gian, khóa giới hạn (theo IP / user / API) và môi trường test tách biệt.
- **Kích thích:** Gửi vừa dưới, đúng và vượt ngưỡng; đổi identity; chờ cửa sổ reset.
- **Kiểm tra (Oracle):** Trả `429`, kèm `Retry-After` nếu contract quy định; không xử lý side effect cho request bị chặn; không khóa nhầm user khác.
- **Tránh lỗi:** Không test bằng một vòng lặp đơn giản bỏ qua cửa sổ thời gian hoặc identity. Demo chưa có rate limiter (các ngưỡng là `OPEN QUESTION`).

## 6. Upload ảnh đúng MIME nhưng nội dung hỏng

- **Tình huống:** Client gửi `Content-Type: image/png` cho một file không phải ảnh PNG.
- **Setup:** Tài khoản admin test, storage sandbox cô lập.
- **Bộ biên:** File 0 byte; JPEG/PNG hợp lệ; đúng `5 MiB`; `5 MiB + 1 byte`; extension/MIME giả; tên file path traversal `../avatar.png`; ảnh bị cắt hỏng (decode lỗi).
- **Kiểm tra (Oracle):** Xác thực loại file bằng magic bytes/decode thực tế, kích thước thật, quyền admin, storage metadata và URL đọc lại an toàn; file bị từ chối không để lại object mồ côi trên storage.
- **Phạm vi Demo:** `POST /products/{id}/images` nằm trong 20 endpoint thiết kế nhưng chưa triển khai trên demo server.

## 7. Order commit rồi Inventory service từ chối giữ hàng

- **Tình huống:** Order service đã ghi row vào DB, sau đó Inventory service trả `5xx`.
- **Fault injection:** Fake Inventory trả `5xx` ở hai điểm khác nhau: **trước khi ghi** và **sau khi ghi** — mỗi điểm là một case riêng.
- **Kiểm tra (Oracle):** Order không bao giờ chuyển `PAID`; trạng thái order và reservation cuối cùng nhất quán; retry/bù trừ có idempotency; có alert và audit trace.
- **Phân biệt quan trọng:** Rollback dùng được trong một transaction DB đơn lẻ; cross-service cần **compensation / saga** theo kiến trúc. Demo trừ stock trong cùng 1 process nên không chứng minh case này.

## 8. Provider timeout nhưng đã tạo payment intent

- **Tình huống:** MiniShop gọi ví ABC; ví đã commit `paymentId` nhưng response bị mất trên mạng.
- **Kích thích:** Dùng proxy cắt response sau commit, sau đó kích hoạt MiniShop retry.
- **Kiểm tra (Oracle):** MiniShop dùng lại cùng provider idempotency key/payload hoặc gọi query status để lấy lại `paymentId` cũ; không tạo hai giao dịch có thể thu tiền; order/ledger/stock cuối khớp nhau.
- **Cần chốt provider contract:** Key scope/TTL, query API, cách phân biệt timeout với failure, retry/backoff. Chỉ bắt `504` ở MiniShop là chưa đủ. Xem thêm [Phần 6: Hai service giao tiếp](../06-service-to-service/README.md).

## 9. Hai buyer tranh stock cuối

- **Tình huống:** Tồn kho còn 2 áo, `U-101` và `U-102` cùng checkout `quantity = 2` tại một thời điểm.
- **Kích thích:** Dùng barrier đồng bộ để hai request chạm bước reserve cùng lúc trên hệ thống nhiều instance, chạy lặp đủ số lần đã chốt.
- **Kiểm tra (Oracle):** Tổng số lượng bán/giữ không vượt 2; một request thành công (`201`) và một request thất bại theo contract (`409`); không có order mồ côi; stock cuối hợp lệ (`0`).
- **Phạm vi Demo:** `INV-RACE-01` dùng `Promise.all` kiểm bất biến trên 1 process Node; nó **không** tái hiện race condition của database transaction hay distributed lock.

## 10. Paging khi catalog thay đổi giữa hai trang

- **Tình huống:** Client đọc trang 1, ngay sau đó admin thêm sản phẩm mới trước khi client đọc trang 2; offset paging có thể làm trùng hoặc sót item.
- **Kích thích:** Ghi tập ID trang 1 → chèn product mới → đọc trang 2.
- **Kiểm tra (Oracle):** Nếu contract cam kết snapshot/cursor thì không được trùng/thiếu; nếu chỉ cam kết offset paging thì ghi rõ giới hạn nhất quán và không báo bug sai giả định.
- **Với dataset tĩnh:** Vẫn cần kiểm biên `pageSize = 0 / 1 / 50 / 51`, sort ổn định theo `id`, `total` và trang rỗng (`CAT-PAGE-01`, `CAT-PAGE-02`).

## 11. Provider đổi contract mà không báo consumer

- **Tình huống:** Ví ABC đổi kiểu `amount` từ integer sang string hoặc bỏ field `paymentId`.
- **Kiểm tra (Oracle):** Consumer/provider contract test phát hiện breaking change ngay trước khi deploy; đồng thời thử thêm field optional và version mới để tránh test quá cứng (brittle).
- **Giới hạn của contract test:** Sau khi contract xanh, vẫn cần chạy sandbox kiểm chữ ký, callback, tiền và đối soát. [OpenAPI](https://spec.openapis.org/oas/latest.html) mô tả giao diện; [Pact](https://docs.pact.io/) là một lựa chọn cho consumer/provider verification.

## 12. Regression CI xanh nhưng dữ liệu test không được dọn

- **Tình huống:** `ORD-02` pass nhưng bước hủy đơn (cleanup) bị fail; lần chạy tiếp theo stock từ 2 tụt về 0 làm cả bộ test đỏ dây chuyền.
- **Kiểm tra (Oracle):** Xem kết quả cleanup là một phần của verdict, không phải bước phụ; ghi rõ order/cart/key còn tồn và owner xử lý.
- **Thiết kế CI:** Dùng dữ liệu/tenant cô lập; lưu ý cờ `--bail` giúp dừng sớm nhưng có thể bỏ qua folder Cleanup, nên cần thêm teardown hook/job dọn theo cart/key và audit cuối run.
- **Phân biệt hiệu năng:** Ngưỡng `p95/p99` và error-rate gate phải lấy từ SLO đã thỏa thuận và đo bằng công cụ tải (như k6) ở môi trường phù hợp; Playwright/Newman smoke xanh không chứng minh khả năng chịu tải.

---

> [!TIP]
> **Cách dùng 12 tình huống:** Chọn theo rủi ro thực tế của từng endpoint → gắn nguồn expected → thiết kế cách kích thích lỗi và oracle độc lập → sau đó mới quyết định manual hay automation. Các case chưa đủ môi trường hoặc quyền vẫn giữ trạng thái `PROPOSED / BLOCKED`, không cộng vào verified coverage.

**Tham khảo chuẩn:** [ISTQB CTFL v4.0.1](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) · [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/).

---

[← Casebook MiniShop](casebook.md) · [🏠 Trang chủ](../README.md) · [Đọc tiếp: Template QA →](templates.md)
