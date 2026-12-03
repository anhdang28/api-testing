# 3. API testing với AI: 1.000 case xanh có nghĩa gì?

## Câu chuyện

Trong kịch bản giả định, một agent đọc 20 endpoint trong luồng MiniShop ↔ ví ABC và đề xuất 1.000 test case. Dashboard hiện 980 PASS. Nhưng không có case nào gửi lại `POST /orders` sau timeout, cũng không kiểm tra ví đã thu tiền mấy lần. QA không cần thêm một con số đẹp; QA cần **case đúng rủi ro, expected có nguồn và evidence chứng minh trạng thái hệ thống**.

## 3.0. Đo tác dụng trong một dự án cụ thể

Giả sử luồng MiniShop ↔ ví ABC có [20 endpoint](../01-api-testing/README.md). Bảng sau là **mô hình tính thử (minh họa phương pháp đo ROI)**, không phải số liệu từ một dự án production cụ thể:

| Bước | Cách tính minh họa | Ý nghĩa |
| --- | --- | --- |
| Sinh ứng viên | 20 endpoint × trung bình 50 góc kiểm tra = **1.000 đề xuất** | Đây là inventory để review, chưa phải 1.000 test case hợp lệ |
| Lọc trùng/không áp dụng | 1.000 − 280 = **720 case riêng biệt** | Gộp case cùng expected và cùng rủi ro; ghi lý do loại |
| Chọn regression theo rủi ro | 300 case quan trọng, gồm checkout/auth/payment | Không tự động hóa mọi case chỉ để tăng tỷ lệ |
| Chọn automation | 180 case ổn định, có oracle và data setup | 120 case còn lại chạy manual/exploratory theo kế hoạch |
| Baseline manual | 300 × 4 phút = **1.200 phút = 20 giờ/run** | Cần đo thực tế nếu muốn dùng làm thành tích |
| Sau automation | 20 phút CI + 70 phút triage + 120 × 4 phút manual = **570 phút = 9,5 giờ/run** | Tiết kiệm giả định **10,5 giờ/run (52,5%)** |

Nếu tốn 60 giờ xây bộ automation và 4 giờ/tháng bảo trì, với 4 lần regression/tháng thì lợi ích ròng giả định là `4 × 10,5 − 4 = 38 giờ/tháng`; hoàn vốn khoảng `60/38 ≈ 1,6 tháng`. Công thức chỉ có giá trị khi thời gian thủ công, triage, flakiness, bảo trì và số lần release được đo từ dự án thật.

**Chỉ số nên theo dõi cùng nhau:** số yêu cầu rủi ro cao có case và run mới; số regression được bắt trước release; thời gian từ code change đến feedback; tỉ lệ test flaky/xanh giả; thời gian QA điều tra fail; lỗi lọt production; chi phí bảo trì. `PASS/total` một mình không chứng minh feature mới không ảnh hưởng feature cũ.

> [!IMPORTANT]
> **Đừng trộn các loại coverage:** Chốt trước tập `N` yêu cầu đã xác nhận trong scope. Với cùng mẫu số đó, tách rõ 3 chỉ số theo chuẩn traceability:
> - `D/N` — đã thiết kế đầy đủ test case (có expected source & oracle)
> - `A/N` — đã có test automation được review
> - `V/N` — đã kiểm chứng bằng lần chạy mới có evidence
>
> Một yêu cầu còn thiếu biến thể rủi ro cao chưa được tính là đủ ở mức tương ứng. 1.000 case AI đề xuất chỉ là **candidate inventory**, không làm tăng `V/N`.

## 3.1. Thiết lập và làm việc với Codex, Antigravity, Claude Code

Ba công cụ đều có thể đọc repo, hỗ trợ viết/chỉnh test và dùng skill; khả năng cụ thể thay đổi theo phiên bản, quyền và môi trường. Bảng ưu/nhược dưới đây là **đánh giá cho workflow QA MiniShop**, không phải cam kết của nhà cung cấp.

| Công cụ | Setup gọn cho repo QA | Hợp khi | Cần kiểm soát |
| --- | --- | --- | --- |
| **Codex** | Mở `api-testing` trong Codex/CLI; ghi quy tắc bền vững ở `AGENTS.md`; cung cấp spec, case ID và môi trường; dùng skill mẫu nếu đã cài vào vị trí được phiên bản Codex hỗ trợ | QA/dev muốn làm việc trực tiếp với code, diff, terminal và review theo repo | Kiểm quyền chạy lệnh, quyền mạng, dữ liệu được gửi cho agent; xem diff và kết quả test thật |
| **Google Antigravity** | Mở project; đặt skill cấp workspace trong `.agents/skills/<name>/SKILL.md`; giao nhiệm vụ theo một case/luồng và xem artifact/diff | Muốn quản lý task agent theo workspace, editor/terminal/browser | Tránh để agent chạy test ghi dữ liệu trên môi trường chung; kiểm kết quả và đường dẫn skill theo phiên bản |
| **Claude Code** | Mở terminal trong repo, chạy `claude`; đặt quy tắc repo trong `CLAUDE.md` hoặc `AGENTS.md` theo hướng dẫn hiện hành; skill trong `.claude/skills/<name>/SKILL.md` | Team quen terminal, muốn review code và chia nhỏ công việc | Context từ repo có thể thiếu quyết định nghiệp vụ; kiểm lệnh, secret và bằng chứng chạy |

**Cách thực hành một vòng trên từng công cụ:**

| Bước | Codex | Antigravity | Claude Code |
| --- | --- | --- | --- |
| Chuẩn bị | Mở workspace `api-testing`, cho agent đọc casebook và test code; đăng ký skill theo bản Codex đang dùng | Mở project, đặt bản sao skill vào `.agents/skills/design-api-tests/`, kiểm workspace scope | Mở terminal ở root, đặt bản sao skill vào `.claude/skills/design-api-tests/`, chạy `claude` |
| Giao việc | Dùng prompt thiết kế ở [AI QA lab](review-playbook.md), yêu cầu chỉ xuất matrix trước | Cùng prompt, yêu cầu artifact matrix/diff, không cho chạy ghi dữ liệu ngoài demo | Cùng prompt, yêu cầu source→case→oracle và danh sách câu hỏi |
| Kiểm kết quả | QA sửa expected; yêu cầu implement 1–2 P0, xem diff, chạy fixture nếu có quyền | Đọc artifact và diff; xác nhận môi trường trước khi agent thao tác | Xem diff/lệnh terminal; tách agent review hoặc review tay với phản ví dụ |
| Chốt | Ghi case ID, đường dẫn test, lệnh, run ID, gap | Cùng chuẩn bằng chứng | Cùng chuẩn bằng chứng |

Ba tool có giao diện/quyền khác nhau, nên **đầu ra QA phải giống nhau**: case có nguồn, code có oracle và report có bằng chứng. Chưa có quyền chạy thì ghi NOT RUN. Không copy skill vào repo thật nếu team đã có quy tắc/skill khác mà chưa đối chiếu; bản trong đây là ví dụ để review.

**Một prompt có đầu vào rõ:**

> Đọc hợp đồng MiniShop cho `POST /orders` và quy tắc Idempotency-Key. Tách điều đã xác nhận, suy luận và câu hỏi. Tạo test matrix có case ID, rủi ro, expected source và cách chứng minh side effect. Chưa sửa code. Đánh dấu case trùng và case chưa có oracle.

Sau khi QA chốt expected, mới yêu cầu agent viết test cho case đã chọn, chạy trên môi trường được phép và báo `file:line`, lệnh chạy, kết quả, gap. Cách này giữ AI ở vai trò **đề xuất và thực thi có kiểm chứng**; QA vẫn quyết định rủi ro và kỳ vọng nghiệp vụ.

[AI QA lab](review-playbook.md) có prompt đầy đủ cho **agent thiết kế → QA chốt → agent độc lập tìm phản ví dụ**, ví dụ code xanh giả, cách gộp case trùng và bảng đo công sức review/maintenance. Có thể áp dụng cùng một quy trình trên cả ba công cụ; đường dẫn skill và quyền chạy lệnh phải theo phiên bản thực tế.

**Nguồn setup:** [Codex quickstart](https://learn.chatgpt.com/docs/quickstart) và [Codex skills](https://learn.chatgpt.com/docs/build-skills); [Antigravity skills](https://antigravity.google/docs/skills); [Claude Code overview](https://code.claude.com/docs/en/overview) và [skills](https://code.claude.com/docs/en/skills). Kiểm tài liệu của phiên bản đang dùng trước khi áp dụng đường dẫn cấu hình.

## 3.2. Build skill API testing hiệu quả

[Skill mẫu `design-api-tests`](api-testing-skill/SKILL.md) biến một yêu cầu lặp lại thành quy trình: đọc nguồn → chọn case theo rủi ro → nối expected với nguồn → viết test khi được yêu cầu → chạy và báo bằng chứng. [Thư viện common cases](api-testing-skill/references/common-cases.md) cho GET list/detail, POST, PATCH/DELETE, auth, async/webhook, upload; mỗi mục là **gợi ý cần lọc theo hợp đồng**, không phải checklist tự động nhân bản cho mọi API.

### Các lỗi AI hay tạo trong bộ test

| Lỗi | Dấu hiệu trong MiniShop | Cách review |
| --- | --- | --- |
| **Xanh giả** | Chỉ assert `status=201`, không đọc lại order/reservation | Hỏi “nếu server tạo hai đơn, test này có đỏ không?” |
| **Sót case** | 1.000 case nhưng thiếu retry sau timeout hoặc callback lặp | So case inventory với rủi ro/requirement, kiểm gap theo loại API |
| **AI tự đoán yêu cầu** | Tự gán 403 cho mọi trường hợp không có quyền | Gắn expected với spec/ticket; chưa rõ thì ghi câu hỏi |
| **Case trùng** | 20 biến thể đều gửi title rỗng và chờ cùng lỗi | Gộp theo partition/rule và giữ biến thể có giá trị mới |
| **Assertion quá cứng** | Mong `orderId=123`, response time luôn dưới 200 ms | Chỉ khóa bất biến từ hợp đồng; ID/timing động theo môi trường |
| **Assertion quá lỏng** | `status < 500`, body chỉ “có id” | Kiểm status đúng, schema, giá, trạng thái, side effect |
| **Lộ dữ liệu** | Agent commit environment có bearer token hoặc log khách hàng | Dùng secret store; review diff/report; mask trước khi chia sẻ |
| **Reviewer agent đồng thuận giả** | Reviewer chỉ lặp lại lời agent viết test | Cho reviewer đọc nguồn và test độc lập, yêu cầu tìm phản ví dụ cụ thể |

### Hai lượt review có tác dụng khác nhau

1. **QA review yêu cầu và thiết kế:** expected source, rủi ro, partition, case trùng, trường hợp chưa rõ.
2. **Reviewer độc lập review test đã viết:** xem source và code, đặt tình huống bug giả định (“server tạo hai order nhưng trả cùng ID”) để thử xem assertion có bắt được không; kiểm test data, cleanup, secret và báo cáo run.

Reviewer không tự “approve” nghiệp vụ thay QA. Nếu không chạy được test, ghi **NOT RUN** cùng nguyên nhân; không suy ra PASS từ việc code nhìn có vẻ đúng.

**Nguồn:** [OpenAI/Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Antigravity agent skills](https://antigravity.google/docs/skills) · [Claude Code skills](https://code.claude.com/docs/en/skills).

---

[← Phần 2: Playwright API Automation](../02-playwright/README.md) · [🏠 Trang chủ](../README.md) · [Đọc tiếp: AI Review Playbook →](review-playbook.md) · [Phần 4: Postman →](../04-postman/README.md)
