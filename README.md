# API Testing — MiniShop Lab

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-API_Testing-2EAD33?logo=playwright&logoColor=white)
![Postman](https://img.shields.io/badge/Postman_%26_Newman-v2.1-FF6C37?logo=postman&logoColor=white)
![Visual Maps](https://img.shields.io/badge/Visual_Maps-Hero_%2B_5_SVG_Maps-7c3aed)
![GitHub Actions](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)

![API Testing, Idempotency, Contract Verification, HMAC Webhooks and Fault Injection Banner](./assets/hero-api-testing-banner.jpg)

> 🌐 **Language:** **Tiếng Việt** (`vi` branch — local) · [English (`main` branch)](https://github.com/anhdang28/api-testing/tree/main)

> **Một response `201 Created` vẫn có thể là bug.**  
> Repo tổng hợp kiến thức, tư duy thiết kế test và code thực hành kiểm thử API qua hệ thống mô phỏng **MiniShop ↔ Ví điện tử ABC** — đi từ bài toán nghiệp vụ rủi ro cao (đặt trùng đơn, trừ kho sai, phân quyền BOLA, webhook trễ/lặp) đến automation bằng **Playwright**, **Postman**, **Newman**, **CI/CD** và quy trình **dùng AI có kiểm chứng**.

> [!NOTE]
> **Minh bạch phạm vi:** MiniShop và ví điện tử ABC là hệ thống giả định (in-memory demo) được thiết kế để học tập, chia sẻ kiến thức và minh họa tư duy QA — không phải dữ liệu hay dự án production của công ty.

---

## Bản đồ Kiến trúc & Hình ảnh Minh họa (Visual Maps)

![Bản đồ Tư duy API Testing Beyond 201 Created và Lộ trình 6 Phần](./assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)

| Bản đồ trực quan (`assets/`) | Phạm vi minh họa | Xem trực tiếp trong phần |
| :--- | :--- | :--- |
| **[map-01-api-testing-roadmap-and-oracle-mindset.svg](./assets/map-01-api-testing-roadmap-and-oracle-mindset.svg)** | Chống xanh giả bằng **3 lớp Independent Oracle** & lộ trình 6 phần + 4 bộ test tự động | [Phần 1: Kiến thức API](./01-api-testing/README.md) |
| **[map-02-idempotency-concurrency-and-double-order.svg](./assets/map-02-idempotency-concurrency-and-double-order.svg)** | Giải phẫu **Safe Retry (`200`)**, **Key Reuse khác payload (`409`)** & **Concurrency tranh stock cuối (`[201, 409]`)** | [Phần 2: Playwright API](./02-playwright/README.md) |
| **[map-03-api-security-bola-rbac-mass-assignment.svg](./assets/map-03-api-security-bola-rbac-mass-assignment.svg)** | 4 lớp kiểm thử bảo mật API (**BOLA/IDOR**, **RBAC**, **Mass Assignment**, **Logout Revocation**) kèm bằng chứng đọc lại `404` | [12 Tình huống nâng cao](./01-api-testing/advanced-scenarios.md) |
| **[map-04-postman-newman-playwright-ci-pipeline.svg](./assets/map-04-postman-newman-playwright-ci-pipeline.svg)** | Chuỗi **6 folders / 17 requests Postman**, so sánh **4 công cụ trên 1 hợp đồng** & sơ đồ CI Fail-Fast | [Phần 4: Postman](./04-postman/README.md) |
| **[map-05-service-to-service-contract-diff-and-faults.svg](./assets/map-05-service-to-service-contract-diff-and-faults.svg)** | **OpenAPI 3.1 Contract Diff** (5 loại Breaking Changes), **HMAC Webhook** & **Fault Injection (`timeout_after_commit`, `502`, `in_flight_delay`, `FI-01..07`)** | [Phần 6: Service-to-Service](./06-service-to-service/README.md) |

---

## Bài toán trung tâm

Khách hàng thêm 2 áo `SKU-RED` (tồn kho = 2, giá 120.000 VND/áo) vào giỏ rồi bấm **Thanh toán**. Trình duyệt chờ lâu và timeout nên họ bấm lần nữa. Nếu chỉ kiểm tra HTTP `201 Created`, bộ test dễ **xanh giả** trong khi hệ thống tạo 2 đơn hàng, giữ tồn kho sai hoặc ghi nhận 2 giao dịch ví.

```mermaid
flowchart LR
    Buyer["Buyer / Admin"] -->|REST API + JWT| MiniShop["MiniShop API\n(Auth · Catalog · Cart · Order)"]
    MiniShop -->|Reserve / Release| Inventory["Inventory\n(Stock = 2)"]
    MiniShop -->|POST /payments/intents| Wallet["Ví điện tử ABC\n(External Service)"]
    Wallet -->|POST /webhooks/wallet-abc HMAC-SHA256| MiniShop
    MiniShop -->|Independent Oracle| Audit["Audit & Ledger\n(/qa/orders · /qa/payments)"]
```

---

## Lộ trình nội dung (6 phần)

| Phần | Trọng tâm kiến thức | Tài liệu & thực hành |
| --- | --- | --- |
| **[1. Kiến thức API Testing](01-api-testing/README.md)** | Phân tích hợp đồng API, kỹ thuật thiết kế test (ISTQB), bảo mật (OWASP API Top 10) & chọn oracle | 20 endpoint, [Casebook](01-api-testing/casebook.md), [12 tình huống nâng cao](01-api-testing/advanced-scenarios.md), [Template](01-api-testing/templates.md), [Chọn công cụ](01-api-testing/tools.md) |
| **[2. Playwright API Automation](02-playwright/README.md)** | Tự động hóa API không mở browser: idempotency, BOLA, RBAC, mass assignment, concurrency & webhook | [Demo server in-memory](02-playwright/example-repo/README.md), 15 Playwright HTTP specs & 5 Node contract smoke tests |
| **[3. API Testing với AI](03-ai/README.md)** | Quy trình 2 lượt agent (thiết kế → tìm phản ví dụ), tránh coverage ảo và xanh giả | Mô hình đo ROI, setup Codex / Antigravity / Claude Code, [Review Playbook](03-ai/review-playbook.md), [Skill mẫu](03-ai/api-testing-skill/SKILL.md) |
| **[4. Postman](04-postman/README.md)** | Chạy luồng nhiều API có chaining biến, negative cases và kiểm tra side effect | [Collection 17 request](04-postman/MiniShop.postman_collection.json), environment mẫu & fixture runner |
| **[5. Newman & CI](05-newman/README.md)** | Chạy collection v2.1 trên CLI/CI, xử lý `--bail`, exit code, cleanup và bảo mật report | Lệnh chạy local/staging & [GitHub Actions workflow](.github/workflows/api-demo.yml) |
| **[6. Hai Service Giao Tiếp](06-service-to-service/README.md)** | Kiểm thử ranh giới service: expose API, HMAC webhook, contract diff & fault injection | [OpenAPI v1/v2 Contract Diff](06-service-to-service/contract-diff.mjs), [Wallet Fault Mock](06-service-to-service/fault-injection-mock.mjs) & 10 test `CT-01..FI-07` |

---

## Điểm nổi bật & Năng lực QA thể hiện trong repo

- **Thiết kế test dựa trên rủi ro & hợp đồng (Risk-based & Contract-driven):** Mọi expected result đều gắn nguồn hợp đồng, tách bạch rõ `CONFIRMED` / `INFERRED` / `OPEN QUESTION` thay vì đoán theo response trả về.
- **Chống "xanh giả" bằng Oracle độc lập:** Không dừng ở status code; mỗi case kiểm tra trạng thái cuối và side effect (đếm order qua admin audit, đối chiếu tồn kho trước/sau, kiểm tra payment ledger và xác nhận denied write trả `404` khi đọc lại).
- **Bao phủ rủi ro thực tế (Functional + Security + Reliability):** Idempotency key retry & conflict (`409`), BOLA/IDOR (`U-102` đọc/hủy đơn `U-101`), RBAC (`403`), Mass Assignment (chống sửa `totalAmount`/`status`/`owner`), token rotation/revocation, concurrency tranh stock cuối và webhook HMAC-SHA256 + replay window.
- **Tự động hóa đa công cụ & sẵn sàng CI:** Cùng một hợp đồng MiniShop được kiểm chứng song song bằng **Node built-in test runner**, **Playwright API (`TypeScript strict`)**, **Postman Collection v2.1** và **Newman CLI** trong cùng [pipeline CI](.github/workflows/api-demo.yml).
- **Ứng dụng AI có kỷ luật kỹ thuật:** Có [Skill](03-ai/api-testing-skill/SKILL.md) và [Review Playbook](03-ai/review-playbook.md) dùng lượt agent thứ hai tìm phản ví dụ để bắt assertion lỏng, case trùng và coverage ảo.

---

## Kết quả kiểm chứng thực tế (Local Demo)

Chi tiết đầy đủ môi trường, lệnh chạy và phạm vi giới hạn xem tại [verification.md](02-playwright/example-repo/verification.md).

| Hạng mục kiểm tra | Lệnh thực thi | Kết quả | Phạm vi xác nhận |
| --- | --- | --- | --- |
| Node Contract Fixture | `npm run test:fixture` | **5/5 PASS** | Retry, webhook HMAC/duplicate, auth/BOLA, concurrency, invalid JSON |
| Service-to-Service Contract & Fault Lab | `node --test 06-service-to-service/service-to-service.test.mjs` | **10/10 PASS** | OpenAPI v1↔v2 breaking diff (`CT-01..CT-03`), `timeout_after_commit`, `502`, `in_flight_delay` concurrent `Promise.all` lock, duplicate/out-of-order/mismatch webhook (`FI-01..FI-07`) |
| Postman Fixture Runner | `node 04-postman/collection-fixture-runner.mjs` | **17/17 PASS** (44 checks) | Biến môi trường, chaining & assertion scripts (không HTTP) |
| TypeScript Strict Check | `npm run typecheck` | **0 errors** | Toàn bộ Playwright specs & config (`strict: true`) |
| Playwright API Suite (HTTP) | `npm run test:demo` | **15/15 PASS** | Auth/logout/BOLA, idempotency (sequential + concurrent `Promise.all`), boundary, mass assignment, stock race, webhook |
| Newman CLI Regression (HTTP) | `npx newman@6.2.3 run ...` | **17/17 PASS** (17 assertions) | Toàn bộ 6 folder trên `http://127.0.0.1:3000` |

> [!IMPORTANT]
> Kết quả trên xác nhận **demo server in-memory** chạy local. Các bài toán production như distributed race trên nhiều instance/DB, sandbox ví ABC thật, load/SLO và GitHub Actions run trên remote được tách bạch rõ là ngoài phạm vi local demo.

---

## Chạy thử nhanh (Quick Start)

Yêu cầu: **Node.js 22+** (khuyến nghị).

```bash
# 1. Chạy contract smoke test không cần cài package hay mở cổng localhost
npm run test:fixture --prefix 02-playwright/example-repo

# 2. Chạy Service-to-Service Contract Diff & Fault Injection Mock Lab (10 tests)
node --test 06-service-to-service/service-to-service.test.mjs

# 3. Chạy 17 request Postman qua handler trực tiếp (không cần Newman)
node 04-postman/collection-fixture-runner.mjs

# 4. Cài dependency và chạy đầy đủ Typecheck + 15 Playwright API tests qua HTTP
cd 02-playwright/example-repo
npm ci --ignore-scripts
npm run typecheck
npm run test:demo
```

Chạy **Newman CLI** với demo server (mở 2 terminal từ gốc repo):

```bash
# Terminal 1: Khởi chạy MiniShop demo server tại http://127.0.0.1:3000
npm run demo --prefix 02-playwright/example-repo

# Terminal 2: Chạy collection 17 request bằng Newman
npx --yes newman@6.2.3 run 04-postman/MiniShop.postman_collection.json \
  -e 04-postman/example.postman_environment.json \
  --bail --reporters cli
```

---

## Cấu trúc thư mục

```text
api-testing/
├── .github/workflows/api-demo.yml        # CI pipeline: repo validator + fixture + S2S + typecheck + Playwright + Newman
├── assets/                               # Hero Banner 16:9 + 5 Bản đồ SVG trực quan (map-01..map-05)
├── scripts/validate-repo.mjs             # Validator tự động: links, Mermaid, SVG hygiene, JSON & sanitization
├── 01-api-testing/                       # Lý thuyết, 20 endpoint, casebook, 12 tình huống, template & tools
├── 02-playwright/
│   ├── README.md                         # Chiến lược chọn lớp test & review automation code
│   └── example-repo/                     # MiniShop demo server, 15 Playwright specs, verification log
├── 03-ai/
│   ├── README.md                         # Đo ROI, setup Codex / Antigravity / Claude Code
│   ├── review-playbook.md                # Quy trình 2 lượt agent & chống xanh giả
│   └── api-testing-skill/                # Reusable SKILL.md + thư viện common cases
├── 04-postman/                           # Collection v2.1 (17 requests), environment mẫu & fixture runner
├── 05-newman/                            # Chạy Newman local/staging/CI, xử lý --bail & bảo mật report
└── 06-service-to-service/                # Tích hợp MiniShop ↔ ví ABC: OpenAPI contract diff & fault injection lab
    ├── contracts/                        # OpenAPI 3.1 specs: v1 baseline, v2-compatible, v2-breaking
    ├── contract-diff.mjs                 # Bộ phát hiện breaking/additive changes giữa 2 contract
    ├── fault-injection-mock.mjs          # Wallet ABC fault mock + resilient MiniShop coordinator
    └── service-to-service.test.mjs       # 10 test (CT-01..CT-03, FI-01..FI-07) chạy bằng node:test
```

---

## Nguyên tắc biên soạn

- **Không tự đoán expected:** Expected result bám sát hợp đồng giả định ở [phần 1](01-api-testing/README.md); điểm chưa chốt được đánh dấu là `OPEN QUESTION`.
- **Không ghi nhận coverage ảo:** Tách bạch giữa **case đã thiết kế**, **case đã code** và **case đã chạy có evidence**.
- **An toàn dữ liệu:** Không commit token thật, mật khẩu thật, dữ liệu người dùng hay URL nội bộ; toàn bộ tài khoản demo dùng hậu tố `.test` và secret công khai dành riêng cho fixture.

---

*Lộ trình học có tham khảo ý tưởng tổng quan từ [api-testing-tutorial](https://github.com/hongbietcode/api-testing-tutorial) và được xây dựng lại theo hướng kể chuyện, thực hành có oracle và dẫn chiếu nguồn kỹ thuật gốc (RFC 9110, ISTQB CTFL v4.0.1, OpenAPI, OWASP API Security Top 10:2023).*
