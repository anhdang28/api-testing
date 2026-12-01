# 12 tình huống nâng cao: test trạng thái cuối, không chỉ response

Mỗi thẻ dưới đây là một **thiết kế test** cho MiniShop. `Có thể chạy` nghĩa là demo có endpoint/fixture; các mục còn lại cần product, kiến trúc hoặc SLO thật chốt expected. Không có số PASS giả. Bắt đầu từ [casebook checkout](casebook.md) nếu muốn xem kỹ thuật partition/decision table trước.

## 1. Token bị xoay trong lúc khách checkout

**Tình huống:** Buyer mở trang giỏ lâu, access token hết hạn đúng lúc bấm checkout. **Setup:** token có vòng đời ngắn bằng clock fixture, cart thuộc U-101. **Kích thích:** dùng access token cũ → refresh token → retry request. **Kiểm:** request cũ `401`, refresh cấp cặp token mới, refresh cũ dùng lại bị từ chối, order chỉ được tạo một lần và thuộc U-101. **Câu hỏi cần chốt:** request đầu có đến server trước khi client nhận `401` không, refresh token có expiry/revocation riêng không? Demo hiện kiểm rotation, chưa có clock fixture cho expiry.

## 2. Buyer đổi `orderId` trong URL

**Tình huống:** U-102 đoán ID đơn của U-101. **Kích thích:** U-102 gọi `GET /orders/{id}` rồi `POST /orders/{id}/cancel`. **Kiểm:** demo trả `404`, không lộ giá/trạng thái, không hủy đơn; U-101 vẫn đọc/hủy được. **Không đủ:** chỉ kiểm 404 mà không đọc lại bằng owner. Đây là kiểm object-level authorization; role buyer giống nhau vẫn có thể sai quyền. [OWASP API1](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/).

## 3. Buyer gửi giá và trạng thái tự chế

**Tình huống:** body tạo đơn chứa `totalAmount: 1`, `status: "PAID"`, `owner: "U-102"`. **Kiểm:** server tính tiền từ catalog và cart, không dùng property nhạy cảm từ client; đọc lại order/ledger để xác nhận. **Câu hỏi contract:** field lạ bị `422` hay bỏ qua? Cả hai có thể hợp lệ nếu đã thống nhất; không tự đặt expected. Demo server hiện bỏ qua field lạ, nên test trên demo phải kiểm **không đổi giá/owner/status**, không kỳ vọng 422.

## 4. Cache giữ giá cũ sau khi admin sửa

**Tình huống:** Admin đổi áo đỏ 120.000→130.000 VND; `GET /products` còn giá cũ, checkout tính giá nào? **Setup:** cache có TTL/version được cấu hình và test data riêng. **Kích thích:** đọc catalog → PATCH giá → đọc catalog/chi tiết → tạo order. **Kiểm:** invalidation/ETag/TTL theo contract; amount order theo quy tắc chốt giá tại thời điểm nào; không trộn cache giữa user. **Gap:** demo không có cache, vì thế test demo chỉ kiểm PATCH/read-back, không kết luận cache đúng.

## 5. Rate limit không làm người dùng khác bị khóa

**Tình huống:** bot gọi login liên tục; buyer U-102 vẫn cần checkout. **Setup:** chốt ngưỡng, cửa sổ, key giới hạn theo IP/user/API và môi trường test. **Kích thích:** gửi vừa dưới, đúng và vượt ngưỡng; đổi identity; chờ cửa sổ reset. **Kiểm:** `429`, `Retry-After` nếu contract có, không xử lý side effect cho request bị chặn, không khóa nhầm user khác. **Không test bằng** một vòng lặp không kiểm thời gian/identity. Demo chưa có limiter; các con số là Q.

## 6. Upload ảnh đúng MIME nhưng nội dung hỏng

**Tình huống:** client đặt `Content-Type: image/png` cho file không phải PNG. **Setup:** product admin test, storage sandbox. **Bộ biên:** file 0 byte; JPEG/PNG hợp lệ; đúng 5 MiB; 5 MiB+1 byte; extension/MIME giả; tên `../avatar.png`; ảnh decode lỗi. **Kiểm:** loại file bằng byte/decode, kích thước thật, quyền admin, storage metadata, URL đọc lại an toàn; file bị từ chối không để object mồ côi. **Gap:** endpoint upload trong danh mục 20 API nhưng demo chưa triển khai.

## 7. Order commit rồi Inventory service từ chối giữ hàng

**Tình huống:** Order service tạo row, Inventory trả 5xx. **Fault injection:** fake Inventory trả 5xx sau khi ghi hoặc trước khi ghi, mỗi vị trí là một case. **Kiểm:** order không chuyển `PAID`; reservation/order cuối nhất quán; retry/bù trừ có idempotency; alert và audit trace. **Khác biệt:** rollback được trong một transaction DB, còn cross-service cần compensation/saga theo kiến trúc. Demo trừ stock trong một process, nên không chứng minh case này.

## 8. Provider timeout nhưng đã tạo payment intent

**Tình huống:** MiniShop gọi ví ABC, ví commit `paymentId` nhưng response mất. **Kích thích:** proxy cắt response sau commit; MiniShop retry. **Kiểm:** cùng provider key/payload hoặc query status lấy lại `paymentId` cũ; không tạo hai giao dịch có thể thu tiền; order/ledger/stock cuối khớp. **Cần provider contract:** key scope/TTL, query API, cách báo timeout, retry/backoff. Chỉ bắt 504 ở MiniShop không đủ. Xem [bài toán hai service](../06-service-to-service/README.md).

## 9. Hai buyer tranh stock cuối

**Tình huống:** còn 2 áo, U-101 và U-102 đều checkout quantity=2. **Kích thích:** barrier cho hai request tới bước reserve cùng lúc (trên hệ thống nhiều instance), chạy lặp theo số lần đã chốt. **Kiểm:** tổng quantity bán/giữ không vượt 2, một request thắng và một request fail theo contract, không có order orphan, stock cuối hợp lệ. Demo `Promise.all` kiểm bất biến trong một process; nó **không** tái hiện race của DB/distributed lock.

## 10. Paging khi catalog thay đổi giữa hai trang

**Tình huống:** QA đọc trang 1 rồi admin thêm sản phẩm trước trang 2; offset paging có thể trùng/thiếu item. **Kích thích:** ghi ID trang 1, chèn product, đọc trang 2. **Kiểm:** nếu contract hứa snapshot/cursor thì không trùng/thiếu; nếu chỉ hứa offset paging thì ghi rõ giới hạn nhất quán và không báo bug dựa trên giả định snapshot. Với dataset tĩnh, vẫn phải kiểm `pageSize=0/1/50/51`, sort ổn định, total và trang rỗng.

## 11. Provider đổi contract mà không báo consumer

**Tình huống:** ABC đổi `amount` từ integer sang string hoặc bỏ `paymentId`. **Kiểm:** contract test consumer/provider phát hiện field bắt buộc/kiểu sai trước deploy; thử thêm field optional và version mới để tránh test quá cứng. **Sau contract test:** vẫn phải chạy sandbox để kiểm signature, callback, tiền và đối soát. [OpenAPI](https://spec.openapis.org/oas/latest.html) mô tả giao diện; [Pact](https://docs.pact.io/) là một lựa chọn cho consumer/provider verification.

## 12. Regression CI xanh nhưng dữ liệu test không được dọn

**Tình huống:** `ORD-02` pass, request hủy fail, lần chạy sau stock từ 2 còn 0. **Kiểm:** report cleanup là một phần verdict, không chỉ bước phụ; ghi order/cart/key còn tồn và owner xử lý. **CI:** seed/isolated tenant, `--bail` tránh fail dây chuyền nhưng có thể bỏ qua Cleanup; thêm job/hook dọn theo cart/key và audit cuối run. **Hiệu năng:** đặt p95/p99 và error-rate gate từ SLO đã thỏa thuận, chạy k6/load suite ở môi trường phù hợp; một Playwright/Newman smoke xanh không chứng minh tải.

**Cách dùng 12 thẻ:** chọn theo rủi ro của endpoint, gắn nguồn expected, định nghĩa cách kích thích lỗi và oracle độc lập, rồi mới quyết định manual/automation. Test chưa có môi trường hoặc quyền vẫn là **proposed/blocked**, không cộng vào verified coverage. [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf) cung cấp kỹ thuật thiết kế; [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/) giúp tìm rủi ro bảo mật.
