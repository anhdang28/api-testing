# Verification Log — Kết Quả Kiểm Chứng MiniShop Demo

Tài liệu ghi nhận **bằng chứng chạy thực tế** của toàn bộ bộ kiểm thử trong repo trên môi trường local, đồng thời tách rõ phần **đã chứng minh** và phần **ngoài phạm vi demo**.

## Môi trường chạy kiểm chứng

| Thông tin | Giá trị |
| --- | --- |
| Thời điểm chạy | 2026-12-28 (+07) |
| Hệ điều hành | macOS |
| Runtime | Node.js `v26.13.1`, npm `11.20.0` |
| Dependency pin | `@playwright/test@1.65.1`, `typescript@5.9.3`, `@types/node@22.15.30`, `newman@6.2.3` |

## Bảng kết quả thực thi (6/6 hạng mục PASS)

| # | Hạng mục | Lệnh chạy | Kết quả thực tế | Phạm vi đã kiểm chứng |
| --- | --- | --- | --- | --- |
| 1 | **Node Contract Fixture** | `npm run test:fixture --prefix 02-playwright/example-repo` | **5/5 PASS**, 0 fail | Checkout retry/cleanup; webhook HMAC & duplicate; auth/BOLA/refresh; concurrent checkout; invalid JSON root (`null`, `[]`, `{broken}`) |
| 2 | **Service-to-Service Contract & Fault Lab** | `node --test 06-service-to-service/service-to-service.test.mjs` | **10/10 PASS**, 0 fail | OpenAPI v1↔v2 breaking diff (`CT-01..CT-03`), `timeout_after_commit`, `http_502_once`, `in_flight_delay` concurrent `Promise.all` lock (`409 idempotency_in_flight`), duplicate/out-of-order/mismatch/auth webhook (`FI-01..FI-07`) |
| 3 | **Postman Collection Fixture Runner** | `node 04-postman/collection-fixture-runner.mjs` | **17/17 requests**, **17 test blocks**, **44 matcher checks PASS** | Đủ 17 case ID bắt buộc, chaining biến môi trường và assertion scripts trên handler in-memory |
| 4 | **TypeScript Strict Typecheck** | `npm run typecheck --prefix 02-playwright/example-repo` | **0 errors** | `tsc --noEmit` với `strict: true` trên `playwright.config.ts` và toàn bộ `tests/*.ts` |
| 5 | **Playwright API Regression (HTTP)** | `npm run test:demo --prefix 02-playwright/example-repo` | **15/15 PASS**, 0 fail | Chạy qua HTTP thật tới `http://127.0.0.1:3000`: auth refresh/logout, BOLA read/cancel, idempotency retry/conflict/concurrent `Promise.all`, boundary stock, mass assignment, catalog paging/RBAC/404, stock race, webhook HMAC/replay/duplicate & PAID cancel guard |
| 6 | **Newman CLI Regression (HTTP)** | `npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json -e 04-postman/example.postman_environment.json --bail --reporters cli` | **17/17 requests**, **17/17 assertions**, **0 failed** | Chạy toàn bộ 6 folder Postman v2.1 qua HTTP thật tới `demo-server.mjs` (Auth → Catalog → Cart → Checkout/Audit → Cleanup → Negative) |

## Phạm vi ngoài local demo (không suy diễn PASS)

> [!IMPORTANT]
> Kết quả 6/6 PASS ở trên xác nhận **MiniShop demo server in-memory** và **Wallet ABC HTTP fault mock**. Không suy từ kết quả demo rằng các bài toán production dưới đây đã được chứng minh:

- **GitHub Actions CI run trên remote:** [Workflow CI](../../.github/workflows/api-demo.yml) khớp các bước đã kiểm chứng ở local; trạng thái CI thực tế chỉ được xác nhận sau khi push/PR lên GitHub.
- **Multi-instance & Database Concurrency:** Demo chạy 1 process Node in-memory; không mô phỏng database transaction isolation, distributed lock hay network partition.
- **Fault injection sau commit:** Kịch bản server đã commit đơn nhưng response đầu bị rớt mạng cần proxy fault injection (như Toxiproxy) ngoài phạm vi demo.
- **Ví điện tử ABC thật & đối soát tài chính:** Chưa có sandbox provider, `POST /payments/intents`, queue xử lý bất đồng bộ hay job reconciliation định kỳ.
- **Hiệu năng & tải (Load/SLO):** Thời gian phản hồi local (~1–12ms) là trên in-memory handler, không đại diện cho SLO `p95/p99` trên môi trường thật.

## Quy ước cập nhật log

Khi thay đổi code hoặc chạy lại trên CI/staging, cập nhật bằng chứng mới kèm commit SHA, phiên bản Node/package, lệnh chạy, tổng `pass/fail/skip` và trạng thái cleanup. Không sửa verdict cũ mà không chạy lại thực tế.

---

[← MiniShop Example Repo](README.md) · [🏠 Trang chủ](../../README.md)
