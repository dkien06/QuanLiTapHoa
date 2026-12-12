import api from './api';
import type { PurchaseOrderRecord, PurchaseOrderStatus } from '../types/purchaseOrder';

interface SupplierDashboardApiOrderItem {
  product_id: string;
  name: string;
  barcode: string;
  quantity: number;
  unit_price: number | string;
  subtotal: number | string;
}

interface SupplierDashboardApiOrder {
  id: string;
  order_code: string;
  status: PurchaseOrderStatus;
  created_at: string;
  retailer_name: string;
  total_amount: number | string;
  items: SupplierDashboardApiOrderItem[];
}

interface SupplierDashboardApiResponse {
  pending_orders: number;
  confirmed_orders: number;
  shipping_orders: number;
  total_stock_quantity: number;
  monthly_order_value: number | string;
  open_orders: SupplierDashboardApiOrder[];
}

export interface SupplierDashboardData {
  pendingOrders: number;
  confirmedOrders: number;
  shippingOrders: number;
  totalStockQuantity: number;
  monthlyOrderValue: number;
  openOrders: PurchaseOrderRecord[];
}

const statusLabels: Record<PurchaseOrderStatus, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  SHIPPING: 'Đang giao',
  RECEIVED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

export const supplierDashboardService = {
  async getDashboard(supplierName: string): Promise<SupplierDashboardData> {
    const { data } = await api.get<SupplierDashboardApiResponse>('/supplier/dashboard');
    return {
      pendingOrders: data.pending_orders,
      confirmedOrders: data.confirmed_orders,
      shippingOrders: data.shipping_orders,
      totalStockQuantity: data.total_stock_quantity,
      monthlyOrderValue: Number(data.monthly_order_value),
      openOrders: data.open_orders.map((order) => ({
        id: order.id,
        orderCode: order.order_code,
        type: 'B2B',
        status: order.status,
        statusLabel: statusLabels[order.status],
        supplierName,
        retailerName: order.retailer_name,
        totalAmount: Number(order.total_amount),
        createdAt: order.created_at,
        items: order.items.map((item) => ({
          productId: item.product_id,
          barcode: item.barcode,
          name: item.name,
          unit: 'sản phẩm',
          quantity: item.quantity,
          unitPrice: Number(item.unit_price),
          subtotal: Number(item.subtotal),
        })),
      })),
    };
  },
};
