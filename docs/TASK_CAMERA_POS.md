# TASK CAMERA POS — TÍCH HỢP QUÉT MÃ VẠCH BẰNG CAMERA

> **Ngày lập:** 08/12/2026  
> **Phạm vi:** Frontend (React 19 + TypeScript + Vite + Tailwind CSS)  
> **Mục tiêu:** Cho phép thu ngân (Chủ tiệm `OWNER` hoặc Nhân viên `STAFF`) sử dụng webcam laptop hoặc camera điện thoại/tablet để quét trực tiếp mã vạch sản phẩm ngay trên màn hình bán hàng POS (`PosPage.tsx`), hoàn toàn song song với máy quét USB và nhập tay.

---

## 1. ĐÁNH GIÁ HIỆN TRẠNG & TÍNH KHẢ THI

### 1.1. Mức độ phù hợp với mã nguồn hiện tại
- **Frontend POS đã sẵn sàng kết nối theo barcode:**
  - `frontend/src/components/pos/BarcodeScannerInput.tsx` đã có luồng `handleSelectProduct(product)` kiểm tra hết hàng (`stockQuantity <= 0`), phát âm thanh `playScannerBeep()` và gọi `onAddProduct(product)` để tự động cộng dồn số lượng trên `PosPage.tsx` (`handleAddProduct`).
  - `frontend/src/services/posService.ts` đã có sẵn hàm `findProductByBarcode(barcode)` gọi `GET /api/v1/inventory/suggestions` (tìm khớp chính xác theo `barcode`).
- **Backend:** Không cần thay đổi API cho nghiệp vụ POS cốt lõi vì backend đã phục vụ tra cứu barcode qua `/api/v1/inventory/suggestions`.

### 1.2. Lựa chọn thư viện nhận diện mã vạch
- **Thư viện đề xuất:** `@zxing/browser` (kèm `@zxing/library`) — hoặc `html5-qrcode`.
  - **Lý do chọn `@zxing/browser`:**
    - Chạy thuần trên trình duyệt (client-side), không gửi ảnh lên server nên phản hồi nhanh, không tốn băng thông.
    - Hỗ trợ đầy đủ các chuẩn mã vạch hàng tạp hóa tại Việt Nam (`EAN-13`, `EAN-8`, `UPC-A`, `UPC-E`, `Code 128`, `Code 39`, `QR Code`).
    - Hoạt động ổn định trên Chrome, Edge, Safari (iOS/macOS) và Firefox (không bị giới hạn như `BarcodeDetector` Web API).
    - Tự quản lý UI hoàn toàn bằng React + Tailwind CSS theo đúng phong cách hiện tại của `PosPage.tsx`.

---

## 2. KIẾN TRÚC LUỒNG QUÉT CAMERA TRÊN POS

```text
[Thu ngân bấm nút Camera trên BarcodeScannerInput]
        │
        ▼
[Mở CameraBarcodeModal / Khung Camera Preview]
        │  - Xin quyền truy cập camera (getUserMedia)
        │  - Ưu tiên camera sau (facingMode: 'environment') hoặc cho chọn thiết bị
        │
        ▼
[@zxing/browser giải mã khung hình liên tục]
        │
        ├─► Kiểm tra Cooldown (chặn lặp cùng 1 mã trong 1.5–2 giây)
        ├─► Kiểm tra đang bận tra cứu API (tránh bắn nhiều request song song)
        │
        ▼
[posService.findProductByBarcode(barcode)]
        │
        ├─ Tìm thấy & còn hàng ──► playScannerBeep() + onAddProduct(product)
        │                          + hiển thị toast/feedback thành công
        └─ Không thấy / hết hàng ──► hiển thị cảnh báo rõ mã vừa quét
```

---

## 3. CÁC RỦI RO KỸ THUẬT & CÁCH XỬ LÝ

1. **Quyền truy cập Camera & Yêu cầu HTTPS:**
   - Trình duyệt chỉ cho phép `navigator.mediaDevices.getUserMedia` trên `http://localhost` / `http://127.0.0.1` hoặc môi trường **HTTPS**.
   - Nếu sau này test trên điện thoại qua địa chỉ IP mạng LAN (ví dụ `http://192.168.1.x:3000` với `vite.config.ts`), trình duyệt sẽ chặn quyền camera trừ khi bật HTTPS (có thể bổ sung plugin `@vitejs/plugin-basic-ssl` hoặc chạy qua tunnel/reverse proxy HTTPS khi test mobile).
2. **Chống quét trùng liên tục (Duplicate Scan / Cooldown):**
   - Camera quét liên tục nhiều lần/giây; nếu thu ngân giữ nguyên chai nước trước ống kính, giỏ hàng có thể bị cộng dồn nhiều lần ngoài ý muốn.
   - **Giải pháp:** Lưu `lastScannedRef = { code, timestamp }` và bỏ qua cùng `code` nếu khoảng cách `< 1800ms`; đồng thời thêm tùy chọn chế độ quét:
     - **Quét liên tục** (mặc định, có cooldown 1.8s + thông báo vừa thêm món nào).
     - **Quét 1 lần rồi đóng** (tiện khi thu ngân chỉ cần quét bổ sung 1 món khó đọc).
3. **Tạm dừng giải mã khi đang mở Modal Thanh toán / Hóa đơn:**
   - Tránh việc thu ngân quên tắt camera mà hóa đơn đang thanh toán vẫn nhận thêm hàng vào giỏ khi `isCheckoutOpen` hoặc `isReceiptPreviewOpen` đang bật.
4. **Giải phóng Camera đúng cách:**
   - Bắt buộc gọi `controls.stop()` của `@zxing/browser` và dừng toàn bộ `MediaStreamTrack` trong `useEffect` cleanup khi đóng modal/panel hoặc unmount `PosPage` để tắt đèn camera ngay lập tức.
5. **Xử lý lỗi thiết bị thân thiện:**
   - Phân biệt rõ các lỗi trình duyệt khi mở camera: `NotAllowedError` (chưa cấp quyền camera), `NotFoundError` (máy không có camera), `NotReadableError` (camera đang bị ứng dụng khác chiếm dụng), hoặc môi trường không an toàn (`!window.isSecureContext`).

---

## 4. CÁC BƯỚC THỰC HIỆN CHI TIẾT

### Task FE-CAM-01: Cài đặt thư viện & Tạo Hook / Tiện ích quét Camera
- **Cập nhật:** `frontend/package.json`
  - Cài đặt `@zxing/browser` và `@zxing/library`.
- **File tạo mới:** `frontend/src/hooks/useCameraBarcodeScanner.ts`
- **Công việc chi tiết:**
  - Đóng gói vòng đời `BrowserMultiFormatReader` (chỉ định `BarcodeFormat`: `EAN_13`, `EAN_8`, `UPC_A`, `UPC_E`, `CODE_128`, `CODE_39`, `QR_CODE` để tăng tốc độ nhận diện và giảm nhận nhầm).
  - Liệt kê danh sách thiết bị camera (`BrowserCodeReader.listVideoInputDevices()`), hỗ trợ đổi camera trước/sau hoặc chọn webcam khi máy có nhiều camera.
  - Quản lý trạng thái: `isStarting`, `isScanning`, `devices`, `selectedDeviceId`, `errorMessage`, `torchSupported` / `torchEnabled` (bật đèn flash nếu thiết bị mobile hỗ trợ).
  - Cài đặt logic **cooldown** chống quét lặp và khóa `isProcessingRef` trong lúc chờ API `findProductByBarcode`.

### Task FE-CAM-02: Xây dựng Component `CameraBarcodeModal` (hoặc Panel quét trực tiếp)
- **File tạo mới:** `frontend/src/components/pos/CameraBarcodeModal.tsx`
- **Công việc chi tiết:**
  - Giao diện trực quan:
    - Khung `<video>` hiển thị luồng camera kèm khung ngắm căn giữa (scan guide box) và đường quét nhẹ nhàng.
    - Dropdown chọn camera (nếu có >= 2 camera) + nút bật/tắt chế độ **Quét liên tục / Tự đóng sau khi quét**.
    - Khu vực hiển thị trạng thái món vừa quét gần nhất (tên sản phẩm, barcode, giá bán, hoặc lỗi nếu sản phẩm chưa có trong kho / hết hàng) ngay trong khung camera để thu ngân không phải đảo mắt nhiều.
    - Nút đóng (`Esc` hoặc nút `Đóng Camera`) giải phóng camera sạch sẽ và trả focus về lại ô input barcode.

### Task FE-CAM-03: Tích hợp vào `BarcodeScannerInput.tsx` & `PosPage.tsx`
- **Files cập nhật:**
  - `frontend/src/components/pos/BarcodeScannerInput.tsx`
  - `frontend/src/pages/store/PosPage.tsx`
- **Công việc chi tiết:**
  - Trong `BarcodeScannerInput.tsx`:
    - Thêm nút icon `Camera` (từ `lucide-react`) ngay cạnh nút **"Thêm"** (hoặc trên thanh tiêu đề của khung quét).
    - Khi camera trả về chuỗi `barcode`: gọi `posService.findProductByBarcode(barcode)` rồi đưa qua `handleSelectProduct(product)` để tái sử dụng trọn vẹn logic kiểm tra tồn kho, phát tiếng `playScannerBeep()` và cập nhật `feedbackMessage`.
  - Trong `PosPage.tsx`:
    - Đảm bảo nếu mở modal thanh toán (`isCheckoutOpen`) hoặc hóa đơn (`isReceiptPreviewOpen`) thì tự động đóng/tạm dừng camera quét để tránh cộng nhầm món.
    - (Tùy chọn tiện ích) Hỗ trợ phím tắt nhanh để mở/tắt camera (ví dụ `F4`) bên cạnh `F2` focus ô quét và `F9` thanh toán.

### Task FE-CAM-04: Tối ưu HTTPS cho test điện thoại (Tùy chọn nếu test bằng Mobile)
- **File tham khảo:** `frontend/vite.config.ts`
- **Công việc chi tiết:**
  - Nếu đội phát triển muốn mở trình duyệt điện thoại qua Wi-Fi LAN để test quét chai/gói hàng thật, cấu hình HTTPS cho Vite dev server (hoặc dùng `ngrok` / Cloudflare Tunnel) vì trình duyệt mobile chặn `getUserMedia` trên `http://<LAN-IP>`.

---

## 5. KẾ HOẠCH KIỂM THỬ (TESTING & VERIFICATION)

1. **Kiểm tra Build & Lint:**
   - Chạy `npm run lint` và `npm run build` trong thư mục `frontend/`.
2. **Kiểm tra các kịch bản chức năng trên `PosPage`:**
   - Mở camera trên trình duyệt (Chrome/Edge/Safari): xin quyền thành công, hiển thị video mượt.
   - Đưa mã vạch EAN-13 hợp lệ có trong kho trước camera: phát tiếng bíp, thêm đúng sản phẩm vào `CartTable`, giữ nguyên 2 giây không bị nhảy số lượng mất kiểm soát.
   - Quét mã vạch sản phẩm **hết hàng (`stockQuantity <= 0`)** hoặc **không tồn tại trong kho**: hiển thị cảnh báo rõ ràng, không làm crash camera.
   - Đóng modal camera / nhấn `Esc` / chuyển sang trang khác: đèn camera trên thiết bị tắt ngay lập tức.
   - Từ chối cấp quyền camera hoặc test trên máy không có webcam: hiển thị thông báo hướng dẫn rõ ràng, ô nhập mã vạch và máy quét USB vẫn hoạt động bình thường.

---

## 6. THỨ TỰ TRIỂN KHAI ĐỀ XUẤT

| Thứ tự | Task | Mô tả ngắn |
| :---: | :--- | :--- |
| 1 | `FE-CAM-01` | Cài `@zxing/browser` & viết hook `useCameraBarcodeScanner` (kèm cooldown + cleanup) |
| 2 | `FE-CAM-02` | Dựng UI `CameraBarcodeModal` (video preview, chọn camera, hiển thị kết quả quét) |
| 3 | `FE-CAM-03` | Gắn nút mở camera vào `BarcodeScannerInput.tsx` & nối vào `PosPage.tsx` |
| 4 | `FE-CAM-04` + Test | Test trên webcam laptop / mobile HTTPS và chạy `npm run lint` + `npm run build` |
