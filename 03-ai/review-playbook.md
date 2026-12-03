# AI QA lab: dùng 2 lượt agent mà không tạo coverage ảo

## Tình huống có thể thử ngay

Input cho agent là [hợp đồng MiniShop](../01-api-testing/README.md) và [casebook](../01-api-testing/casebook.md). Output mong muốn là test matrix cho `POST /orders`. Nếu agent trả 50 case nghe khác tên nhưng đều chỉ kiểm `201`, QA đã mất thời gian mà không tăng khả năng phát hiện bug.

```mermaid
flowchart LR
    S["Contract & Risk<br/>(MiniShop Spec)"] --> A1["Lượt 1: Agent thiết kế<br/>Matrix + Gap + Open Questions"]
    A1 --> QA1["QA chốt Expected<br/>& loại case trùng"]
    QA1 --> Impl["Viết test code<br/>có Oracle độc lập"]
    Impl --> A2["Lượt 2: Reviewer Agent<br/>Tìm phản ví dụ xanh giả"]
    A2 --> Run["Chạy thực tế<br/>& lưu Evidence / Verdict"]
```

## Lượt 1 — agent thiết kế, QA chốt expected

Prompt có thể dùng trong Codex, Antigravity hoặc Claude Code (đổi đường dẫn theo workspace):

```text
Đọc 01-api-testing/README.md và 01-api-testing/casebook.md.
Chỉ thiết kế test cho POST /orders và side effect trực tiếp của nó.

Trả bảng: case ID | quy tắc nguồn | partition/decision/state | setup |
request | expected response | oracle độc lập | rủi ro | tự động hóa? | gap.

Phân biệt 3 nhãn: CONFIRMED từ contract demo, INFERRED, OPEN QUESTION.
Không tự gán status/limit ngoài contract. Gộp case trùng: hai case chỉ khác
giá trị nhưng cùng partition và cùng oracle phải có lý do để giữ cả hai.
Chưa sửa code, chưa nói PASS.
```

QA kiểm bản nháp bằng bốn câu:

1. **Nguồn:** `409` ở key cũ/body khác xuất phát từ dòng nào? Nếu không có nguồn, đưa vào OPEN QUESTION.
2. **Rủi ro:** thiếu case timeout sau commit, callback lặp hoặc buyer khác đọc order không?
   Hỏi thêm double-click có tái sử dụng key hay tạo key mới; nếu contract chưa nói một order/cart, ghi OPEN QUESTION.
3. **Oracle:** nếu backend trả response đẹp nhưng ghi hai order, case nào đỏ?
4. **Chi phí:** 10 biến thể `quantity` có tạo thông tin mới so với partition/biên đã chốt không?

## Lượt 2 — agent khác tìm phản ví dụ

Đưa reviewer **contract + matrix + code**, yêu cầu đọc độc lập:

```text
Hãy review như người muốn làm bộ test này thất bại.
Với mỗi case P0/P1, nêu một bug cụ thể mà sản phẩm có thể mắc nhưng
test vẫn PASS; chỉ ra assertion/oracle thiếu và cách chứng minh.
Kiểm case trùng, expected không có nguồn, dữ liệu test đụng nhau,
cleanup thất bại, token/secret trong diff/report. Chấm 0–10 theo
độ phủ rủi ro, khả năng bắt bug, khả năng chạy lại, tính trung thực.
Không sửa code; trả path:line và thứ tự ưu tiên để QA quyết định.
```

**Ví dụ reviewer phải bắt:**

```typescript
const first = await request.post('/orders', options);
const second = await request.post('/orders', options);
expect(first.status()).toBe(201);
expect(second.status()).toBe(201);
```

Code này có thể xanh khi server tạo **hai order**. Bản mạnh hơn ở [orders.spec.ts](../02-playwright/example-repo/tests/orders.spec.ts) so `orderId`, đọc `/qa/orders?cartId` bằng admin, so stock trước/sau và cleanup. Ngay cả bản đó vẫn chưa kiểm response đầu bị mất hoặc một payment intent ẩn; reviewer phải ghi residual risk.

## Dùng common cases mà không nhân bản máy móc

| Endpoint | Common cases áp dụng | Loại bỏ hoặc hoãn vì sao |
| --- | --- | --- |
| `GET /products` | page boundary, filter/sort, cache, 404 detail | Không có transaction rollback cho GET list |
| `POST /orders` | auth, owner, validation, idempotency, concurrency, timeout, consistency | Upload ảnh không liên quan |
| `POST /webhooks/wallet-abc` | signature, replay, duplicate, out-of-order, mismatch, timeout | Buyer token không phải cách auth của webhook |
| `POST /products/{id}/images` | loại file, size, nội dung thực, quyền, storage | Chưa có endpoint demo; chỉ thiết kế, chưa chạy |

Thư viện [common cases](api-testing-skill/references/common-cases.md) là menu theo loại API. Mỗi case được giữ cần **một rủi ro riêng hoặc một partition/transition mới**. Nếu không giải thích được điểm mới, gộp.

## Đo AI bằng tiền công QA tiết kiệm và lỗi bắt được

Với mô hình 20 endpoint/1.000 ứng viên ở [phần 3](README.md), lưu một ledger đơn giản cho từng batch:

| Cột | Cách điền |
| --- | --- |
| `source_version`, `endpoint`, `risk` | Spec/ticket phiên bản nào và rủi ro nào |
| `candidate_id`, `duplicate_of`, `decision` | Giữ, gộp, hoãn, bỏ và lý do |
| `expected_source`, `oracle` | Không có nguồn/oracle thì chưa thành case xác nhận |
| `implementation`, `run_id`, `verdict` | Đường dẫn test, build/env/time và evidence thật |
| `review_minutes`, `execution_minutes`, `maintenance_minutes` | Đo để so với baseline manual |

Một dashboard có thể báo 1.000 case được sinh nhưng chỉ 720 khác biệt và 180 được tự động hóa. Không lấy **số dòng AI tạo ra** làm năng suất QA. Theo dõi thêm mutation/counterexample: cố ý làm backend tạo hai order, bỏ check chữ ký hoặc ghi ledger hai lần; test tương ứng phải đỏ. Nếu không, đó là xanh giả.

## Guardrail cho repo public

- Chỉ đưa contract/fixture giả định hoặc dữ liệu dự án đã được phép công bố; không paste log chứa token, URL nội bộ, email khách, payment ID thật cho agent.
- Agent có thể đọc repo nhưng **không tự suy quyền chạy test ghi dữ liệu** trên staging dùng chung. Ghi rõ environment và phạm vi trước khi run.
- Review diff, file mới, report và terminal output trước commit. `.gitignore` chỉ là lớp cuối, không thay secret scanning và review.
- Nếu agent không chạy được vì thiếu server/quyền, kết quả là **NOT RUN**, kèm lệnh đã thử và nguyên nhân; không suy PASS từ code hoặc mock.

## Tham chiếu công cụ

Skill dùng lại được ở [SKILL.md](api-testing-skill/SKILL.md). Codex: [quickstart](https://learn.chatgpt.com/docs/quickstart), [skills](https://learn.chatgpt.com/docs/build-skills). Antigravity: [workspace skills](https://antigravity.google/docs/skills). Claude Code: [overview](https://code.claude.com/docs/en/overview), [skills](https://code.claude.com/docs/en/skills). Cú pháp và quyền có thể đổi theo phiên bản; kiểm tài liệu trước khi cài.

---

[← Phần 3: API Testing với AI](README.md) · [🏠 Trang chủ](../README.md) · [Xem Skill Mẫu →](api-testing-skill/SKILL.md) · [Phần 4: Postman →](../04-postman/README.md)
