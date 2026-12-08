# TASK SETTING — CẤU HÌNH HỆ THỐNG & THÔNG TIN CÁ NHÂN

> **Ngày lập:** 08/12/2026  
> **Phạm vi:** Database (Migration), Backend (FastAPI) & Frontend (React 19 + TypeScript + Tailwind CSS)  
> **Mục tiêu:** Cho phép người dùng (`OWNER` và `STAFF`) cập nhật thông tin cá nhân & đổi mật khẩu; đồng thời cho phép Chủ tiệm / Chủ xưởng (`OWNER`) cập nhật thông tin cửa hàng/xưởng và ngưỡng cảnh báo tồn kho mặc định.

---

## 1. KẾT QUẢ RÀ SOÁT HIỆN TRẠNG DỰ ÁN

### 1.1. Những phần đã có sẵn
- **Backend (`users` & `stores`):**
  - `backend/app/models/user.py` có các trường hồ sơ: `username`, `full_name`, `phone`, `password_hash`, `role`, `is_active`.
  - `backend/app/models/store.py` có các trường cơ bản: `name`, `store_type`, `phone`, `address`.
  - `backend/app/routers/auth.py` mới chỉ có `GET /api/v1/auth/me` để đọc thông tin người dùng hiện tại; `backend/app/core/security.py` đã có sẵn `verify_password` và `get_password_hash`.
- **Frontend:**
  - `frontend/src/types/auth.ts` đã định nghĩa `User` (`fullName`, `phone`, `storeName`, `storeAddress`, `role`, `storeType`).
  - POS có giao diện chuyển khoản VietQR dùng cấu hình mock riêng; cấu hình này không thuộc phạm vi trang Settings.

### 1.2. Những phần còn thiếu
1. Chưa có API cập nhật hồ sơ cá nhân và đổi mật khẩu cho tài khoản đang đăng nhập.
2. Chưa có trường lưu ngưỡng cảnh báo tồn kho mặc định và chưa có API cập nhật thông tin `Store`.
3. Frontend chưa có trang `SettingsPage.tsx` (hồ sơ cá nhân, đổi mật khẩu, thông tin cửa hàng và ngưỡng tồn kho mặc định), chưa đồng bộ `localStorage` (`user`) sau khi cập nhật thông tin.

---

## 2. PHÂN QUYỀN TRUY CẬP TRANG SETTING

| Nhóm cài đặt | `OWNER` (`GROCERY` & `SUPPLIER`) | `STAFF` (`GROCERY` & `SUPPLIER`) |
| :--- | :---: | :---: |
| Xem & sửa thông tin cá nhân (`full_name`, `phone`) | ✅ | ✅ |
| Đổi mật khẩu đăng nhập | ✅ | ✅ |
| Sửa thông tin Cửa hàng / Xưởng (`name`, `phone`, `address`) | ✅ | ❌ |
| Cấu hình ngưỡng cảnh báo tồn kho mặc định | ✅ | ❌ |

---

## 3. CÁC BƯỚC THỰC HIỆN CHI TIẾT

### GIAI ĐOẠN 1: DATABASE MIGRATION & MODEL

#### Task DB-SET-01: Bổ sung trường cấu hình cho `Store`
- **Files tạo mới / cập nhật:**
  - `backend/app/core/migrations/migration_04_store_settings.sql`
  - `backend/app/core/grocery_supplier_schema.sql` (cập nhật đồng bộ schema gốc)
  - `backend/app/models/store.py`
- **Các cột đề xuất thêm vào bảng `stores` (hoặc tách bảng `store_settings` quan hệ 1-1 với `stores`):**
  - `default_low_stock_threshold integer NOT NULL DEFAULT 30 CHECK (default_low_stock_threshold >= 0)` — Ngưỡng cảnh báo tồn kho mặc định khi nhập mặt hàng mới vào kho.

---

### GIAI ĐOẠN 2: BACKEND API (PROFILE & STORE SETTINGS)

#### Task BE-SET-01: Schemas & Service cho Hồ sơ cá nhân & Cửa hàng
- **Files tạo mới / cập nhật:**
  - `backend/app/schemas/settings.py` (hoặc bổ sung vào `backend/app/schemas/auth.py`)
  - `backend/app/repository/store.py` (thêm hàm `get_by_id`, cập nhật store)
  - `backend/app/services/settings.py` (hoặc mở rộng `AuthService`)
- **Schemas cần thiết:**
  - `ProfileUpdateRequest`: `full_name: str` (2–100 ký tự), `phone: str | None`.
  - `ChangePasswordRequest`: `current_password: str`, `new_password: str` (tối thiểu 6 ký tự), kiểm tra `new_password != current_password`.
  - `StoreSettingsResponse`: `id`, `name`, `store_type`, `phone`, `address`, `default_low_stock_threshold`.
  - `StoreSettingsUpdateRequest`: cho phép cập nhật từng phần (partial update), kiểm tra `default_low_stock_threshold >= 0`.
- **Lưu ý tích hợp:**
  - Cập nhật `StoreResponse` trong `backend/app/schemas/auth.py` để `/api/v1/auth/me` trả kèm thông tin cửa hàng và ngưỡng tồn kho mặc định.
  - Trong `backend/app/routers/purchase_orders.py` (dòng 274 khi khởi tạo `StoreInventory` mới lúc nhận hàng): thay số cứng `low_stock_threshold=30` bằng `grocery_store.default_low_stock_threshold`.

#### Task BE-SET-02: Xây dựng Router `/api/v1/settings`
- **File tạo mới:** `backend/app/routers/settings.py` (đăng ký vào `backend/app/main.py` với prefix `/api/v1`)
- **Endpoints:**
  1. `GET /api/v1/settings/profile` — Trả về thông tin cá nhân hiện tại (`UserResponse`).
  2. `PATCH /api/v1/settings/profile` — Cập nhật `full_name`, `phone` của `current_user` (cả `OWNER` và `STAFF`).
  3. `POST /api/v1/settings/change-password` — Kiểm tra `verify_password(current_password, current_user.password_hash)`; sai trả `400`, đúng thì hash mật khẩu mới và lưu.
  4. `GET /api/v1/settings/store` — Trả về `StoreSettingsResponse` của `current_user.store_id`.
  5. `PATCH /api/v1/settings/store` — **Chỉ `OWNER`** (`require_owner`); cập nhật thông tin cửa hàng/xưởng và ngưỡng tồn kho mặc định.

---

### GIAI ĐOẠN 3: FRONTEND — TRANG SETTING & KẾT NỐI POS

#### Task FE-SET-01: Types & Service
- **Files tạo mới / cập nhật:**
  - `frontend/src/types/settings.ts`
  - `frontend/src/services/settingsService.ts`
  - `frontend/src/services/authService.ts` (thêm hàm đồng bộ lại `user` trong `localStorage` sau khi sửa profile hoặc tên/địa chỉ cửa hàng)

#### Task FE-SET-02: Giao diện `SettingsPage.tsx` & Điều hướng
- **Files tạo mới / cập nhật:**
  - `frontend/src/pages/settings/SettingsPage.tsx`
  - `frontend/src/App.tsx`: thêm route `/settings` (bên trong `ProtectedRoute`).
  - `frontend/src/components/dashboard/Sidebar.tsx` & `Header.tsx`: thêm nút/mục **"Cài đặt"** (hoặc bấm vào thẻ hồ sơ người dùng ở Sidebar để mở `/settings`), cập nhật tiêu đề `"Cài Đặt & Thông Tin Cá Nhân"` trên `Header.tsx`.
- **Bố cục giao diện `SettingsPage.tsx` (chia Tab rõ ràng):**
  - **Tab 1 — Tài khoản cá nhân:** Form sửa Họ tên, Số điện thoại; hiển thị `username`, vai trò (`OWNER`/`STAFF`) ở dạng chỉ đọc; Form đổi mật khẩu (Mật khẩu hiện tại, Mật khẩu mới, Nhập lại mật khẩu mới).
  - **Tab 2 — Thông tin Cửa hàng / Xưởng (chỉ hiển thị với `OWNER`):** Form sửa Tên cửa hàng/xưởng, SĐT, Địa chỉ.
  - **Tab 3 — Cấu hình tồn kho (chỉ hiển thị với `OWNER`):** nhập `default_low_stock_threshold` áp dụng cho cửa hàng hoặc kho xưởng. Không thêm cấu hình ngân hàng và không có trường nội dung chân trang hóa đơn.

---

## 4. KẾ HOẠCH KIỂM THỬ (TESTING & VERIFICATION)

1. **Backend (`backend/tests/test_settings.py`):**
   - `STAFF` cập nhật được profile và đổi mật khẩu của chính mình, nhưng bị chặn `403` khi gọi `PATCH /api/v1/settings/store`.
   - Đổi mật khẩu sai mật khẩu cũ trả về `400`; mật khẩu mới hoạt động ở lần login tiếp theo.
   - `OWNER` cập nhật `default_low_stock_threshold` thành công và giá trị được áp dụng khi nhập sản phẩm mới vào kho.
2. **Frontend:**
   - Chạy `npm run lint` và `npm run build` trong `frontend/`.
   - Sửa tên/địa chỉ cửa hàng ở `/settings` -> kiểm tra `Sidebar` và thông tin cửa hàng cập nhật ngay.
   - Cập nhật ngưỡng tồn mặc định -> tạo/nhận hàng mới và xác nhận ngưỡng được áp dụng; kiểm tra trang Settings không hiển thị mục ngân hàng hoặc chân trang hóa đơn.
