import { createMockInitialOrders } from '../mock/mockPurchaseOrders';
import type { PurchaseOrderRecord } from '../types/purchaseOrder';
import {
  supplierPortalService,
  type SupplierCatalogItem,
} from './supplierPortalService';

export type AdjustmentReason = 'Sản xuất lô mới' | 'Hao hụt/Hỏng hóc' | 'Kiểm kê lại';

export interface StockAdjustment {
  id: string;
  productId: string;
  productName: string;
  before: number;
  after: number;
  delta: number;
  reason: AdjustmentReason;
  createdAt: string;
}

const historyKey = (supplierId: string) => `supplier_stock_adjustments_${supplierId}`;
const orderOverridesKey = (supplierId: string) => `supplier_order_overrides_${supplierId}`;
const phoneByOrder: Record<string, string> = { 'po-seed-002': '090 321 4567' };

function getAllOrders(): PurchaseOrderRecord[] {
  try {
    const saved = JSON.parse(
      localStorage.getItem('purchase_orders_history_store') || '[]',
    ) as PurchaseOrderRecord[];
    if (Array.isArray(saved) && saved.length) {
      const ids = new Set(saved.map((order) => order.id));
      const missingSeeds = createMockInitialOrders().filter((order) => !ids.has(order.id));
      return [...saved, ...missingSeeds];
    }
  } catch {
    // Use demo seed orders when the saved value is invalid.
  }
  return createMockInitialOrders();
}

function createDemoOrder(supplierId: string): PurchaseOrderRecord {
  return {
    id: 'demo-pending-001',
    orderCode: 'PO-B2B-261110-1042',
    type: 'B2B',
    status: 'PENDING',
    statusLabel: 'Chờ xưởng duyệt',
    supplierId,
    supplierName: 'Xưởng',
    items: [
      {
        productId: 'prod-acecook-01',
        barcode: '8934563138164',
        name: 'Mì Hảo Hảo Tôm chua cay',
        unit: 'thùng',
        quantity: 24,
        unitPrice: 108000,
        subtotal: 2592000,
      },
      {
        productId: 'prod-acecook-02',
        barcode: '8934563138225',
        name: 'Mì Đệ Nhất thịt bằm',
        unit: 'thùng',
        quantity: 12,
        unitPrice: 156000,
        subtotal: 1872000,
      },
    ],
    totalAmount: 4464000,
    note: 'Giao trong giờ hành chính',
    createdAt: new Date().toISOString(),
  };
}

export const supplierService = {
  getCatalog(supplierId: string, companyId = supplierId): SupplierCatalogItem[] {
    return supplierPortalService.getCatalog(supplierId, companyId);
  },

  getOrders(supplierId: string): PurchaseOrderRecord[] {
    try {
      const overridden = localStorage.getItem(orderOverridesKey(supplierId));
      if (overridden) return JSON.parse(overridden) as PurchaseOrderRecord[];
    } catch {
      // Fall back to saved purchase orders.
    }

    const existing = getAllOrders().filter(
      (order) => order.type === 'B2B' && order.supplierId === supplierId,
    );
    if (existing.length) return existing;
    return [createDemoOrder(supplierId), ...existing];
  },

  getHistory(supplierId: string): StockAdjustment[] {
    try {
      return JSON.parse(localStorage.getItem(historyKey(supplierId)) || '[]') as StockAdjustment[];
    } catch {
      return [];
    }
  },

  adjustStock(
    supplierId: string,
    productId: string,
    quantity: number,
    reason: AdjustmentReason,
    mode: 'absolute' | 'delta',
    companyId = supplierId,
  ) {
    if (!Number.isInteger(quantity)) throw new Error('Số lượng phải là số nguyên.');

    const catalog = this.getCatalog(supplierId, companyId);
    const product = catalog.find((item) => item.productId === productId);
    if (!product) throw new Error('Không tìm thấy sản phẩm.');

    const after = mode === 'absolute' ? quantity : product.availableQuantity + quantity;
    if (after < 0) throw new Error('Tồn kho sau điều chỉnh không được âm.');

    const updatedCatalog = catalog.map((item) =>
      item.productId === productId ? { ...item, availableQuantity: after } : item,
    );
    supplierPortalService.saveCatalogItem(
      supplierId,
      productId,
      {
        wholesalePrice: product.wholesalePrice,
        minOrderQuantity: product.minOrderQuantity,
        availableQuantity: after,
      },
      companyId,
    );

    const entry: StockAdjustment = {
      id: `adjust-${Date.now()}`,
      productId,
      productName: product.name,
      before: product.availableQuantity,
      after,
      delta: after - product.availableQuantity,
      reason,
      createdAt: new Date().toISOString(),
    };
    const history = [entry, ...this.getHistory(supplierId)].slice(0, 100);
    localStorage.setItem(historyKey(supplierId), JSON.stringify(history));
    return { catalog: updatedCatalog, history };
  },

  updateStatus(
    supplierId: string,
    orderId: string,
    status: 'CONFIRMED' | 'SHIPPING' | 'CANCELLED',
    reason?: string,
    companyId = supplierId,
  ): PurchaseOrderRecord[] {
    const orders = this.getOrders(supplierId);
    const order = orders.find((item) => item.id === orderId);
    if (!order) throw new Error('Không tìm thấy đơn hàng.');

    if (status === 'CONFIRMED' || status === 'SHIPPING') {
      const catalog = this.getCatalog(supplierId, companyId);
      const shortages = order.items.filter((line) => {
        const product = catalog.find((item) => item.productId === line.productId);
        return !product || product.availableQuantity < line.quantity;
      });
      if (shortages.length) {
        throw new Error(`Tồn kho không đủ: ${shortages.map((item) => item.name).join(', ')}`);
      }
    }

    const statusLabel = status === 'CONFIRMED'
      ? 'Đã xác nhận'
      : status === 'SHIPPING'
        ? 'Đang vận chuyển'
        : `Đã từ chối: ${reason || ''}`;
    const updatedOrders = getAllOrders().map((item) =>
      item.id === orderId
        ? {
          ...item,
          status,
          statusLabel,
          note: status === 'CANCELLED' ? reason : item.note,
        }
        : item,
    );
    localStorage.setItem('purchase_orders_history_store', JSON.stringify(updatedOrders));

    // Seeded orders can exist only in this service's fallback list.
    const overriddenOrders = orders.map((item) =>
      item.id === orderId
        ? {
          ...item,
          status,
          statusLabel: status === 'CANCELLED' ? 'Đã từ chối' : status,
          note: reason || item.note,
        }
        : item,
    );
    localStorage.setItem(orderOverridesKey(supplierId), JSON.stringify(overriddenOrders));
    return this.getOrders(supplierId);
  },

  getRetailerPhone(orderId: string): string {
    return phoneByOrder[orderId] || '090 000 0000';
  },
};

export type SupplierCatalog = SupplierCatalogItem;
