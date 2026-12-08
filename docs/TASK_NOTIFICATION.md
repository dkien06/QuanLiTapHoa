# TASK NOTIFICATION — KẾ HOẠCH XÂY DỰNG HỆ THỐNG THÔNG BÁO

> **Ngày lập:** 08/12/2026  
> **Phạm vi:** Backend (FastAPI + SQLAlchemy Async + PostgreSQL) & Frontend (React 19 + TypeScript + Tailwind CSS)  
> **Mục tiêu:** Hoàn thiện hệ thống thông báo nội bộ cho cả 2 vai trò **Chủ tiệm tạp hóa / Nhân viên (`GROCERY`)** và **Nhà cung cấp / Xưởng (`SUPPLIER`)**, đồng bộ với đặc tả trong `BUSINESS_LOGIC.md`, `DATABASE_SCHEMA.md` và Task FE-10 trong `docs/TASK.md`.

---

## 1. KẾT QUẢ RÀ SOÁT HIỆN TRẠNG DỰ ÁN

### 1.1. Những phần đã có sẵn
1. **Cơ sở dữ liệu & SQLAlchemy Model:**
   - `backend/app/core/grocery_supplier_schema.sql` và `backend/app/models/notification.py` đã định nghĩa đầy đủ bảng `notifications` và enum `NotificationType` (`PO_STATUS_CHANGED`, `LOW_STOCK`, `GENERAL`).
   - Có sẵn index `idx_notifications_user_read_created` trên `(user_id, is_read, created_at DESC)` để tối ưu truy vấn thông báo chưa đọc.
   - Có sẵn ràng buộc toàn vẹn `ck_notification_reference` bắt buộc đúng khóa ngoại theo từng loại:
     - `PO_STATUS_CHANGED`: `purchase_order_id IS NOT NULL` và `store_inventory_id IS NULL`.
     - `LOW_STOCK`: `store_inventory_id IS NOT NULL` và `purchase_order_id IS NULL`.
     - `GENERAL`: cả `purchase_order_id` và `store_inventory_id` đều phải `NULL`.
2. **Logic sinh thông báo bước đầu:**
   - `OrderService.checkout` (`backend/app/services/order.py`) đã kiểm tra `inventory.quantity <= inventory.low_stock_threshold` khi bán hàng POS và tạo bản ghi `Notification(type=NotificationType.LOW_STOCK, ...)`.
   - `OrderRepository` (`backend/app/repository/order.py`) có sẵn hàm tạm `add_notifications` (kèm ghi chú kiến trúc cần tách sang `NotificationRepository`).
3. **Giao diện Frontend:**
   - `Header.tsx` (`frontend/src/components/dashboard/Header.tsx`) đang được dùng chung qua `DashboardShell.tsx` ở các màn hình chính, đã có nút icon chuông (`Bell`) và một chấm đỏ tĩnh làm placeholder.

### 1.2. Những lỗ hổng & điểm cần khắc phục
1. **Chưa có API & tầng xử lý riêng cho Notification:**
   - Thiếu `NotificationRepository`, `NotificationService`, `schemas/notification.py`, `routers/notifications.py` và chưa gắn router vào `backend/app/main.py`.
2. **Cảnh báo `LOW_STOCK` khi bán POS còn thiếu sót nghiệp vụ:**
   - `OrderService.checkout` hiện gán `user_id = current_user.id`. Nếu thu ngân (`STAFF`) bán hàng khiến kho chạm ngưỡng, chủ tiệm (`OWNER`) sẽ không nhận được thông báo.
   - Chưa kiểm tra chống trùng (deduplication): nếu một sản phẩm đã dưới ngưỡng và liên tục phát sinh hóa đơn bán lẻ trước khi nhập lại hàng, mỗi lần checkout sẽ sinh thêm một thông báo `LOW_STOCK` gây nhiễu.
   - Các API chỉnh kho thủ công (`backend/app/routers/inventory.py` và `backend/app/routers/supplier_inventory.py`) khi giảm tồn kho xuống `<= low_stock_threshold` chưa phát sinh cảnh báo `LOW_STOCK`.
3. **Luồng đơn hàng B2B chưa sinh thông báo `PO_STATUS_CHANGED`:**
   - `backend/app/routers/purchase_orders.py` (`create_purchase_order`, `update_purchase_order_status`) chưa tạo thông báo khi:
     - Tạp hóa tạo đơn mới (`PENDING`) -> báo cho Xưởng.
     - Xưởng duyệt (`CONFIRMED`), giao hàng (`SHIPPING`), hoặc hủy/từ chối (`CANCELLED`) -> báo cho Tạp hóa.
     - Tạp hóa xác nhận đã nhận hàng (`RECEIVED`) -> báo cho Xưởng.
4. **Frontend chưa có Trung tâm thông báo:**
   - Nút chuông trên `Header.tsx` chưa gọi API, chưa hiển thị badge số lượng chưa đọc thực tế, chưa có dropdown danh sách thông báo, chưa đánh dấu đã đọc và chưa điều hướng khi bấm vào thông báo.

---

## 2. KIẾN TRÚC TỔNG THỂ PHẦN NOTIFICATION

### 2.1. Luồng dữ liệu End-to-End
```text
[Sự kiện phát sinh]
  ├─ POS Checkout (services/order.py)              ──► LOW_STOCK
  ├─ Điều chỉnh giảm tồn kho (inventory routers)   ──► LOW_STOCK
  └─ Tạo / Đổi trạng thái đơn B2B (purchase_orders)──► PO_STATUS_CHANGED
          │
          ▼
  NotificationService (xác định người nhận, chống trùng, tuân thủ ck_notification_reference)
          │
          ▼
  NotificationRepository ──► Bảng `notifications` (PostgreSQL)
          │
          ▼
  REST API `/api/v1/notifications/*`
          │
          ▼
  Frontend (`notificationService.ts` + `NotificationDropdown.tsx` trong `Header.tsx`)
```

### 2.2. Quyết định kỹ thuật chính
1. **Cơ chế cập nhật phía Frontend:** Sử dụng **HTTP Polling định kỳ** (ví dụ gọi `/api/v1/notifications/unread-count` mỗi 30 giây, kết hợp tải lại khi mở dropdown, khi quay lại tab trình duyệt, hoặc ngay sau khi thực hiện thao tác nghiệp vụ). Cách này phù hợp với kiến trúc REST hiện tại của FastAPI + Axios, không phát sinh phức tạp về xác thực WebSocket/SSE qua query token.
2. **Quy tắc chọn người nhận (`user_id`):**
   - Dùng `UserRepository.get_by_store_id(store_id)` lọc các user có `is_active == True`.
   - Với `LOW_STOCK`: gửi cho `OWNER` của `store_id` (hoặc toàn bộ user active nếu cần nhân viên cùng theo dõi).
   - Với `PO_STATUS_CHANGED`:
     - Tạp hóa tạo đơn / xác nhận nhận hàng (`PENDING`, `RECEIVED`) -> gửi cho các user active (hoặc `OWNER`) của `supplier_store_id`.
     - Xưởng duyệt / giao / hủy đơn (`CONFIRMED`, `SHIPPING`, `CANCELLED`) -> gửi cho `created_by` và `OWNER` của `grocery_store_id` (loại trùng `user_id`).
3. **Tuân thủ `ck_notification_reference`:** Mọi hàm tạo thông báo phải đi qua `NotificationService` để đảm bảo:
   - `LOW_STOCK` luôn truyền `store_inventory_id` và để `purchase_order_id = None`.
   - `PO_STATUS_CHANGED` luôn truyền `purchase_order_id` và để `store_inventory_id = None`.
   - `GENERAL` để cả hai trường là `None`.

---

## 3. CÁC BƯỚC THỰC HIỆN CHI TIẾT

### GIAI ĐOẠN 1: BACKEND CORE (REPOSITORY, SCHEMA, SERVICE)

#### Task BE-NOTI-01: Xây dựng `NotificationRepository`
- **File tạo mới:** `backend/app/repository/notification.py`
- **Công việc chi tiết:**
  - Tạo class `NotificationRepository(db: AsyncSession)` với các phương thức:
    - `add_notifications(self, notifications: list[Notification]) -> None`: thêm hàng loạt thông báo vào session.
    - `list_by_user(self, user_id: uuid.UUID, unread_only: bool = False, page: int = 1, page_size: int = 20) -> tuple[list[Notification], int]`: truy vấn theo `user_id`, sắp xếp `created_at DESC`, hỗ trợ lọc `is_read == False`, phân trang và đếm tổng số bản ghi.
    - `count_unread(self, user_id: uuid.UUID) -> int`: đếm nhanh số thông báo chưa đọc (tận dụng index `idx_notifications_user_read_created`).
    - `get_by_id_for_user(self, notification_id: uuid.UUID, user_id: uuid.UUID) -> Notification | None`: lấy 1 thông báo thuộc quyền sở hữu của user.
    - `mark_as_read(self, notification_id: uuid.UUID, user_id: uuid.UUID) -> Notification | None`: cập nhật `is_read = True` (không commit trong repo hoặc rõ ràng theo convention commit ở service/router).
    - `mark_all_as_read(self, user_id: uuid.UUID) -> int`: `UPDATE notifications SET is_read = true WHERE user_id = :uid AND is_read = false`, trả về số dòng được cập nhật.
    - `get_unread_low_stock_user_ids(self, store_inventory_id: uuid.UUID, user_ids: list[uuid.UUID]) -> set[uuid.UUID]`: kiểm tra những user nào đang có thông báo `LOW_STOCK` chưa đọc cho cùng `store_inventory_id` để tránh spam.

#### Task BE-NOTI-02: Định nghĩa Pydantic Schemas cho Notification
- **File tạo mới:** `backend/app/schemas/notification.py`
- **File cập nhật (nếu cần export):** `backend/app/schemas/__init__.py`
- **Công việc chi tiết:**
  - `NotificationItemResponse`:
    - `id: UUID`
    - `type: NotificationType`
    - `title: str`
    - `content: str`
    - `purchase_order_id: UUID | None`
    - `store_inventory_id: UUID | None`
    - `is_read: bool`
    - `created_at: datetime`
  - `NotificationListResponse`:
    - `items: list[NotificationItemResponse]`
    - `total: int`
    - `unread_count: int`
    - `page: int`
    - `page_size: int`
    - `total_pages: int`
  - `NotificationUnreadCountResponse`:
    - `unread_count: int`
  - `NotificationMarkReadResponse`:
    - `id: UUID`
    - `is_read: bool`
  - `NotificationMarkAllReadResponse`:
    - `updated_count: int`

#### Task BE-NOTI-03: Xây dựng `NotificationService`
- **File tạo mới:** `backend/app/services/notification.py`
- **Công việc chi tiết:**
  - Khởi tạo từ `NotificationRepository` và `UserRepository` (dùng chung `AsyncSession` để tham gia chung transaction với các nghiệp vụ chính).
  - Các hàm nghiệp vụ đọc/cập nhật cho người dùng:
    - `list_notifications(current_user, unread_only, page, page_size) -> NotificationListResponse`
    - `get_unread_count(current_user) -> NotificationUnreadCountResponse`
    - `mark_read(current_user, notification_id) -> NotificationMarkReadResponse` (trả `404` nếu không tìm thấy hoặc không thuộc về `current_user`).
    - `mark_all_read(current_user) -> NotificationMarkAllReadResponse`
  - Các hàm helper tạo thông báo nội bộ (chỉ `add` vào session, không tự `commit` để caller commit chung transaction):
    - `notify_low_stock(store_id: uuid.UUID, inventory: StoreInventory, product_name: str) -> None`:
      - Tìm người nhận phù hợp trong `store_id` (ưu tiên `OWNER` đang `is_active`).
      - Lọc bỏ user đã có thông báo `LOW_STOCK` chưa đọc cho `inventory.id`.
      - Tạo `Notification` với `type=NotificationType.LOW_STOCK`, `store_inventory_id=inventory.id`, `purchase_order_id=None`.
    - `notify_purchase_order_event(order: PurchaseOrder, target_status: PurchaseOrderStatus, actor: User) -> None`:
      - Xác định bên nhận (`supplier_store_id` khi `PENDING`/`RECEIVED`; `grocery_store_id` khi `CONFIRMED`/`SHIPPING`/`CANCELLED`).
      - Soạn `title` và `content` rõ ràng bằng tiếng Việt (kèm mã đơn dạng `PO-XXXXXXXX`, tên cửa hàng/xưởng và lý do hủy nếu `CANCELLED`).
      - Tạo `Notification` với `type=NotificationType.PO_STATUS_CHANGED`, `purchase_order_id=order.id`, `store_inventory_id=None`.

---

### GIAI ĐOẠN 2: BACKEND API & TÍCH HỢP VÀO CÁC LUỒNG NGHIỆP VỤ

#### Task BE-NOTI-04: Tạo Router `/api/v1/notifications`
- **File tạo mới:** `backend/app/routers/notifications.py`
- **File cập nhật:** `backend/app/main.py` (đăng ký `app.include_router(notifications_router, prefix="/api/v1")`), `backend/app/routers/__init__.py` (nếu có export).
- **Endpoints cần xây dựng (tất cả yêu cầu `Depends(get_current_user)`):**
  1. `GET /api/v1/notifications` — Query: `unread_only: bool = False`, `page: int = 1`, `page_size: int = 20`.
  2. `GET /api/v1/notifications/unread-count` — Trả về `{ "unread_count": ... }`.
  3. `PATCH /api/v1/notifications/{notification_id}/read` — Đánh dấu 1 thông báo đã đọc.
  4. `PATCH /api/v1/notifications/read-all` — Đánh dấu toàn bộ thông báo của user hiện tại là đã đọc.

#### Task BE-NOTI-05: Tái cấu trúc `OrderRepository`, `OrderService` và `pos.py`
- **Files cập nhật:**
  - `backend/app/repository/order.py`
  - `backend/app/services/order.py`
  - `backend/app/routers/pos.py`
- **Công việc chi tiết:**
  - Xóa `add_notifications` khỏi `OrderRepository` (hoàn thành ghi chú tái cấu trúc trong `order.py`).
  - Inject `NotificationRepository` / `NotificationService` (hoặc `UserRepository`) vào `OrderService` thông qua `get_order_service` ở `backend/app/routers/pos.py`.
  - Trong `OrderService.checkout`: thay đoạn tự khởi tạo `Notification(user_id=current_user.id, ...)` bằng lời gọi `await self.notification_service.notify_low_stock(...)` trước khi `commit()` để đảm bảo cả `OWNER` nhận được cảnh báo và không bị trùng lặp thông báo chưa đọc.

#### Task BE-NOTI-06: Tích hợp thông báo vào quy trình Đơn nhập B2B (`purchase_orders.py`)
- **File cập nhật:** `backend/app/routers/purchase_orders.py`
- **Công việc chi tiết:**
  - Trong `create_purchase_order` (`POST /api/v1/purchase-orders`): sau khi tạo `PurchaseOrder` (trước hoặc ngay cùng transaction `await db.commit()`), gọi `notify_purchase_order_event` để báo cho `SUPPLIER` biết có đơn hàng mới `PENDING`.
  - Trong `update_purchase_order_status` (`PATCH /api/v1/purchase-orders/{order_id}/status`):
    - Sau khi chuyển trạng thái sang `CONFIRMED`, `SHIPPING`, `CANCELLED` (do `SUPPLIER` thực hiện): tạo thông báo `PO_STATUS_CHANGED` gửi cho `GROCERY`.
    - Sau khi chuyển trạng thái sang `RECEIVED` (do `GROCERY` thực hiện): tạo thông báo `PO_STATUS_CHANGED` gửi cho `SUPPLIER`.
  - Đảm bảo load sẵn `grocery_store` / `supplier_store` hoặc tên cửa hàng để nội dung thông báo hiển thị đầy đủ, dễ hiểu.

#### Task BE-NOTI-07: Tích hợp cảnh báo tồn kho khi điều chỉnh kho thủ công
- **Files cập nhật:**
  - `backend/app/routers/inventory.py` (`update_inventory_item`)
  - `backend/app/routers/supplier_inventory.py` (`update_supplier_stock`, `adjust_supplier_stock`)
- **Công việc chi tiết:**
  - Khi cập nhật `quantity` hoặc `low_stock_threshold` làm cho `item.quantity <= item.low_stock_threshold`, gọi `NotificationService.notify_low_stock` trong cùng transaction trước khi `await db.commit()`.
  - (Mở rộng tùy chọn) Khi nhập thêm hàng khiến `quantity > low_stock_threshold`, có thể giữ nguyên lịch sử thông báo hoặc tự động đánh dấu đã đọc các thông báo `LOW_STOCK` cũ của `store_inventory_id` đó.

---

### GIAI ĐOẠN 3: FRONTEND (TYPES, SERVICE, UI TRUNG TÂM THÔNG BÁO)

#### Task FE-NOTI-01: Tạo TypeScript Types & API Service
- **Files tạo mới:**
  - `frontend/src/types/notification.ts`
  - `frontend/src/services/notificationService.ts`
- **Công việc chi tiết:**
  - Khai báo `NotificationType = 'PO_STATUS_CHANGED' | 'LOW_STOCK' | 'GENERAL'`, interface `NotificationItem`, `NotificationListResponse`, `UnreadCountResponse`.
  - Map dữ liệu snake_case từ FastAPI (`purchase_order_id`, `store_inventory_id`, `is_read`, `created_at`, `unread_count`) sang camelCase cho UI.
  - Xây dựng các hàm trong `notificationService.ts` dùng instance `api` (`frontend/src/services/api.ts`):
    - `getNotifications({ unreadOnly, page, pageSize })`
    - `getUnreadCount()`
    - `markAsRead(notificationId)`
    - `markAllAsRead()`
  - Hỗ trợ fallback an toàn hoặc mock data nếu `MOCK_MODE === true` (`frontend/src/mock/mockConfig.ts`).

#### Task FE-NOTI-02: Xây dựng Component `NotificationDropdown`
- **File tạo mới:** `frontend/src/components/notifications/NotificationDropdown.tsx`
- **Công việc chi tiết:**
  - Nút chuông trên Header kèm badge đếm số thông báo chưa đọc (`9+` nếu > 9, ẩn badge khi `0`).
  - Popover/Dropdown hiển thị danh sách thông báo:
    - Bộ lọc nhanh 2 tab: **Tất cả** | **Chưa đọc**.
    - Nút **Đánh dấu tất cả đã đọc** (gọi `markAllAsRead`).
    - Mỗi item hiển thị:
      - Icon & màu phân biệt theo `type` (`LOW_STOCK`: cảnh báo màu cam/đỏ; `PO_STATUS_CHANGED`: đơn hàng màu xanh dương/xanh lá; `GENERAL`: thông tin chung).
      - Tiêu đề, nội dung, thời gian tương đối (ví dụ: "Vừa xong", "5 phút trước", "14:20 08/12").
      - Điểm đánh dấu chưa đọc (background nhạt + chấm xanh) khi `!isRead`.
    - Click vào 1 thông báo:
      - Nếu chưa đọc -> gọi `markAsRead(item.id)` và cập nhật state tại chỗ.
      - Tự động đóng dropdown và điều hướng theo ngữ cảnh & `user.storeType`:
        - `LOW_STOCK` -> `/inventory` (nếu `GROCERY`) hoặc `/supplier/inventory` (nếu `SUPPLIER`).
        - `PO_STATUS_CHANGED` -> `/store/orders` (nếu `GROCERY`) hoặc `/supplier/orders` (nếu `SUPPLIER`).
  - Xử lý click ra ngoài (click outside) & phím `Escape` để đóng dropdown; hiển thị trạng thái loading / empty / lỗi rõ ràng.

#### Task FE-NOTI-03: Tích hợp vào `Header.tsx` & Polling
- **File cập nhật:** `frontend/src/components/dashboard/Header.tsx`
- **Công việc chi tiết:**
  - Thay nút `<Bell />` tĩnh hiện tại bằng `<NotificationDropdown user={user} />`.
  - Thiết lập polling `getUnreadCount()` mỗi 30 giây khi user đã đăng nhập (kèm dọn `clearInterval` khi unmount và lắng nghe sự kiện `focus` của `window` để cập nhật kịp thời khi chuyển tab).
  - (Cân nhắc thêm): Trên `PosPage.tsx` (`frontend/src/pages/store/PosPage.tsx`), nếu muốn thu ngân thấy cảnh báo ngay không cần rời màn hình POS thì có thể gắn thêm `<NotificationDropdown />` gọn nhẹ hoặc hiển thị toast sau checkout.

---

### GIAI ĐOẠN 4: KIỂM THỬ & NGHIỆM THU (TESTING & VERIFICATION)

#### Task TEST-NOTI-01: Kiểm thử Backend
- **File tạo mới:** `backend/tests/test_notifications.py` (theo pattern `unittest.IsolatedAsyncioTestCase` đang dùng ở `backend/tests/test_supplier_dashboard_service.py`).
- **Các kịch bản cần test:**
  1. `NotificationService.notify_low_stock`: gửi cho `OWNER`, không tạo trùng nếu đã có thông báo `LOW_STOCK` chưa đọc cho cùng `store_inventory_id`, đảm bảo `purchase_order_id is None`.
  2. `NotificationService.notify_purchase_order_event`: kiểm tra đúng người nhận ở từng trạng thái (`PENDING`/`RECEIVED` -> Supplier, `CONFIRMED`/`SHIPPING`/`CANCELLED` -> Grocery), đảm bảo `store_inventory_id is None`.
  3. Quyền truy cập API: User A không thể đánh dấu đã đọc thông báo của User B (trả về `404`).
  4. `mark_all_as_read` cập nhật đúng số lượng và đưa `unread_count` về `0`.

#### Task TEST-NOTI-02: Kiểm thử Frontend & Luồng End-to-End
- **Kiểm tra build & lint:** Chạy `npm run lint` và `npm run build` trong thư mục `frontend/`.
- **Kiểm thử luồng thực tế (2 trình duyệt / 2 tài khoản `GROCERY` và `SUPPLIER`):**
  1. Tạp hóa đặt đơn B2B -> Xưởng thấy badge chuông tăng lên, bấm vào nhảy sang `/supplier/orders`.
  2. Xưởng duyệt đơn / chuyển giao hàng / hủy đơn -> Tạp hóa thấy thông báo `PO_STATUS_CHANGED`, bấm vào nhảy sang `/store/orders`.
  3. Tạp hóa xác nhận nhận hàng (`RECEIVED`) -> Xưởng nhận thông báo đã giao thành công.
  4. Bán hàng POS hoặc chỉnh kho giảm xuống dưới ngưỡng `min_stock_alert` -> Chủ tiệm nhận thông báo `LOW_STOCK`, bấm vào nhảy sang trang kho.

---

## 4. THỨ TỰ TRIỂN KHAI ĐỀ XUẤT

| Thứ tự | Nhóm việc | Phụ thuộc | Ghi chú |
| :---: | :--- | :--- | :--- |
| 1 | `BE-NOTI-01` → `BE-NOTI-03` | Không | Dựng Repository, Schema, Service chuẩn |
| 2 | `BE-NOTI-04` | Bước 1 | Mở API `/api/v1/notifications/*` & test qua Swagger `/docs` |
| 3 | `BE-NOTI-05` → `BE-NOTI-07` | Bước 1 | Nối event `LOW_STOCK` và `PO_STATUS_CHANGED` vào POS, PO, Kho |
| 4 | `FE-NOTI-01` → `FE-NOTI-03` | Bước 2 | Dựng `notificationService`, `NotificationDropdown` và gắn vào `Header.tsx` |
| 5 | `TEST-NOTI-01` & `TEST-NOTI-02` | Bước 3 & 4 | Viết unit test backend và chạy nghiệm thu E2E 2 vai trò |
