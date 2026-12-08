# TASK TÀI KHOẢN NHÂN VIÊN & PHÂN QUYỀN (STAFF ACCOUNT & RBAC)

> **Ngày lập:** 08/12/2026  
> **Phạm vi:** Backend (FastAPI + SQLAlchemy Async + PostgreSQL) & Frontend (React 19 + TypeScript + Tailwind CSS)  
> **Mục tiêu:** Cho phép tài khoản **Chủ cửa hàng (`GROCERY` + `OWNER`)** và **Chủ xưởng (`SUPPLIER` + `OWNER`)** tạo/quản lý tài khoản **Nhân viên (`STAFF`)**, đồng thời siết chặt phân quyền ở cả Backend API và Frontend UI theo đúng nghiệp vụ của từng loại hình.

---

## 1. YÊU CẦU NGHIỆP VỤ & MA TRẬN PHÂN QUYỀN

### 1.1. Nguyên tắc tạo và quản lý tài khoản nhân viên
- Chỉ tài khoản có `role = 'OWNER'` mới được phép tạo mới, xem danh sách, chỉnh sửa, khóa/mở khóa (`is_active`) hoặc đặt lại mật khẩu cho nhân viên thuộc **cùng `store_id`** của mình.
- Tài khoản nhân viên được gán cứng `role = 'STAFF'` và `store_id = owner.store_id` (tự động kế thừa `store_type` là `GROCERY` hoặc `SUPPLIER` từ cửa hàng/xưởng của chủ).
- Nhân viên không tự đăng ký qua `/register` (trang đăng ký chỉ dùng để mở tiệm/xưởng mới với vai trò `OWNER`).

### 1.2. Ma trận quyền hạn chi tiết (`OWNER` vs `STAFF`)

| Chức năng / Nghiệp vụ | `GROCERY` + `OWNER` | `GROCERY` + `STAFF` | `SUPPLIER` + `OWNER` | `SUPPLIER` + `STAFF` |
| :--- | :---: | :---: | :---: | :---: |
| Quản lý tài khoản nhân viên | ✅ | ❌ | ✅ | ❌ |
| Dashboard thống kê & Doanh thu | ✅ | ❌ | ✅ | ❌ |
| Bán hàng tại quầy (POS) & Quét mã vạch | ✅ | ✅ | ❌ | ❌ |
| Lịch sử bán lẻ / Chi tiết hóa đơn (`GET /orders*`) | ✅ | ❌ | ❌ | ❌ |
| Quản lý kho, giá bán/giá vốn, danh mục | ✅ | ❌ | ✅ | ❌ |
| Tạo đơn nhập hàng B2B (`PENDING`) | ✅ | ❌ | ❌ | ❌ |
| Theo dõi đơn đến & Xác nhận nhận hàng (`SHIPPING` → `RECEIVED`) | ✅ | ✅ | ❌ | ❌ |
| Tạo mặt hàng mới (`POST /supplier/products`) | ❌ | ❌ | ✅ | ❌ |
| Cập nhật sản xuất lô mới (`POST /supplier/production`) | ❌ | ❌ | ✅ | ✅ |
| Duyệt / Từ chối đơn mới (`PENDING` → `CONFIRMED`/`CANCELLED`) | ❌ | ❌ | ✅ | ❌ |
| Chuẩn bị & Giao đơn đã xác nhận (`CONFIRMED` → `SHIPPING`) | ❌ | ❌ | ✅ | ✅ |

---

## 2. KẾT QUẢ RÀ SOÁT HIỆN TRẠNG DỰ ÁN

### 2.1. Những phần đã có sẵn
1. **CSDL & Models:**
   - `backend/app/models/enums.py` đã có `UserRole` (`OWNER`, `STAFF`) và `StoreType` (`GROCERY`, `SUPPLIER`).
   - `backend/app/models/user.py` đã có index `uq_one_owner_per_store` (mỗi cửa hàng/xưởng chỉ có 1 `OWNER`, cho phép nhiều `STAFF`).
   - `backend/app/models/order.py` (`SalesOrder.cashier_id`) và `backend/app/models/supplier_production.py` (`SupplierProductionBatch.recorded_by`) đã lưu vết `users.id` của người thực hiện thao tác.
2. **Backend Auth & Schemas:**
   - `backend/app/services/auth.py` đã nhúng `"role": user.role.value` và `"store_id": str(user.store_id)` vào JWT token.
   - `backend/app/schemas/auth.py` đã định nghĩa sẵn schema `StaffCreate` (hiện chưa được sử dụng).
   - `backend/app/routers/supplier_products.py` đã có sẵn kiểm tra `current_user.role != UserRole.OWNER` khi tạo sản phẩm mới.

### 2.2. Những lỗ hổng & điểm xung đột cần xử lý
1. **Chưa có API & UI Quản lý nhân viên:**
   - `backend/app/routers/auth.py` và `backend/app/services/auth.py` chưa có endpoint tạo/liệt kê/cập nhật trạng thái nhân viên.
   - `backend/app/repository/user.py` có `get_by_store_id` nhưng chưa có hàm lấy danh sách `STAFF` riêng và cập nhật user.
2. **Backend chưa chặn `STAFF` ở các API nhạy cảm:**
   - `analytics.py`, `supplier_dashboard.py`, `inventory.py`, `supplier_inventory.py`, `purchase_orders.py` hiện mới kiểm tra `get_current_user` (và một số chỗ kiểm tra `StoreType`), **chưa phân biệt `OWNER` và `STAFF`**:
     - `GROCERY` + `STAFF` hiện vẫn gọi được API doanh thu, sửa giá/sửa kho, tạo đơn B2B.
     - `SUPPLIER` + `STAFF` hiện vẫn gọi được API dashboard doanh thu, điều chỉnh kho thủ công, và **vẫn có thể duyệt/hủy đơn `PENDING`**.
3. **Frontend đang chặn sai hoặc điều hướng sai đối với `STAFF`:**
   - `frontend/src/components/auth/ProtectedRoute.tsx` (dòng 59-61) đang viết `if (user?.storeType !== 'SUPPLIER' || user.role !== 'OWNER') return <Navigate to="/dashboard" replace />;`, khiến **`SUPPLIER` + `STAFF` bị chặn hoàn toàn** không vào được `/supplier/orders` và sản xuất lô mới.
   - `frontend/src/pages/dashboard/DashboardPage.tsx` khi vào `/dashboard` mặc định render `StoreDashboardPage` hoặc `SupplierDashboardPage` cho mọi user cùng `storeType`, làm `STAFF` nhìn thấy màn hình thống kê doanh thu của chủ.
   - `frontend/src/pages/supplier/SupplierNewProductPage.tsx` đang gộp chung tab "Tạo mặt hàng mới" và "Sản xuất lô mới", đồng thời luôn gọi `supplierProductService.getCategoryOptions()` trong `useEffect` (nếu khóa API danh mục với `STAFF` thì form sản xuất lô mới sẽ bị báo lỗi nếu không tách logic fetch).
   - `frontend/src/pages/supplier/SupplierOrdersPage.tsx` đang hiển thị cả tab `PENDING` (duyệt/hủy đơn) lẫn `CONFIRMED` (chuẩn bị/giao hàng).
   - `frontend/src/components/dashboard/Sidebar.tsx` luôn hiển thị toàn bộ menu của chủ và hiển thị cứng badge `"Chủ Tiệm"` / `"Nhà Cung Cấp"` thay vì `"Nhân Viên"` khi `user.role === 'STAFF'`.
   - `frontend/src/pages/store/PosPage.tsx` (dòng 297) có nút `"Về Dashboard"` trỏ về `/dashboard` — với `GROCERY` + `STAFF` cần điều hướng về trang nhận đơn hoặc ẩn đi để tránh vòng lặp redirect.

---

## 3. CÁC BƯỚC THỰC HIỆN CHI TIẾT

### GIAI ĐOẠN 1: BACKEND — QUẢN LÝ TÀI KHOẢN NHÂN VIÊN (CRUD CHO `OWNER`)

#### Task BE-STAFF-01: Bổ sung Repository & Schemas cho Nhân viên
- **Files cập nhật:**
  - `backend/app/repository/user.py`
  - `backend/app/schemas/auth.py` (hoặc tách thêm `backend/app/schemas/staff.py`)
- **Công việc chi tiết:**
  - Trong `UserRepository`:
    - `list_staff_by_store(self, store_id: uuid.UUID) -> list[User]`: lấy tất cả user có `store_id == store_id` và `role == UserRole.STAFF`, sắp xếp theo `created_at DESC`.
    - `get_staff_by_id(self, store_id: uuid.UUID, user_id: uuid.UUID) -> User | None`: lấy đúng nhân viên thuộc cửa hàng/xưởng hiện tại (`role == UserRole.STAFF`).
  - Schemas:
    - Tái sử dụng/chuẩn hóa `StaffCreate` (`username`, `password`, `full_name`, `phone`).
    - Thêm `StaffUpdateRequest` (`full_name: str | None`, `phone: str | None`, `is_active: bool | None`, `password: str | None`).
    - Thêm `StaffItemResponse` / `StaffListResponse` (trả về `id`, `username`, `full_name`, `phone`, `role`, `is_active`, `created_at`; tuyệt đối không trả về `password_hash`).

#### Task BE-STAFF-02: Xây dựng Service & Router Quản lý nhân viên
- **Files tạo mới / cập nhật:**
  - `backend/app/services/staff.py` (hoặc mở rộng `AuthService` trong `backend/app/services/auth.py`)
  - `backend/app/routers/staff.py` (đăng ký vào `backend/app/main.py` với prefix `/api/v1/staff`)
- **Endpoints cho `OWNER` (cả `GROCERY` và `SUPPLIER`):**
  1. `GET /api/v1/staff` — Danh sách nhân viên thuộc `current_user.store_id` (chỉ `OWNER`).
  2. `POST /api/v1/staff` — Tạo tài khoản nhân viên mới:
     - Kiểm tra `current_user.role == UserRole.OWNER` (nếu `STAFF` trả `403`).
     - Kiểm tra trùng `username` (trả `400`/`409`).
     - Băm mật khẩu bằng `get_password_hash`, gán `store_id = current_user.store_id`, `role = UserRole.STAFF`, `is_active = True`.
  3. `PATCH /api/v1/staff/{staff_id}` — Cập nhật họ tên, SĐT, đặt lại mật khẩu hoặc khóa/mở khóa (`is_active`) nhân viên thuộc cùng `store_id`.

---

### GIAI ĐOẠN 2: BACKEND — SIẾT CHẶT PHÂN QUYỀN (`OWNER` vs `STAFF`)

#### Task BE-STAFF-03: Tạo Dependency phân quyền dùng chung trong `dependencies.py`
- **File cập nhật:** `backend/app/core/dependencies.py`
- **Công việc chi tiết:**
  - Xây dựng helper dependency tái sử dụng được ở mọi router:
    - `require_owner(current_user: User = Depends(get_current_user)) -> User`: trả `403 Forbidden` nếu `current_user.role != UserRole.OWNER`.
    - `get_current_store(current_user: User, db: AsyncSession) -> Store` hoặc `require_store_type(*allowed_types: StoreType)` để các router (`inventory`, `pos`, `purchase_orders`, `supplier_production`) không phải lặp lại code query `Store`.

#### Task BE-STAFF-04: Áp dụng phân quyền vào từng Router nghiệp vụ
- **Files cập nhật & quy tắc cụ thể:**
  1. **`backend/app/routers/analytics.py`:**
     - Yêu cầu `require_owner` + `StoreType.GROCERY` cho toàn bộ API doanh thu/vận hành/top sản phẩm/tỷ trọng danh mục.
  2. **`backend/app/routers/supplier_dashboard.py`:**
     - Yêu cầu `require_owner` + `StoreType.SUPPLIER` cho `GET /api/v1/supplier/dashboard`.
  3. **`backend/app/routers/pos.py`:**
     - `POST /api/v1/orders/checkout`: cho phép `StoreType.GROCERY` với cả `OWNER` và `STAFF`. (Chặn `SUPPLIER` gọi API POS).
     - `GET /api/v1/orders` và `GET /api/v1/orders/{order_id}`: **chỉ cho phép `GROCERY` + `OWNER`** (`require_owner` + `StoreType.GROCERY`). Chặn `GROCERY` + `STAFF` (`403 Forbidden`).
  4. **`backend/app/routers/inventory.py`:**
     - `GET /api/v1/inventory/suggestions`: **giữ quyền cho cả `GROCERY` `OWNER` và `STAFF`** vì màn hình `PosPage` đang gọi endpoint này để quét mã vạch & tìm kiếm sản phẩm bán lẻ.
     - `GET /api/v1/inventory`, `PATCH /api/v1/inventory/{product_id}`, và toàn bộ `/inventory/categories*`: **chỉ `OWNER`** (`require_owner`).
  5. **`backend/app/routers/supplier_inventory.py`:**
     - `GET /api/v1/supplier/inventory/search`: **cho phép cả `SUPPLIER` `OWNER` và `STAFF`** vì form Sản xuất lô mới (`ProductionBatchForm`) gọi endpoint này để chọn mặt hàng.
     - `GET /api/v1/supplier/inventory`, `PATCH /api/v1/supplier/inventory/{product_id}`, `PATCH /api/v1/supplier/inventory/{product_id}/stock`: **chỉ `SUPPLIER` + `OWNER`**.
  6. **`backend/app/routers/supplier_production.py`:**
     - `POST /api/v1/supplier/production` và `GET /api/v1/supplier/production/batches`: **cho phép cả `SUPPLIER` `OWNER` và `STAFF`** (lưu `recorded_by = current_user.id`).
  7. **`backend/app/routers/purchase_orders.py`:**
     - `GET /api/v1/purchase-orders/suppliers` và `POST /api/v1/purchase-orders`: **chỉ `GROCERY` + `OWNER`**.
     - `GET /api/v1/purchase-orders`:
       - `GROCERY` (`OWNER` & `STAFF`): xem đơn của tiệm mình (với `GROCERY` `STAFF`, ưu tiên/lọc các đơn `SHIPPING` đang giao tới để xác nhận nhận hàng).
       - `SUPPLIER` (`OWNER`): xem toàn bộ trạng thái.
       - `SUPPLIER` (`STAFF`): **chỉ lọc và trả về các đơn ở trạng thái `CONFIRMED` và `SHIPPING`** (ẩn hoàn toàn đơn `PENDING` chưa được chủ duyệt, cũng như `CANCELLED`/`RECEIVED`). Nếu client truyền query `status` khác `CONFIRMED`/`SHIPPING`, trả về danh sách rỗng hoặc từ chối theo quy tắc thống nhất.
     - `PATCH /api/v1/purchase-orders/{order_id}/status`:
       - Nếu `SUPPLIER` + `STAFF` cố chuyển từ `PENDING` sang `CONFIRMED` hoặc `CANCELLED` -> trả `403 Forbidden` (*"Chỉ chủ xưởng mới được xác nhận hoặc hủy đơn hàng."*).
       - `SUPPLIER` + `STAFF` **chỉ** được chuyển từ `CONFIRMED` sang `SHIPPING` (chuẩn bị hàng & xuất giao).
       - `GROCERY` + `STAFF` (và `OWNER`) **được** chuyển từ `SHIPPING` sang `RECEIVED` (xác nhận đã nhận hàng).

---

### GIAI ĐOẠN 3: FRONTEND — QUẢN LÝ NHÂN VIÊN & GIAO DIỆN THEO VAI TRÒ

#### Task FE-STAFF-01: Service & Trang Quản lý nhân viên cho `OWNER`
- **Files tạo mới / cập nhật:**
  - `frontend/src/types/staff.ts`
  - `frontend/src/services/staffService.ts`
  - `frontend/src/pages/staff/StaffManagementPage.tsx` (dùng chung cho cả `GROCERY` `OWNER` và `SUPPLIER` `OWNER` bên trong `DashboardShell`)
  - `frontend/src/App.tsx`: thêm route `/staff` (hoặc `/store/staff` & `/supplier/staff`)
- **Tính năng trên UI:**
  - Bảng danh sách nhân viên: Họ tên, Username, SĐT, Trạng thái (Hoạt động / Đã khóa), Ngày tạo.
  - Modal **"Tạo tài khoản nhân viên"**: nhập `fullName`, `username`, `phone`, `password` (validate tối thiểu 6 ký tự, hiển thị lỗi trùng username từ backend).
  - Hành động nhanh trên từng dòng: Khóa/Mở khóa tài khoản (`is_active`), Sửa thông tin / Đặt lại mật khẩu.

#### Task FE-STAFF-02: Cập nhật Điều hướng & Phân quyền Route (`App.tsx`, `ProtectedRoute.tsx`, `DashboardPage.tsx`)
- **Files cập nhật:**
  - `frontend/src/components/auth/ProtectedRoute.tsx`
  - `frontend/src/pages/dashboard/DashboardPage.tsx`
  - `frontend/src/App.tsx`
- **Công việc chi tiết:**
  - Tạo helper xác định trang chủ mặc định (`getDefaultRoute(user)`):
    - `OWNER` (cả Grocery & Supplier) -> `/dashboard`
    - `GROCERY` + `STAFF` -> `/pos`
    - `SUPPLIER` + `STAFF` -> `/supplier/orders` (hoặc `/supplier/production`)
  - Sửa `ProtectedRoute.tsx`:
    - Bỏ rule cứng `user.role !== 'OWNER'` đang chặn `SUPPLIER` + `STAFF` khỏi mọi route `/supplier/*`.
    - Thay bằng cấu hình phân quyền rõ ràng theo từng route:
      - `/dashboard`, `/inventory`, `/supplier/inventory`, `/staff`: chỉ `OWNER`.
      - `/pos`, `/store/orders`: `GROCERY` (`OWNER` & `STAFF`).
      - `/supplier/orders`, `/supplier/production`: `SUPPLIER` (`OWNER` & `STAFF`).
      - `/supplier/products/new`: chỉ `SUPPLIER` + `OWNER` (khi `mode !== 'production'`).
  - Trong `DashboardPage.tsx`: nếu `user.role === 'STAFF'`, tự động `<Navigate to={getDefaultRoute(user)} replace />`.

#### Task FE-STAFF-03: Cập nhật `Sidebar`, `Header` & các Màn hình làm việc của Nhân viên
- **Files cập nhật:**
  - `frontend/src/components/dashboard/Sidebar.tsx`
  - `frontend/src/components/dashboard/Header.tsx`
  - `frontend/src/pages/store/PosPage.tsx`
  - `frontend/src/pages/store/StoreOrdersPage.tsx` & `frontend/src/components/inventory/PurchaseOrderList.tsx`
  - `frontend/src/pages/supplier/SupplierNewProductPage.tsx` (hoặc tách riêng `SupplierProductionPage.tsx`)
  - `frontend/src/pages/supplier/SupplierOrdersPage.tsx`
- **Chi tiết điều chỉnh UI từng màn hình:**
  1. **`Sidebar.tsx`:**
     - Hiển thị badge đúng vai trò: `user.role === 'STAFF' ? 'Nhân Viên' : (user.storeType === 'SUPPLIER' ? 'Nhà Cung Cấp' : 'Chủ Tiệm')`.
     - Chỉ render đúng các tab theo quyền:
       - `GROCERY` + `OWNER`: Tổng quan, Bán hàng (POS), Quản lý kho, Theo dõi đơn, **Nhân viên**.
       - `GROCERY` + `STAFF`: **Bán hàng (POS)** (`/pos`), **Nhận đơn hàng** (`/store/orders`).
       - `SUPPLIER` + `OWNER`: Tổng quan, Đơn cần giao, Tạo mặt hàng mới, Kho & Điều chỉnh, **Nhân viên**.
       - `SUPPLIER` + `STAFF`: **Chuẩn bị đơn hàng** (`/supplier/orders`), **Sản xuất lô mới** (`/supplier/production`).
  2. **`PosPage.tsx`:**
     - Nếu `currentUser?.role === 'STAFF'`: thay nút `"Về Dashboard"` bằng nút chuyển sang `"Nhận đơn hàng"` (`/store/orders`) và thêm nút `"Đăng xuất"` để nhân viên không bị kẹt ở màn hình toàn màn hình POS.
  3. **`StoreOrdersPage.tsx` & `PurchaseOrderList.tsx`:**
     - Khi `user.role === 'STAFF'`: mặc định lọc sẵn tab `SHIPPING` (Đơn đang giao tới) để nhân viên thấy ngay đơn cần bấm **"Đã nhận được hàng"**; ẩn nút "Tạo đơn nhập hàng" (nếu có).
  4. **`SupplierNewProductPage.tsx` / `SupplierProductionPage.tsx`:**
     - Với `SUPPLIER` + `STAFF`: ẩn tab "Tạo mặt hàng mới", chỉ hiển thị form **Sản xuất lô mới (`ProductionBatchForm`)**, không gọi `supplierProductService.getCategoryOptions()`, và có thể hiển thị thêm bảng lịch sử các lô vừa ghi nhận từ `GET /api/v1/supplier/production/batches`.
  5. **`SupplierOrdersPage.tsx`:**
     - Với `SUPPLIER` + `STAFF`:
       - Mặc định chọn tab `CONFIRMED` ("Cần lấy hàng / Chờ chuẩn bị").
       - **Chỉ hiển thị 2 trạng thái `CONFIRMED` và `SHIPPING`** trên `OrderStatusSwitch` (ẩn hoàn toàn tab `PENDING`, `RECEIVED`, `CANCELLED` và không hiển thị nút "Xác nhận đơn" / "Hủy đơn"), chỉ cho phép thao tác nút **"Lấy hàng / Chuẩn bị xong & Giao hàng"** (`CONFIRMED -> SHIPPING`) trên các đơn đã được chủ xác nhận.

---

### GIAI ĐOẠN 4: KIỂM THỬ & NGHIỆM THU (TESTING & VERIFICATION)

#### Task TEST-STAFF-01: Unit Test & API Authorization Test (Backend)
- **File tạo mới:** `backend/tests/test_staff_rbac.py`
- **Các test case trọng tâm:**
  1. `OWNER` tạo được `STAFF` mới; `STAFF` cố gọi `POST /api/v1/staff` bị chặn `403`.
  2. `OWNER` cửa hàng A không thể sửa/khóa `STAFF` của cửa hàng B (`404`).
  3. Tài khoản `STAFF` bị khóa (`is_active = False`) không thể đăng nhập hoặc sử dụng token cũ.
  4. `GROCERY` + `STAFF`: gọi `/orders/checkout` và `/inventory/suggestions` thành công; gọi `GET /orders`, `GET /orders/{id}`, `/analytics/*`, `PATCH /inventory/*`, `POST /purchase-orders` bị chặn `403`; gọi `PATCH /purchase-orders/{id}/status` với `RECEIVED` thành công.
  5. `SUPPLIER` + `STAFF`: gọi `POST /supplier/production` thành công; gọi `GET /purchase-orders` chỉ trả về đơn `CONFIRMED` và `SHIPPING` (không lộ đơn `PENDING`); gọi `PATCH /purchase-orders/{id}/status` chuyển `CONFIRMED -> SHIPPING` thành công; gọi chuyển `PENDING -> CONFIRMED` hoặc `CANCELLED` bị chặn `403`; gọi `/supplier/dashboard` hoặc `POST /supplier/products` bị chặn `403`.

#### Task TEST-STAFF-02: Kiểm thử Frontend & E2E
- Chạy `npm run lint` và `npm run build` trong `frontend/`.
- Đăng nhập kiểm thử đủ 4 bộ tài khoản (`GROCERY` Owner, `GROCERY` Staff, `SUPPLIER` Owner, `SUPPLIER` Staff) để xác nhận đúng menu, đúng redirect khi gõ URL trái phép và đúng luồng nghiệp vụ thực tế.

---

## 4. THỨ TỰ TRIỂN KHAI ĐỀ XUẤT

| Thứ tự | Nhóm việc | Phụ thuộc | Ghi chú |
| :---: | :--- | :--- | :--- |
| 1 | `BE-STAFF-01` → `BE-STAFF-02` | Không | API tạo & quản lý nhân viên cho `OWNER` |
| 2 | `BE-STAFF-03` → `BE-STAFF-04` | Bước 1 | Phân quyền từng router theo `StoreType` + `UserRole` |
| 3 | `FE-STAFF-01` | Bước 1 | Giao diện Quản lý nhân viên cho `OWNER` |
| 4 | `FE-STAFF-02` → `FE-STAFF-03` | Bước 2 | Sửa `ProtectedRoute`, `Sidebar`, `PosPage`, `StoreOrdersPage`, `SupplierOrdersPage`, `SupplierProduction` |
| 5 | `TEST-STAFF-01` & `TEST-STAFF-02` | Bước 2 & 4 | Viết test RBAC backend + chạy nghiệm thu 4 vai trò trên UI |
