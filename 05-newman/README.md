# 5. Newman: regression API trong terminal và CI

## Câu chuyện

PR sửa phần giảm tồn kho. QA đã có [collection 17 request](../04-postman/README.md): tạo đơn, retry, admin đếm order, kiểm stock, cleanup và case âm. Newman cho phép chạy lại đúng collection JSON v2.1 trên CI, giữ exit code và report theo từng request. Nó không tự tạo oracle: assertion tốt hay kém vẫn do QA thiết kế. [Newman docs](https://learning.postman.com/docs/collections/using-newman-cli/installing-running-newman).

## Chạy với MiniShop demo

Từ gốc repo, trong hai terminal:

```bash
# Terminal 1: fixture công khai, state reset khi restart
cd 02-playwright/example-repo
npm run demo
```

```bash
# Terminal 2: từ gốc api-testing
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail --reporters cli
```

Demo environment có credential **giả**, URL `127.0.0.1:3000` và stock ban đầu `2`. Restart server trước lần chạy kế tiếp; không export environment đã có access token vào Git.

**Kết quả chạy thực tế trên local demo (`newman@6.2.3`):**

```text
┌─────────────────────────┬─────────────────┬─────────────────┐
│                         │        executed │          failed │
├─────────────────────────┼─────────────────┼─────────────────┤
│              iterations │               1 │               0 │
│                requests │              17 │               0 │
│            test-scripts │              17 │               0 │
│      prerequest-scripts │               2 │               0 │
│              assertions │              17 │               0 │
└─────────────────────────┴─────────────────┴─────────────────┘
```

[Workflow CI trong repo](../.github/workflows/api-demo.yml) chạy tự động 5 lớp kiểm tra trên mỗi `push` / `pull_request`:
1. `npm ci --ignore-scripts` (khóa version theo `package-lock.json`)
2. Node contract fixture smoke (`5/5` tests không cần HTTP)
3. Postman collection fixture check (`17/17` requests, `44` checks)
4. TypeScript strict typecheck (`tsc --noEmit`) + Playwright API regression (`14/14` HTTP tests)
5. Khởi chạy `demo-server.mjs`, chờ `/health` sẵn sàng, rồi chạy Newman CLI (`17/17` HTTP requests với `--bail`) và tự dọn process qua `trap EXIT`.

## Chạy trên staging của sản phẩm thật

Collection dùng thêm admin credential cho oracle `/qa/orders`; thay endpoint này bằng API audit/read-only query được phép của sản phẩm thật trước khi chạy. Tài khoản buyer/admin và fixture phải riêng cho QA. Ví dụ lệnh với biến CI:

```bash
mkdir -p newman-out
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail \
  --env-var "base_url=$API_BASE_URL" \
  --env-var "buyer_email=$QA_BUYER_EMAIL" \
  --env-var "buyer_password=$QA_BUYER_PASSWORD" \
  --env-var "admin_email=$QA_ADMIN_EMAIL" \
  --env-var "admin_password=$QA_ADMIN_PASSWORD" \
  --reporters cli,json \
  --reporter-json-export newman-out/checkout.json
```

Secret phải do CI secret store cấp. Raw JSON report có thể chứa token, password, request/response và dữ liệu khách; `newman-out/` đã được gitignore. Chỉ giữ hoặc chia sẻ artifact sau khi mask theo chính sách team. [Tham số Newman](https://learning.postman.com/docs/collections/using-newman-cli/newman-options).

## Hiểu đúng `--bail`, exit code và cleanup

| Tín hiệu | QA làm gì |
| --- | --- |
| Exit code `0` | Các assertion đã chạy không fail; kiểm số request thực thi và phạm vi trước khi kết luận. |
| Exit code khác `0` | Xác định lỗi setup/network, assertion sai expected, hay bug sản phẩm; đọc request fail đầu. |
| `--bail` dừng sau khi tạo order | Cleanup có thể chưa chạy. Tra order theo cart/key/request ID, dọn sandbox và ghi evidence. |
| `ORD-AUDIT-01` fail | So `orderId`, order count và stock; không sửa assertion thành `>=1` để pipeline xanh. |
| `INV-02` fail | Kiểm hủy order pending và môi trường có test khác can thiệp hay không. |

`--folder "04 Checkout"` **không độc lập**: nó cần token, cart ID, stock từ các folder trước. Muốn smoke ngắn, tạo một flow riêng có setup và cleanup đầy đủ. Không chạy nhiều iteration song song trên demo dùng stock chung. Nếu bỏ `--bail`, lỗi ở đầu có thể làm hàng loạt request sau đỏ do thiếu state; triage lỗi gốc trước.

## Khi nào dùng Newman, khi nào chuyển công cụ?

Newman hợp với collection **v2.1** đã được team duy trì. [Postman nói collection v3 của phiên bản hiện hành cần Postman CLI](https://learning.postman.com/docs/reference/newman-cli/migrate-to-postman-cli); kiểm format export trước khi chọn runner. Nếu suite có fixture phức tạp, type checking, song song và review diff thường xuyên, Playwright/pytest/REST Assured có thể dễ bảo trì hơn. Performance test dùng công cụ tải riêng; một Newman run thành công không chứng minh SLO.

---

[← Phần 4: Postman](../04-postman/README.md) · [🏠 Trang chủ](../README.md) · [Phần 6: Hai Service Giao Tiếp →](../06-service-to-service/README.md)
