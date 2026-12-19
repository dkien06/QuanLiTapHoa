import api from './api';
import { MOCK_MODE } from '../mock/mockConfig';
import { posService } from './posService';
import { purchaseOrderService } from './purchaseOrderService';
import type { SaleOrderDraft } from '../types/pos';
import type { PurchaseOrderRecord } from '../types/purchaseOrder';

export interface SalesHistoryItem {
  id: string;
  cashier_id: string;
  cashier_name?: string | null;
  total_amount: number;
  discount_amount: number;
  payment_method?: 'CASH' | 'TRANSFER';
  created_at: string;
  items: Array<{
    product_id: string;
    product_name: string;
    barcode: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>;
}

export interface SalesHistoryPage {
  items: SalesHistoryItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface PurchaseHistoryItem {
  id: string;
  order_code: string;
  purchase_type: 'B2B' | 'MANUAL';
  supplier_name: string;
  created_at: string;
  total_amount: number;
  item_summary: string;
}

interface ManualImportHistoryApiResponse {
  items: Array<{ id: string; order_code: string; supplier_name: string; product_name: string; quantity: number; total_amount: number | string; created_at: string }>;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

interface SalesHistoryApiItem extends Omit<SalesHistoryItem, 'total_amount' | 'discount_amount' | 'items'> {
  total_amount: number | string;
  discount_amount: number | string;
  payment_method?: 'CASH' | 'TRANSFER';
  items: Array<Omit<SalesHistoryItem['items'][number], 'unit_price' | 'subtotal'> & {
    unit_price: number | string;
    subtotal: number | string;
  }>;
}

const toHistoryItem = (order: SaleOrderDraft): SalesHistoryItem => ({
  id: order.orderCode,
  cashier_id: order.cashierName,
  cashier_name: order.cashierName,
  total_amount: order.summary.finalTotal,
  discount_amount: order.summary.discountAmount,
  payment_method: order.paymentMethod === 'TRANSFER' || order.paymentMethod === 'QR' ? 'TRANSFER' : 'CASH',
  created_at: order.createdAt,
  items: order.items.map((item) => ({
    product_id: item.productId,
    product_name: item.name,
    barcode: item.barcode,
    quantity: item.quantity,
    unit_price: item.price,
    subtotal: item.subtotal,
  })),
});

export const statisticService = {
  async getSalesHistoryPage(page: number, pageSize: number, startDate?: string, endDate?: string): Promise<SalesHistoryPage> {
    if (MOCK_MODE) {
      const startMs = startDate ? Date.parse(startDate) : NaN;
      const endMs = endDate ? Date.parse(endDate) : NaN;
      const filtered = posService.getOrderHistory()
        .map(toHistoryItem)
        .filter((order) => {
          const ts = Date.parse(order.created_at);
          if (Number.isNaN(ts)) return true;
          return (Number.isNaN(startMs) || ts >= startMs) && (Number.isNaN(endMs) || ts <= endMs);
        })
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      return { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length, page, page_size: pageSize, total_pages: totalPages };
    }
    const { data } = await api.get<{ items: SalesHistoryApiItem[]; total: number; page: number; page_size: number; total_pages: number }>('/orders', {
      params: { page, page_size: pageSize, start_date: startDate, end_date: endDate },
    });
    return {
      ...data,
      items: data.items.map((order) => ({
        ...order,
        total_amount: Number(order.total_amount),
        discount_amount: Number(order.discount_amount),
        items: order.items.map((item) => ({ ...item, unit_price: Number(item.unit_price), subtotal: Number(item.subtotal) })),
      })),
    };
  },

  async getAllSalesHistory(startDate?: string, endDate?: string): Promise<SalesHistoryItem[]> {
    const firstPage = await this.getSalesHistoryPage(1, 100, startDate, endDate);
    if (firstPage.total_pages <= 1) return firstPage.items;
    const remainingPages = await Promise.all(Array.from({ length: firstPage.total_pages - 1 }, (_, index) =>
      this.getSalesHistoryPage(index + 2, 100, startDate, endDate),
    ));
    return [...firstPage.items, ...remainingPages.flatMap((page) => page.items)];
  },

  async getSalesOrderDetail(orderId: string): Promise<SalesHistoryItem> {
    if (MOCK_MODE) {
      const order = posService.getOrderHistory().find((item) => item.orderCode === orderId);
      if (!order) throw new Error('Không tìm thấy hóa đơn.');
      return toHistoryItem(order);
    }
    const { data } = await api.get<SalesHistoryApiItem>(`/orders/${orderId}`);
    return {
      ...data,
      total_amount: Number(data.total_amount),
      discount_amount: Number(data.discount_amount),
      items: data.items.map((item) => ({ ...item, unit_price: Number(item.unit_price), subtotal: Number(item.subtotal) })),
    };
  },

  async getPurchaseOrders(): Promise<PurchaseOrderRecord[]> {
    return MOCK_MODE ? purchaseOrderService.getOrderHistory() : purchaseOrderService.listApiOrders();
  },

  async getPurchaseHistory(startDate?: string, endDate?: string): Promise<PurchaseHistoryItem[]> {
    const startMs = startDate ? Date.parse(startDate) : NaN;
    const endMs = endDate ? Date.parse(endDate) : NaN;
    const inRange = (date: string) => {
      const ts = Date.parse(date);
      if (Number.isNaN(ts)) return false;
      return (Number.isNaN(startMs) || ts >= startMs) && (Number.isNaN(endMs) || ts <= endMs);
    };
    const orders = await this.getPurchaseOrders();
    const orderHistory = orders
      .filter((order) => order.status === 'RECEIVED' && inRange(order.receivedAt || order.createdAt))
      .map((order) => ({
        id: order.id,
        order_code: order.orderCode,
        purchase_type: order.type,
        supplier_name: order.supplierName,
        created_at: order.receivedAt || order.createdAt,
        total_amount: order.totalAmount,
        item_summary: order.items.map((item) => `${item.name} × ${item.quantity}`).join(', '),
      }));
    if (MOCK_MODE) return orderHistory.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

    const first = await api.get<ManualImportHistoryApiResponse>('/inventory/manual-imports', {
      params: { page: 1, page_size: 100, start_date: startDate, end_date: endDate },
    });
    const pages = await Promise.all(Array.from({ length: first.data.total_pages - 1 }, (_, index) =>
      api.get<ManualImportHistoryApiResponse>('/inventory/manual-imports', {
        params: { page: index + 2, page_size: 100, start_date: startDate, end_date: endDate },
      }),
    ));
    const manual = [first.data, ...pages.map((page) => page.data)].flatMap((page) => page.items).map((item) => ({
      id: item.id,
      order_code: item.order_code,
      purchase_type: 'MANUAL' as const,
      supplier_name: item.supplier_name,
      created_at: item.created_at,
      total_amount: Number(item.total_amount),
      item_summary: `${item.product_name} × ${item.quantity}`,
    }));
    return [...orderHistory, ...manual].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  },
};
