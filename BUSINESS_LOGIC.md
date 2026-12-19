# QUY TẮC NGHIỆP VỤ HỆ THỐNG (BUSINESS LOGIC)

Tài liệu quy định chi tiết các luồng xử lý dữ liệu, điều kiện ràng buộc giao dịch và sự biến động tồn kho, dòng tiền giữa Tạp hoá và Xưởng.

---

## 1. Xác thực & Phân quyền (Auth & Roles)

* **Phân định loại cơ sở (`stores.store_type`) và vai trò (`users.role`):**
  * Mỗi tài khoản (`users`) thuộc về một cơ sở (`store_id`) có loại hình `GROCERY` (Tạp hóa) hoặc `SUPPLIER` (Xưởng / Nhà cung cấp).
  * Trong mỗi cơ sở có vai trò `OWNER` (Chủ cơ sở — mỗi cơ sở tối đa 1 `OWNER`) và `STAFF` (Nhân viên).
  * `GROCERY STAFF` được phép bán hàng tại quầy POS, tra cứu gợi ý sản phẩm và xác nhận nhận đơn hàng B2B (`SHIPPING` → `RECEIVED`), không được truy cập báo cáo tài chính, quản trị kho hay nhân sự.
  * `SUPPLIER STAFF` được phép ghi nhận lô sản xuất, xem đơn `CONFIRMED`/`SHIPPING` và chuyển đơn `CONFIRMED` → `SHIPPING`, không được duyệt/từ chối đơn `PENDING`, tạo sản phẩm mới hay truy cập Dashboard/kho quản trị xưởng.
  * Phiên làm việc qua JWT lưu định danh `sub` (`user_id`), `store_id` và `role`.

---

## 2. Bán lẻ tại quầy POS (Sales Flow - Tạp hoá)

* **Quét mã vạch & tìm kiếm:**
  * Quét `products.barcode` hoặc tìm theo `custom_name` / `original_name` trong `store_inventories` của chính tiệm đang đăng nhập.
  * Quét trùng mã trên giao diện POS: Tự động cộng dồn số lượng mặt hàng trong giỏ hàng hiện tại.
* **Quy tắc trừ tồn kho & Chặn bán âm:**
  * Tại thời điểm bấm "Thanh toán", hệ thống khóa dòng tồn kho (`FOR UPDATE`) và kiểm tra điều kiện:
    `store_inventories.quantity >= cart_quantity`
  * Nếu không đủ hàng: Hủy giao dịch và trả về lỗi `400 Bad Request` kèm tên mặt hàng thiếu hụt.
  * Nếu đủ hàng: Thực hiện trừ kho ngay lập tức:
    `quantity_mới = quantity_cũ - cart_quantity`
* **Snapshot giá bán:**
  * Giá bán thực tế tại thời điểm giao dịch **bắt buộc** lưu vào `sales_order_items.unit_price`.
  * Việc thay đổi `selling_price` trong tương lai tuyệt đối không làm sai lệch doanh thu của các hoá đơn cũ.
* **Cảnh báo tồn kho tối thiểu (`LOW_STOCK`):**
  * Nếu sau khi trừ, `quantity <= low_stock_threshold`, hệ thống tự động tạo hoặc cập nhật bản ghi trong bảng `notifications` với `type = 'LOW_STOCK'` để cảnh báo chủ tiệm.

---

## 3. Nhập hàng B2B qua ứng dụng (Tạp hoá <-> Xưởng liên kết)

Quy trình giao dịch qua các trạng thái của `purchase_orders`:
`[PENDING]` ──(Xưởng duyệt)──> `[CONFIRMED]` ──(Xưởng gửi hàng)──> `[SHIPPING]` ──(Tạp hoá nhận)──> `[RECEIVED]`
`[PENDING]` ──(Xưởng từ chối)──> `[CANCELLED]`

1. **Tạo đơn đặt hàng (`PENDING`):**
   * Tiệm tạp hoá (`grocery_store_id`) chọn Xưởng (`supplier_store_id`) và danh sách sản phẩm.
   * Kiểm tra tồn kho xưởng đủ tại thời điểm đặt; kho tiệm và kho xưởng đều **chưa thay đổi**.
   * Gửi thông báo `PO_STATUS_CHANGED` đến Chủ xưởng.
2. **Xưởng duyệt đơn (`CONFIRMED`):**
   * Kiểm tra tồn kho xưởng >= số lượng đặt tại thời điểm duyệt; chưa trừ kho ngay.
   * Gửi thông báo `PO_STATUS_CHANGED` đến tiệm tạp hoá.
3. **Xưởng giao hàng (`SHIPPING`):**
   * Kiểm tra tồn kho xưởng >= số lượng đặt (nếu chưa đủ hàng do đơn khác giao trước thì trả `409` để đợi xưởng sản xuất/nhập thêm hàng) và **trừ tồn kho xưởng** ngay khi chuyển sang `SHIPPING`.
   * Nếu tồn kho xưởng giảm xuống `<= low_stock_threshold`, tạo thông báo `LOW_STOCK` cho chủ xưởng.
   * Gửi thông báo `PO_STATUS_CHANGED` đến tiệm tạp hoá.
4. **Tạp hoá bấm xác nhận nhận hàng (`RECEIVED`):**
   * Thực hiện trong 1 Transaction:
     1. Cộng số lượng vào `store_inventories` của tiệm (tạo mới nếu tiệm chưa có mặt hàng này).
     2. Cập nhật lại giá vốn `cost_price` trong `store_inventories` của tiệm dựa trên `purchase_order_items.unit_price`.
     3. Đồng bộ trạng thái cảnh báo `LOW_STOCK` (tự động đánh dấu đã đọc nếu tồn kho vượt ngưỡng).
     4. Ghi nhận thời điểm `received_at` và gửi thông báo `PO_STATUS_CHANGED` cho xưởng.
5. **Từ chối đơn (`CANCELLED`):**
   * Xưởng (chỉ `SUPPLIER OWNER`) có thể từ chối đơn đang `PENDING` kèm lý do (`cancellation_reason`).
   * Gửi thông báo `PO_STATUS_CHANGED` kèm lý do hủy đến tiệm tạp hoá.

---

## 4. Nhập hàng thủ công từ nguồn ngoài (Manual Import)

* Áp dụng khi tiệm tạp hoá nhập hàng từ chợ đầu mối hoặc nhà cung cấp truyền thống không dùng app.
* **Đặc điểm bản ghi:**
  * Lưu riêng vào bảng `manual_purchase_receipts` (tách khỏi `purchase_orders` B2B), ghi nhận `supplier_name`, `quantity`, `unit_cost`, `total_amount` và `received_at`.
* **Xử lý tồn kho:**
  * Cộng trực tiếp số lượng vào `store_inventories` của tiệm (nếu sản phẩm chưa có trong kho tiệm thì khởi tạo bản ghi mới) và cập nhật `cost_price` (cũng như `selling_price` nếu có nhập).
