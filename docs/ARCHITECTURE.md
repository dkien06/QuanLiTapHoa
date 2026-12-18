# KIẾN TRÚC & CẤU TRÚC DỰ ÁN - QUẢN LÝ TẠP HÓA B2B

## 1. Mô hình Kiến trúc
Hệ thống phát triển theo mô hình **Client - Server (Decoupled)**:
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4.
- **Backend:** FastAPI (Python 3.13+) + SQLAlchemy 2.0 Async + PostgreSQL.
- **Giao tiếp:** RESTful API (JSON).

---

## 2. Cấu trúc Thư mục Dự án (Project Structure)

```text
FastAPIProject/
│
├── backend/                              # [MÃ NGUỒN BACKEND - FASTAPI]
│   ├── app/
│   │   ├── core/                         # Cấu hình cốt lõi (config, database, security, dependencies, schema SQL)
│   │   ├── models/                       # Các thực thể SQLAlchemy ORM (store, user, product, inventory, order, ...)
│   │   ├── schemas/                      # Định dạng dữ liệu Request / Response (Pydantic)
│   │   ├── repository/                   # Tầng truy vấn CSDL bất đồng bộ (SQLAlchemy Async)
│   │   ├── services/                     # Tầng xử lý logic nghiệp vụ & Transaction
│   │   ├── routers/                      # 13 RESTful API routers (auth, pos, inventory, purchase_orders, supplier_*, analytics, notifications, staff, settings)
│   │   └── main.py                       # Khởi chạy FastAPI, cấu hình CORS & Router
│   ├── tests/                            # Kiểm thử đơn vị & tích hợp (pytest)
│   ├── .env.example                      # File mẫu biến môi trường Backend
│   └── requirements.txt                  # Danh sách thư viện Python cần cài đặt
│
├── frontend/                             # [MÃ NGUỒN FRONTEND - REACT + TYPESCRIPT]
│   ├── public/                           # Tài nguyên tĩnh (Icon SVG, Favicon)
│   ├── src/
│   │   ├── components/                   # Các UI Components tái sử dụng (auth, dashboard, pos, inventory, orders, supplier, notifications)
│   │   ├── hooks/                        # Custom hooks (useCameraBarcodeScanner...)
│   │   ├── pages/                        # Các màn hình theo vai trò (auth, dashboard, store, supplier, staff, settings)
│   │   ├── services/                     # Tầng gọi API Backend (Axios instance, authService, posService, purchaseOrderService...)
│   │   ├── types/                        # Khai báo kiểu TypeScript (User, Role, Order, Inventory...)
│   │   ├── utils/                        # Hàm tiện ích & điều hướng theo vai trò (roleRouting)
│   │   ├── App.tsx                       # Component gốc điều hướng giao diện
│   │   ├── main.tsx                      # Điểm gắn kết React vào DOM
│   │   └── index.css                     # Cấu hình Tailwind CSS
│   ├── package.json                      # Danh sách dependencies & scripts Node.js
│   ├── tsconfig.json                     # Cấu hình TypeScript
│   └── vite.config.ts                    # Cấu hình Vite build tool
│
├── docs/                                 # [TÀI LIỆU DỰ ÁN]
│   ├── ARCHITECTURE.md                   # Cấu trúc dự án & Kiến trúc (File này)
│   ├── REQUIREMENTS.md                   # Đặc tả yêu cầu & luồng người dùng
│   └── TASK.md                           # Danh sách nhiệm vụ thực hiện
│
├── BUSINESS_LOGIC.md                     # Quy tắc nghiệp vụ lõi (Tính tiền, trừ kho B2B)
├── DATABASE_SCHEMA.md                    # Thiết kế chi tiết bảng CSDL
├── CONTRIBUTING.md                       # Hướng dẫn đóng góp mã nguồn
└── README.md                             # Hướng dẫn cài đặt & chạy dự án
```