# 2. Playwright API automation: biến nghi ngờ thành test có oracle

![Bản đồ Idempotency Key, Conflict 409 và Concurrency Tranh Tồn kho Cuối](../assets/map-02-idempotency-concurrency-and-double-order.svg)

## Câu chuyện

Hai response `201` cùng `orderId` trông có vẻ ổn. Nhưng nếu server vô tình ghi thêm một order ẩn, test chỉ so response vẫn xanh. Vì vậy case [ORD-02](../01-api-testing/casebook.md) kiểm ba lớp: response, **audit count theo cart** và tồn kho. Test được viết bằng Playwright ở [repo mẫu chạy được](example-repo/README.md).

## Chọn lớp test trước khi viết code

| Lớp | Câu hỏi MiniShop | Môi trường, tốc độ và giới hạn |
| --- | --- | --- |
| Component/service | Order service từ chối key trùng payload khác? | Nhanh, fake dependency; không chứng minh ví thật hoạt động |
| API integration | Cart → order → inventory có nhất quán? | Chạy trên MiniShop demo; cần reset dữ liệu và oracle side effect |
| API end-to-end sandbox | Order → ví ABC → webhook → ledger? | Gần nghiệp vụ thật; chậm, phụ thuộc sandbox và contract hai team |
| Load/chaos | Checkout chịu tải và provider timeout? | Dùng công cụ/môi trường riêng; không suy từ một Playwright test |

Playwright dùng `APIRequestContext` cho HTTP request, test runner cho assertion, fixture, report và CI. `request` fixture trong test này không mở browser. Khi test UI có thể dùng API để setup data; phải kiểm rõ context/cookie nào được chia sẻ. [Tài liệu Playwright API testing](https://playwright.dev/docs/api-testing).

## Repo ví dụ hiện có gì?

```text
example-repo/
├── demo-server.mjs                 # MiniShop in-memory, chỉ để học/test
├── demo-server.contract.test.mjs   # 5 contract smoke bằng Node, không cần mở port
├── package.json                    # Playwright pin version
├── package-lock.json               # Lockfile cho npm ci trên CI
├── playwright.config.ts            # baseURL, webServer, workers=1
├── tsconfig.json                   # strict typecheck, noEmit
├── verification.md                 # Log chạy kiểm chứng thực tế trên local demo
└── tests/
    ├── support.ts                  # login, reset demo, cart setup
    ├── auth.spec.ts                # token rotation, logout revocation, BOLA read & cancel
    ├── orders.spec.ts              # retry, conflict 409, boundary stock, mass assignment, cleanup
    ├── products.spec.ts            # paging, 404, buyer bị chặn + verify 404
    ├── concurrency.spec.ts         # hai buyer tranh stock cuối + 1 buyer bắn Promise.all trùng Idempotency-Key
    └── webhook.spec.ts             # HMAC signature, replay, mismatch, duplicate, PAID cancel guard
```

**Chạy thử:** `cd 02-playwright/example-repo && npm ci --ignore-scripts && npm run typecheck && npm run test:demo`. Playwright tự bật demo server ở `127.0.0.1:3000`, reset state trước từng test, chạy **15 API test qua HTTP** rồi tắt server. Nếu môi trường không cho mở localhost, `npm run test:fixture` vẫn kiểm 5 tình huống cốt lõi bằng handler trực tiếp. Xem danh sách đầy đủ từng case tại [example-repo/README.md](example-repo/README.md).

### Những quyết định QA thể hiện trong code

1. **Oracle độc lập:** `orders.spec.ts` đọc `/qa/orders?cartId` bằng admin để đếm order, không chỉ so hai response của buyer. Endpoint này chỉ có trong demo; hệ thống thật cần truy vấn read-only hoặc API audit được cấp quyền.
2. **Data isolation:** key mới bằng UUID; cart mới cho mỗi case; demo reset state qua `/qa/reset` và `workers=1`. Production không được có endpoint reset kiểu này.
3. **Negative test có side effect:** buyer `POST /products` trả `403`, rồi `GET /products/P-HACK` phải `404`; không coi 403 đơn lẻ là đủ.
4. **Bảo mật theo đối tượng & thuộc tính:** `U-102` không đọc hoặc hủy được đơn `U-101` (`404` + đọc lại bằng owner để chắc chắn trạng thái không đổi); body tạo đơn chứa `totalAmount: 1, status: 'PAID', owner: 'U-102'` không thể ghi đè giá trị server tính (`ORD-SEC-01`).
5. **Bất đồng bộ & chuyển trạng thái có bằng chứng:** test webhook gửi chữ ký sai, timestamp quá hạn, sai amount, event hợp lệ, event lặp và xung đột payload; đếm đúng một ledger entry, rồi xác nhận đơn `PAID` không thể bị hủy bằng `/cancel` (`409` và stock không tăng ngược). Case này dùng secret giả của demo, không dùng secret ví thật.
6. **Cleanup và giới hạn:** order pending được hủy trong `finally` và kiểm stock phục hồi. Nếu response tạo order bị mất trước khi lấy `orderId`, cần tra theo cart/key hoặc job dọn sandbox; sample chưa mô phỏng cắt kết nối sau commit.

**Một câu hỏi nghiệp vụ chưa đóng:** frontend có dùng lại cùng `Idempotency-Key` khi người mua bấm lần hai không? Nếu nó tạo key mới, demo hiện có thể tạo hai order từ cùng cart khi còn stock. Contract hiện chỉ hứa retry **cùng key**; case [ORD-07](../01-api-testing/casebook.md) giữ câu hỏi này mở cho product/client thay vì tự coi đó là PASS.

### Điều test demo chưa chứng minh

Server in-memory xử lý request trong một process. Case `Promise.all` cho thấy một bất biến trên demo, **không chứng minh** hệ thống nhiều instance/DB không oversell. Demo cũng chưa có file upload, cache, rate limit, circuit breaker, payment intent provider thật hay test tải. Các mục này được thiết kế trong [casebook](../01-api-testing/casebook.md) và [phần hai service](../06-service-to-service/README.md), cần contract/môi trường phù hợp mới chạy.

## Review test automation như review code sản phẩm

| Câu hỏi reviewer | Ví dụ phản chứng |
| --- | --- |
| Nếu server tạo hai order nhưng trả cùng ID, test có đỏ? | Chỉ so `orderId` thì không; audit count bắt được. |
| Nếu `403` nhưng sản phẩm vẫn được tạo, test có đỏ? | Có `GET` đọc lại. |
| Nếu webhook lặp ghi hai ledger rows, test có đỏ? | Có audit ledger count. |
| Nếu test fail giữa chừng, dữ liệu có được dọn? | `finally` dọn khi biết ID; trường hợp mất ID phải báo gap. |
| Expected lấy từ đâu? | Contract giả định MiniShop, case ID và nguồn nằm ở phần 1. |

**Nguồn:** [Playwright API testing](https://playwright.dev/docs/api-testing) · [Playwright test configuration](https://playwright.dev/docs/test-configuration) · [GitHub Actions Node.js](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs).

---

[← Phần 1: Kiến thức API Testing](../01-api-testing/README.md) · [🏠 Trang chủ](../README.md) · [Xem Example Repo →](example-repo/README.md) · [Phần 3: API Testing với AI →](../03-ai/README.md)
