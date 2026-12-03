# 1.3. Template: đủ thông tin để người khác chạy lại

## Tình huống

Dev nói: “Máy tôi không tạo hai đơn.” QA đưa ảnh màn hình nhưng thiếu request ID, key gửi lại, thời điểm callback và dữ liệu đơn sau thao tác. Bug không tái hiện được. Template tốt giúp **người khác hiểu đúng kỳ vọng, dựng lại dữ liệu và kiểm tra kết quả**, chứ không chỉ để điền cho đủ ô.

## Quy trình thay đổi theo team

| Bối cảnh | Tài liệu tối thiểu | Review và báo cáo |
| --- | --- | --- |
| 1 QA, sản phẩm nhỏ | Test matrix ngắn trong ticket + request/response đã che secret + bug rõ bước | QA và dev chốt expected; smoke thủ công trước release |
| 2–5 QA, release thường xuyên | Case ID, collection/test code chung, môi trường test, report theo build | Peer review case/PR; CI chạy critical API; triage fail mỗi ngày |
| Nhiều team/service, thanh toán hoặc dữ liệu nhạy cảm | Contract có version, traceability yêu cầu → case → run, quyền môi trường, đối soát, rủi ro còn lại | Consumer/provider review contract; QA lead tổng hợp rủi ro; release owner quyết định |

Các mức trên là **gợi ý thiết kế quy trình**. Không có một số lượng tài liệu bắt buộc cho mọi công ty.

## Mẫu manual test case

```markdown
ID: ORD-IDEM-01
Mục tiêu: Gửi lại request tạo đơn sau timeout không tạo đơn thứ hai
Nguồn expected: Hợp đồng MiniShop, quy tắc Idempotency-Key v1
Rủi ro/ưu tiên: P1 — có thể giữ hàng/thu tiền hai lần
Môi trường/build: staging / <build>
Điều kiện trước: U-101 có giỏ 2 SKU-RED, stock test = 2; ghi cartId
Request 1: POST /orders, body {cartId}, Idempotency-Key = run-001
Request 2: gửi lại y hệt request 1 với cùng key
Expected: cùng orderId; tổng 240000 VND; 1 order, 1 reservation,
          không có payment intent trùng; response đúng contract
Actual: <điền sau khi chạy>
Evidence: <requestId, response đã che token, truy vấn/GET đọc lại>
Verdict: PASS / FAIL / BLOCKED / NOT RUN
Cleanup: <cách hủy đơn pending và giải phóng reservation>
```

Trong dự án thật, **không tự đặt** `201`, `409` hay cách tồn kho thay đổi nếu spec chưa xác nhận. Case trên dùng hợp đồng giả định ở [phần 1](README.md).

## Mẫu automation test case

Automation case cần thêm đường dẫn code và assertion chứng minh điều gì:

```markdown
Case ID / requirement: ORD-IDEM-01 / ORDER-R04
Test file + title: tests/orders.spec.ts :: retry same key returns same orderId
Setup: buyer token, cart riêng, SKU test có đủ stock
Action: POST /orders hai lần cùng body/key
Assertions: status/contract, orderId giống nhau,
            stock không giảm lần hai; GET/list/DB read-only độc lập
            chứng minh chỉ 1 order + 1 reservation (chưa có trong sample)
Teardown: hủy order pending, kiểm tra stock trở lại
Run: <CI job, commit, build, môi trường, timestamp>
Result: <PASS/FAIL/FLAKY/BLOCKED; link evidence>
```

Nếu chỉ kiểm hai status `201`, test có thể **xanh giả** dù server tạo hai đơn. Nếu assertion khóa cứng ID hoặc thời gian động, test lại dễ **đỏ giả**. Cần assert theo quy tắc nghiệp vụ và bất biến dữ liệu.

## Mẫu bug report

```markdown
Title: Retry checkout cùng key tạo hai order và hai reservation
Environment/build/time zone: <staging, build, thời điểm>
Severity / priority: <tác động thực tế / thứ tự xử lý>
Source expected: <spec hoặc quyết định đã xác nhận>
Precondition: <user giả, cartId, stock trước test>
Steps: 1) tạo cart 2 SKU-RED; 2) POST /orders với key K;
       3) gửi lại cùng payload + key K; 4) GET orders/reservations
Expected: một order, một reservation, cùng orderId
Actual: <hai orderId, hai reservation, số tiền/trạng thái>
Evidence: <request IDs, response đã che token, ảnh/log, DB read-only>
Reproducibility: <x/y lần; có phụ thuộc timing không>
Impact / workaround: <ảnh hưởng người mua và vận hành>
```

Bug report phân biệt **quan sát** và **giả thuyết nguyên nhân**. “Server xử lý idempotency sai” là giả thuyết nếu QA chưa xem code hoặc log đủ chứng minh.

## Mẫu report sau một lần chạy

```markdown
Scope: MiniShop checkout API; spec v1; build <id>; staging <env>
Thời gian chạy: <bắt đầu–kết thúc, múi giờ>
Cases: 30 planned; 27 executed; 24 pass; 2 fail; 1 blocked; 3 not run
Requirement coverage: <x/N yêu cầu đã xác nhận; liệt kê gap>
Defects: <ID, severity, trạng thái>
Evidence: <CI run/Newman report/trace/DB read-only>
Rủi ro còn lại: <ví dụ webhook duplicate chưa chạy vì sandbox ví lỗi>
Khuyến nghị QA: <ready / ready with risks / not ready / blocked + lý do>
Quyết định release: <người có thẩm quyền quyết định, không suy từ % pass>
```

Các con số trong mẫu là **minh họa**, không phải kết quả đã chạy. Với release report, thêm phạm vi regression quanh feature mới, chỗ chưa test và lý do; một tỉ lệ pass cao không chứng minh các luồng rủi ro cao đã được bảo vệ.

### Ví dụ report ngắn có evidence thật trong repo

[Verification log của MiniShop demo](../02-playwright/example-repo/verification.md) ghi nhận đầy đủ 5 lần kiểm chứng local trên demo server in-memory (`npm run test:fixture` **5/5 PASS**, Postman fixture runner **17/17 PASS**, TypeScript **0 errors**, Playwright HTTP **14/14 PASS** và Newman HTTP **17/17 PASS**), kèm phiên bản Node/npm, lệnh chạy và từng luồng đã kiểm. Verdict đúng là **local demo regression PASS**; ví ABC thật, multi-instance race, hiệu năng tải và GitHub Actions run trên remote vẫn được tách rõ là **ngoài phạm vi demo / chưa chạy**. Không báo coverage `%` khi chưa chốt tập requirement làm mẫu số. Đây là cách phân biệt một kết quả chạy có chứng cứ với một template hoặc test mới viết.

**Nguồn phương pháp:** [ISTQB CTFL — test monitoring, completion, traceability](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf).

---

[← 12 tình huống nâng cao](advanced-scenarios.md) · [🏠 Trang chủ](../README.md) · [Đọc tiếp: Chọn công cụ →](tools.md)
