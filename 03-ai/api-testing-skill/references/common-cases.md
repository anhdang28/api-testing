# Common API case ideas — chọn theo hợp đồng

Đây là thư viện gợi ý cho skill, **không phải 100% bắt buộc ở mọi API**. Mỗi case đưa vào suite phải có expected source, rủi ro và oracle quan sát được.

| Loại API | Case cần cân nhắc | Câu hỏi tránh xanh giả |
| --- | --- | --- |
| GET detail | ID hợp lệ, không tồn tại, sai định dạng; user khác; cache | Dữ liệu trả về thuộc đúng owner/phiên bản chứ? |
| GET list | rỗng, trang đầu/cuối, page size biên, filter + sort, duplicate giữa trang | Có item bị mất/trùng khi đổi trang hoặc dữ liệu biến động không? |
| POST create | hợp lệ, thiếu/sai kiểu, biên, duplicate, retry, lỗi phụ thuộc | Có đúng một tài nguyên/side effect được tạo không? |
| PUT/PATCH | sửa field cho phép, field không cho phép, xung đột version, status transition | Field khác có bị thay đổi ngoài ý muốn không? |
| DELETE/cancel | tồn tại/không tồn tại, gọi lặp, quyền, cleanup/compensation | Dữ liệu liên quan và reservation còn mồ côi không? |
| Auth/token | không/sai/hết hạn/thu hồi token, refresh, role/object/property | Có rò rỉ dữ liệu hay dùng token cũ sau logout không? |
| Async/webhook | pending → final, callback trễ/lặp/sai thứ tự, signature sai, timeout | Trạng thái cuối và ledger có nhất quán không? |
| Upload | loại file, MIME thật, size biên, tên file, ảnh lỗi, quyền | File có đọc lại được, an toàn và đúng chủ sở hữu không? |
| Transaction/retry | timeout sau khi server xử lý, cùng/khác idempotency key, đồng thời | Có thu tiền/giữ hàng hai lần hoặc rollback thiếu không? |

Ví dụ MiniShop: `POST /orders` cần retry, concurrency và đối chiếu inventory; `GET /products` cần paging/cache nhưng không có rollback. Danh mục rủi ro chung tham khảo [OWASP API Security Top 10](https://api-security.owasp.org/editions/2023/en/0x11-t10/); kỹ thuật thiết kế test tham khảo [ISTQB CTFL](https://istqb.org/wp-content/uploads/2024/11/ISTQB_CTFL_Syllabus_v4.0.1.pdf).
