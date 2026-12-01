# API Testing qua câu chuyện MiniShop

Một khách hàng bấm **Thanh toán**. Trang web chờ quá lâu nên họ bấm lần nữa. Hai đơn hàng xuất hiện, nhưng ví điện tử chỉ báo một giao dịch thành công. QA phải hỏi: request nào được gửi hai lần, server đã tạo mấy đơn, tiền và tồn kho có khớp không, callback đến trễ thì trạng thái nào đúng?

Repo này dùng một **phần mềm bán hàng giả định tên MiniShop** để đi từ tình huống thực tế đến test case, code, công cụ và nguyên lý. Các thông số, endpoint và số liệu trong ví dụ là giả định để học cách tư duy; **không phải thành tích hoặc dự án đi làm của Annie**. Khi Annie có tình huống được phép chia sẻ, ví dụ giả định sẽ được bổ sung bằng case study đã ẩn danh và có bằng chứng.

## Đọc theo câu chuyện, không theo giáo trình

| Phần | Câu hỏi dẫn đường | Nội dung |
| --- | --- | --- |
| [1. Kiến thức API testing](01-api-testing/README.md) | Vì sao một response `201` vẫn có thể là bug? | 20 endpoint, [casebook](01-api-testing/casebook.md), [12 tình huống nâng cao](01-api-testing/advanced-scenarios.md), template và chọn công cụ |
| [2. Playwright API automation](02-playwright/README.md) | Làm sao bắt lỗi tạo hai đơn khi retry? | Demo server, test code cho auth, checkout, concurrency, webhook và fixture smoke |
| [3. API testing với AI](03-ai/README.md) | 1.000 case do AI sinh ra có thật sự hữu ích? | Đo hiệu quả, Codex/Antigravity/Claude Code, skill và [review playbook](03-ai/review-playbook.md) |
| [4. Postman](04-postman/README.md) | Làm sao cả nhóm chạy cùng một luồng nhiều API? | Collection 17 request, environment, script, audit và case âm |
| [5. Newman](05-newman/README.md) | Chạy lại collection trong CI như thế nào? | Lệnh chạy, report, exit code và [workflow CI](.github/workflows/api-demo.yml) |
| [6. Hai service giao tiếp](06-service-to-service/README.md) | Ví ABC gửi callback trễ hoặc lặp thì sao? | API expose, contract, webhook, đối soát và xử lý lỗi liên service |

## Quy ước của toàn repo

- Mỗi chủ đề bắt đầu bằng **tình huống → quyết định QA → case/code → kiến thức rút ra**. Có thể giải thích lý thuyết song song khi nó giúp hiểu quyết định.
- `MiniShop` và ví `ABC` là hư cấu. Expected result của ví dụ chỉ có giá trị trong **hợp đồng giả định** được ghi tại [phần 1](01-api-testing/README.md).
- **Case cần cân nhắc** khác với **case đã chạy**. Không ghi PASS, phần trăm coverage hay thời gian tiết kiệm nếu chưa có run/evidence thật.
- Không đưa token, dữ liệu khách hàng, URL nội bộ hoặc tài liệu dự án thương mại lên repo public.

## Chạy thử ngay

```bash
cd 02-playwright/example-repo
npm run test:fixture  # Node built-in, không cần cài package/mở localhost
cd ../..
node 04-postman/collection-fixture-runner.mjs  # 17 request qua handler, không phải Newman
cd 02-playwright/example-repo
npm install
npm run typecheck
npm run test:demo     # Playwright tự bật MiniShop demo ở 127.0.0.1:3000
```

Demo chỉ là **fixture in-memory**, không chứng minh năng lực của một hệ thống bán hàng thật. [Kết quả kiểm chứng trong phiên](02-playwright/example-repo/verification.md) phân biệt phần đã chạy với Playwright/Newman chưa chạy được trong sandbox hiện tại. Muốn chạy Postman/Newman, bật demo server riêng theo [hướng dẫn](05-newman/README.md).

Ý tưởng về lộ trình học có tham khảo [api-testing-tutorial](https://github.com/hongbietcode/api-testing-tutorial); nội dung ở đây được viết lại theo hướng kể chuyện và thiết kế test có bằng chứng. Nguồn kỹ thuật chính được dẫn ngay trong từng phần.

## Đưa kinh nghiệm của Annie vào portfolio

Mỗi khi có một case được phép công bố, thêm vào phần liên quan theo mẫu ngắn: **bối cảnh và rủi ro → Annie đã quyết định/test gì → evidence đã ẩn danh → kết quả đo được → điều rút ra**. Nếu chưa được phép chia sẻ số liệu hoặc kiến trúc, giữ câu chuyện MiniShop và ghi rõ đó là mô phỏng. Cách ghi evidence, đối chiếu dữ liệu trước/sau và phân biệt case đã thiết kế với case đã chạy cũng được tham khảo từ bộ tài liệu QA tổng quát có sẵn trên máy; repo này không chép tài liệu hay dữ liệu của dự án riêng.

**Năng lực thể hiện qua bản thiết kế hiện tại:** chọn retry/idempotency vì rủi ro thu tiền hoặc giữ hàng hai lần; dùng order ID **cộng với** tồn kho và ledger làm oracle; tách test ổn định với fake wallet khỏi test callback bất đồng bộ; ghi rõ gap khi chưa có API đếm order/reservation. Đây là các **quyết định thiết kế cho ví dụ**, chưa phải bằng chứng đã triển khai trong một công ty. Khi thêm case thật, thay nhận định bằng phạm vi Annie trực tiếp làm, run ID và tác động đo được.
