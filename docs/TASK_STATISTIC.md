# TASK STATISTIC — TRANG BÁO CÁO & THỐNG KÊ TỔNG QUAN (STORE)

> **Ngày lập:** 08/12/2026  
> **Phạm vi:** Backend (FastAPI + SQLAlchemy Async) & Frontend (React 19 + TypeScript + Tailwind CSS)  
> **Mục tiêu:** Nâng cấp và hoàn thiện phân hệ Báo cáo & Thống kê tổng quan cho **Chủ tiệm tạp hóa (`GROCERY` + `OWNER`)**, bao gồm biểu đồ doanh thu theo thời gian, chi phí/lợi nhuận ước tính, báo cáo tồn kho & nhập hàng B2B, lịch sử hóa đơn bán lẻ (Task FE-08) và xuất file báo cáo (CSV/Excel). Thống kê thanh toán gộp chung một hình thức, không chia theo tiền mặt hay chuyển khoản.

---

## 1. KẾT QUẢ RÀ SOÁT HIỆN TRẠNG DỰ ÁN

### 1.1. Những phần đã có sẵn
- **Backend (`backend/app/routers/analytics.py`, `services/analytics.py`, `repository/analytics.py`):**
  - Đã có 4 API hoạt động với dữ liệu thật từ PostgreSQL, hỗ trợ `time_range` (`today`, `week`, `month`, `all`) và `start_date`/`end_date`:
    1. `GET /api/v1/analytics/financial-summary` -> `total_revenue`.
    2. `GET /api/v1/analytics/operations-summary` -> `total_distinct_products_sold`, `total_orders_sold`, `total_stock_quantity`, `low_stock_count`, `low_stock_items`.
    3. `GET /api/v1/analytics/top-selling-products` -> `id`, `name`, `category`, `sold_count`, `revenue`, `stock`, `unit`, `trend`.
    4. `GET /api/v1/analytics/category-distribution` -> `total_products`, `categories` (`distinct_count`, `percent`, `color`), `business_insight`.
- **Backend Lịch sử hóa đơn POS (`backend/app/routers/pos.py`):**
  - Đã có sẵn `GET /api/v1/orders` (phân trang, lọc `start_date`/`end_date`) và `GET /api/v1/orders/{order_id}` (kèm chi tiết sản phẩm, đơn giá snapshot, thu ngân).
- **Frontend (`frontend/src/pages/store/StoreDashboardPage.tsx`):**
  - Đã nối 4 API analytics trên vào `StatsCards.tsx`, `TopSellingProducts.tsx`, `CategoryDistribution.tsx` với bộ lọc `Hôm nay / Tuần này / Tháng này`.

### 1.2. Những khoảng trống cần hoàn thiện để thành trang Statistic đầy đủ
1. **Chưa có biểu đồ chuỗi thời gian (Time-Series Chart):**
   - Trong `docs/TASK.md` (Task FE-09) có yêu cầu biểu đồ doanh thu theo khung giờ/ngày/tuần, nhưng Backend chưa có API trả dữ liệu theo từng mốc thời gian và Frontend chưa có `RevenueBarChart.tsx`.
2. **Chỉ số tài chính còn thiếu chiều sâu:**
   - `FinancialSummaryResponse` mới chỉ có `total_revenue`, chưa có:
     - Tổng giảm giá (`total_discount`) và giá trị trung bình mỗi đơn (`average_order_value`).
     - Lợi nhuận gộp ước tính (tính từ giá bán snapshot trừ giá vốn hiện hành trong `store_inventories.cost_price`) và tổng chi phí nhập hàng (`purchase_orders` đã `RECEIVED` trong kỳ).
     - So sánh tăng trưởng (%) với kỳ trước (ví dụ hôm nay so với hôm qua, tháng này so với tháng trước).
3. **Các phần UI placeholder trên Dashboard Store:**
   - Nút **"Xuất Báo Cáo Doanh Thu"** trong `frontend/src/components/dashboard/QuickActions.tsx` (dòng 43-54) hiện chỉ là `<div>` tĩnh chưa có sự kiện click.
   - Nút **"Xem tất cả"** trong `frontend/src/components/dashboard/TopSellingProducts.tsx` (dòng 34-36) hiện là `<span>` tĩnh chưa mở danh sách đầy đủ.
   - Chưa có bộ lọc **Toàn thời gian** và **Chọn khoảng ngày tùy chỉnh (`Từ ngày` – `Đến ngày`)** trên giao diện.
   - Chưa có màn hình **Lịch sử hóa đơn bán lẻ & In lại hóa đơn** (Task FE-08) dù Backend `pos.py` đã viết xong API.
   - Chưa phân biệt giữa trang Tổng quan nhanh (`/dashboard`) và trang Báo cáo Thống kê chuyên sâu (`/statistic` hoặc `/reports`) — hoặc chưa gắn đầy đủ vào `Sidebar.tsx`.

---

## 2. KIẾN TRÚC TỔNG THỂ TRANG STATISTIC (BÊN STORE)

```text
[/statistic (hoặc Tab Báo cáo Thống kê trên Sidebar GROCERY OWNER)]
  │
  ├── Bộ lọc kỳ báo cáo: [Hôm nay] [Tuần này] [Tháng này] [Tất cả] [Từ ngày - Đến ngày] + [Xuất CSV/Excel]
  │
  ├── Hàng 1 — KPI Tổng hợp:
  │     Doanh thu thuần (+ % so kỳ trước) | Lợi nhuận gộp ước tính | Tổng đơn & Giá trị TB/đơn | Chi phí nhập hàng (PO) & Tồn kho
  │
  ├── Hàng 2 — Biểu đồ & Cơ cấu:
  │     [Biểu đồ cột/đường Doanh thu & Số đơn theo giờ/ngày] (2/3)  |  [Phân bổ Ngành hàng] (1/3)
  │
  ├── Hàng 3 — Chi tiết Sản phẩm & Tồn kho:
  │     [Top sản phẩm bán chạy (mở rộng/xem tất cả)]              |  [Danh sách hàng sắp hết cần nhập]
  │
  └── Tab / Khu vực Lịch sử Hóa đơn POS (FE-08):
        Bảng hóa đơn phân trang (Mã đơn, Thời gian, Thu ngân, Giảm giá, Tổng tiền)
        ──► Click xem Chi tiết hóa đơn + Nút In lại hóa đơn nhiệt 80mm (tái sử dụng ReceiptPreviewModal)
```

---

## 3. CÁC BƯỚC THỰC HIỆN CHI TIẾT

### GIAI ĐOẠN 1: BACKEND — MỞ RỘNG API ANALYTICS

#### Task BE-STAT-01: Mở rộng `FinancialSummary` & Thêm `RevenueTimeSeries`
- **Files cập nhật:**
  - `backend/app/schemas/analytics.py`
  - `backend/app/repository/analytics.py`
  - `backend/app/services/analytics.py`
  - `backend/app/routers/analytics.py`
- **Các chỉ số & endpoint cần bổ sung (tất cả yêu cầu `GROCERY` + `OWNER`):**
  1. **Mở rộng `GET /api/v1/analytics/financial-summary` (giữ tương thích ngược `total_revenue`):**
     - `total_revenue`: Tổng doanh thu thuần (`SUM(sales_orders.total_amount)`).
     - `total_discount`: Tổng tiền giảm giá (`SUM(sales_orders.discount_amount)`).
     - `average_order_value`: Giá trị trung bình/đơn.
     - `estimated_gross_profit`: Lợi nhuận gộp ước tính `SUM((sales_order_items.unit_price - COALESCE(store_inventories.cost_price, 0)) * sales_order_items.quantity)`. *(Ghi chú rõ trên UI là ước tính theo giá vốn hiện tại vì `sales_order_items` không lưu `unit_cost` snapshot theo migration 03).*
     - `total_purchase_cost`: Tổng tiền nhập hàng đã hoàn tất (`purchase_orders` có `status = 'RECEIVED'` trong kỳ).
     - `previous_period_revenue` & `revenue_growth_percent`: So sánh với kỳ liền trước (khi lọc `today` / `week` / `month` hoặc khoảng `start_date..end_date`).
  2. **Endpoint mới `GET /api/v1/analytics/revenue-series`:**
     - Query: `time_range`, `start_date`, `end_date`, `granularity` (`hour` | `day` | `month`, tự động chọn `hour` nếu `today` hoặc khoảng lọc <= 2 ngày, `day` nếu <= 60 ngày, `month` nếu dài hơn).
     - Sử dụng `date_trunc` của PostgreSQL nhóm theo múi giờ VN (`Asia/Ho_Chi_Minh`) để không bị lệch ngày UTC (ví dụ đơn lúc 23:30 giờ VN không nhảy sang ngày hôm sau).
     - Trả về danh sách các bucket đầy đủ cả những giờ/ngày không có đơn (`revenue: 0`, `orders_count: 0`) để vẽ biểu đồ liên tục.
  3. **Endpoint xuất báo cáo `GET /api/v1/analytics/export` (CSV UTF-8 BOM):**
     - Xuất file `.csv` (có UTF-8 BOM `\ufeff` để mở trực tiếp bằng Microsoft Excel không bị lỗi font tiếng Việt) gồm tổng hợp KPI, doanh thu theo ngày và top sản phẩm trong kỳ lọc.

#### Task BE-STAT-02: Hoàn thiện truy vấn Lịch sử hóa đơn
- **File cập nhật:** `backend/app/repository/order.py`, `backend/app/services/order.py`, `backend/app/routers/pos.py`
- **Công việc chi tiết:**
  - Lịch sử hóa đơn lọc theo khoảng ngày và phân trang; không bổ sung bộ lọc phương thức thanh toán.

---

### GIAI ĐOẠN 2: FRONTEND — SERVICE, BIỂU ĐỒ & TRANG STATISTIC

#### Task FE-STAT-01: Cập nhật Types & `analyticsService.ts` / `posService.ts`
- **Files cập nhật:**
  - `frontend/src/types/analytics.ts`
  - `frontend/src/services/analyticsService.ts`
  - `frontend/src/types/pos.ts` & `frontend/src/services/posService.ts` (thêm hàm `getOrderHistory` và `getOrderDetail` gọi `GET /orders` và `GET /orders/{id}` vốn chưa được bọc ở frontend)

#### Task FE-STAT-02: Xây dựng các Component Biểu đồ & Bảng báo cáo
- **Files tạo mới:**
  - `frontend/src/components/statistics/RevenueTimeChart.tsx` — Biểu đồ cột/đường hiển thị doanh thu và số đơn theo giờ/ngày (dựng bằng SVG/Tailwind thuần nhẹ nhàng hoặc cài `recharts`, có hover tooltip rõ ràng và responsive).
  - Hiển thị giá trị trung bình đơn trong khu vực KPI; không tạo biểu đồ/card phân tích phương thức thanh toán.
  - `frontend/src/components/statistics/LowStockAlertTable.tsx` — Danh sách các mặt hàng sắp hết kèm nút điều hướng nhanh sang `/inventory` hoặc tạo đơn nhập hàng.
  - `frontend/src/components/sales/SalesHistorySection.tsx` & `SalesOrderDetailModal.tsx` — Bảng lịch sử hóa đơn bán lẻ (phân trang, lọc ngày), mở modal chi tiết hóa đơn và nút **"In lại hóa đơn"** (tái sử dụng cấu trúc bill 80mm từ `ReceiptPreviewModal.tsx`).

#### Task FE-STAT-03: Xây dựng `StoreStatisticPage.tsx` & Kết nối điều hướng
- **Files tạo mới / cập nhật:**
  - `frontend/src/pages/store/StoreStatisticPage.tsx`
  - `frontend/src/App.tsx`: thêm route `/statistic` (bên trong `ProtectedRoute`, chỉ cho `GROCERY` + `OWNER`).
  - `frontend/src/components/dashboard/Sidebar.tsx`: thêm mục **"Báo Cáo Thống Kê"** (`/statistic`) cho `GROCERY` + `OWNER` (hoặc tích hợp rõ rệt giữa Tổng quan `/dashboard` và Báo cáo chi tiết `/statistic`).
  - `frontend/src/components/dashboard/Header.tsx`: thêm tiêu đề cho tab `STATISTIC`.
  - `frontend/src/components/dashboard/QuickActions.tsx`: nối nút **"Xuất Báo Cáo Doanh Thu"** tới API export CSV / tải file, hoặc điều hướng sang `/statistic`.
  - `frontend/src/components/dashboard/TopSellingProducts.tsx`: gắn hành động cho nút **"Xem tất cả"** (chuyển sang `/statistic` hoặc mở modal/danh sách top 20–50 sản phẩm).

---

## 4. KẾ HOẠCH KIỂM THỬ (TESTING & VERIFICATION)

1. **Backend (`backend/tests/test_analytics_statistic.py`):**
   - Kiểm tra tính đúng `total_revenue`, `total_discount`, `average_order_value`, `estimated_gross_profit` và `total_purchase_cost`; doanh thu tổng hợp không tách theo phương thức thanh toán.
   - Kiểm tra `revenue-series` theo múi giờ `Asia/Ho_Chi_Minh` và lấp đầy các ngày/giờ trống có giá trị `0`.
   - Kiểm tra endpoint export CSV trả đúng header `Content-Disposition` và không lỗi ký tự tiếng Việt.
   - Đảm bảo `STAFF` và `SUPPLIER` bị chặn `403` khi gọi các API thống kê cửa hàng.
2. **Frontend:**
   - Chạy `npm run lint` và `npm run build` trong `frontend/`.
   - Kiểm thử các bộ lọc (`Hôm nay`, `Tuần này`, `Tháng này`, `Tất cả`, `Từ ngày - Đến ngày`), đối chiếu số tổng trên biểu đồ khớp với thẻ KPI.
   - Kiểm thử xem chi tiết & in lại hóa đơn cũ trong bảng Lịch sử bán lẻ, và tải file báo cáo CSV mở kiểm tra bằng Excel.

---

## 5. THỨ TỰ TRIỂN KHAI ĐỀ XUẤT

| Thứ tự | Nhóm việc | Phụ thuộc | Ghi chú |
| :---: | :--- | :--- | :--- |
| 1 | `BE-STAT-01` → `BE-STAT-02` | Không | Mở rộng API analytics, time-series, export CSV và lịch sử hóa đơn lọc theo ngày |
| 2 | `FE-STAT-01` | Bước 1 | Types & services (`analyticsService`, `posService` lịch sử đơn) |
| 3 | `FE-STAT-02` → `FE-STAT-03` | Bước 2 | Biểu đồ doanh thu, lịch sử hóa đơn + in lại bill, trang `StoreStatisticPage` & nối `Sidebar`/`QuickActions` |
| 4 | Kiểm thử | Bước 1 & 3 | Unit test backend + đối soát số liệu thực tế từ POS checkout & export CSV |
