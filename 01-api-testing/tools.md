# 1.4. Chọn công cụ API testing theo bài toán

## Tình huống

MiniShop có ba nhu cầu khác nhau: QA cần **khám phá** một endpoint mới, team cần **regression** checkout mỗi PR, và vận hành cần biết API có chịu được cao điểm bán hàng. Một công cụ không giải tốt cả ba việc.

| Công cụ | Hợp khi | Cần cân nhắc | Ví dụ MiniShop |
| --- | --- | --- | --- |
| **curl / HTTP client nhẹ** | Debug request đơn lẻ, tái hiện nhanh, kiểm tra headers | Dễ thiếu assertion và lưu vết khi bộ test lớn | Gửi lại đúng request tạo đơn với key cũ |
| **Postman** | QA manual hoặc team hỗn hợp cần chia sẻ collection, environment, script | Collection lớn dễ khó review diff; secret và biến môi trường phải quản lý kỹ | Khám phá giỏ → đơn → payment intent |
| **Newman** | Đã có collection Postman JSON v2.1, cần chạy local/CI | Không hỗ trợ collection v3; check version trước khi chọn | Chạy regression collection checkout trong CI |
| **Postman CLI** | Collection mới, workflow Postman hiện hành và CI | Cách chạy/đăng nhập khác Newman; cân nhắc chi phí và chính sách team | Chạy collection v3 hoặc nội dung Postman mới |
| **Playwright API** | Team TypeScript/JavaScript, cần test versioned cùng code và CI; có thể kết hợp UI | Cần kỹ năng code và fixture/data cleanup tốt | Kiểm tra retry đơn và đọc lại trạng thái |
| **REST Assured** | Backend Java, tester/dev quen JVM, test sát code service | Thêm stack Java nếu team không dùng Java | Test Order service trong repo backend Java |
| **pytest + HTTP client** | Team Python và cần fixture/parametrize linh hoạt | Cần tự chọn HTTP client, schema library, report | Test data matrix cho validation |
| **Pact** | Consumer và provider do hai team phát triển, cần phát hiện breaking change sớm | Contract không thay thế test end-to-end, auth hay nghiệp vụ | MiniShop ↔ ví ABC kiểm request/response đã thỏa thuận |
| **k6** | Cần đo tải, p95/p99 và tỉ lệ lỗi theo SLO | Không dùng tải cao trên môi trường chung khi chưa điều phối | Mô phỏng cao điểm `GET /products`/checkout |

### Quyết định theo quy mô và năng lực QA

| Team | Bộ công cụ khởi đầu hợp lý | Khi nào nâng cấp |
| --- | --- | --- |
| 1–2 QA, ít API, chưa có CI | Postman + collection nhỏ + template case/bug | Khi regression lặp nhiều, thêm runner và review collection trong Git |
| Team JS/TS, release liên tục | Postman để khám phá; Playwright API cho test lặp trong CI | Thêm contract test khi tách service/team; k6 khi có SLO tải |
| Team Java/backend lớn | REST Assured gần service; Postman cho điều tra | Contract verification và pipeline theo service |
| Nhiều service, payment/rủi ro cao | Contract + test tích hợp + đối soát + load test có mục tiêu | Tăng observability, dữ liệu cô lập và gate theo rủi ro |

Đây là **khuyến nghị suy ra từ đặc tính công cụ**, không phải bảng xếp hạng thị trường. Chọn sau khi xem: ngôn ngữ hệ thống, quyền truy cập môi trường, độ khó setup data, thời gian bảo trì, khả năng CI và kỹ năng của QA. Người mới có thể bắt đầu bằng Postman; QA biết code có thể sớm chuyển critical regression sang Playwright/pytest/REST Assured tùy stack.

**Nguồn:** [Postman test scripts](https://learning.postman.com/docs/tests-and-scripts/write-scripts/test-scripts) · [Newman](https://learning.postman.com/docs/collections/using-newman-cli/installing-running-newman) · [Postman CLI so với Newman](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli) · [Playwright API](https://playwright.dev/docs/api-testing) · [REST Assured](https://rest-assured.io/docs/usage/) · [Pact](https://docs.pact.io/) · [k6](https://grafana.com/docs/k6/latest/testing-guides/api-load-testing/).

---

[← Template QA](templates.md) · [🏠 Trang chủ](../README.md) · [Phần 2: Playwright API Automation →](../02-playwright/README.md)
