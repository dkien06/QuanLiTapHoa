import type { PurchaseOrderStatus } from '../../types/purchaseOrder';

export const ORDER_TRACKING_STATUSES: {
  status: PurchaseOrderStatus;
  label: string;
  tone: 'amber' | 'blue' | 'violet' | 'emerald' | 'rose';
}[] = [
  { status: 'PENDING', label: 'Cần xác nhận', tone: 'amber' },
  { status: 'CONFIRMED', label: 'Cần lấy hàng', tone: 'blue' },
  { status: 'SHIPPING', label: 'Đang giao hàng', tone: 'violet' },
  { status: 'RECEIVED', label: 'Đã giao thành công', tone: 'emerald' },
  { status: 'CANCELLED', label: 'Đã hủy', tone: 'rose' },
];
