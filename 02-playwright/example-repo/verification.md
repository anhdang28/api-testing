# Verification log — bản demo trong phiên biên soạn

| Mục | Kết quả |
| --- | --- |
| Thời điểm chạy lại | 2026-12-01 13:09 (+07) |
| Môi trường | macOS workspace, Node v26.13.1, npm 11.20.0 |
| Lệnh | `npm run test:fixture` tại `02-playwright/example-repo` |
| Kết quả thực tế | **5/5 PASS**, 0 fail: checkout retry/cleanup; webhook signature/duplicate; auth/BOLA/refresh; concurrent checkout; JSON root sai trả lỗi ổn định |
| Phạm vi | Gọi `handleRequest` trực tiếp bằng Node test runner, state in-memory |

**Collection fixture run:** `node 04-postman/collection-fixture-runner.mjs` từ gốc repo đã đi hết **17/17 request, 17 test blocks và 44 matcher checks**, cùng handler in-memory. Runner khóa danh sách case ID bắt buộc và đòi mỗi request có matcher thật; nó kiểm biến môi trường, request chaining và script chính. Đây **không phải Newman** và không kiểm HTTP transport.

**Chưa kiểm chứng:** TypeScript typecheck, Playwright HTTP suite và Newman collection. Lệnh `node demo-server.mjs` trong workspace này không bind được `127.0.0.1:3000` (`EPERM`); `npm install` thất bại vì DNS `ENOTFOUND registry.npmjs.org`. [Workflow CI](../../.github/workflows/api-demo.yml) đã viết nhưng chưa có run CI. Vì vậy không được suy từ 5 smoke và collection fixture run rằng Newman, network, latency, multi-instance race hoặc ví ABC thật đã PASS.

Khi chạy lại trên máy/CI có quyền, lưu commit SHA, Node/package versions, lệnh, build, environment, tổng test/pass/fail/skip, report và kết quả cleanup. Chỉ cập nhật dòng kết quả khi có evidence mới; không sửa verdict cũ sau khi đổi code.
