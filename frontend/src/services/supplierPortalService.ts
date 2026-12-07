import { MOCK_SUPPLIERS } from '../mock/mockPurchaseOrders';
import { requireMockMode } from '../mock/mockConfig';
import type { PurchaseOrderRecord, SupplierProduct } from '../types/purchaseOrder';
import { purchaseOrderService } from './purchaseOrderService';

export interface SupplierCatalogItem extends SupplierProduct {
  availableQuantity: number;
  storeCategoryId?: string | null;
  storeCategoryName?: string | null;
  minStockAlert?: number;
  productionCost?: number;
}

export interface ProductionBatch {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  createdAt: string;
}

const orderKey = 'purchase_orders_history_store';
const catalogKey = (supplierId: string) => `supplier_catalog_${supplierId}`;
const productionKey = (supplierId: string) => `supplier_production_${supplierId}`;
const companyCatalogKey = (companyId: string) => `supplier_company_catalog_${companyId}`;

function readCompanyCatalog(companyId: string): SupplierProduct[] {
  try {
    const stored = localStorage.getItem(companyCatalogKey(companyId));
    if (stored) return JSON.parse(stored) as SupplierProduct[];
  } catch {
    // Recover from a facility catalog below.
  }
  return [];
}

function saveCompanyCatalog(companyId: string, catalog: SupplierProduct[]) {
  localStorage.setItem(companyCatalogKey(companyId), JSON.stringify(catalog));
}

function saveFacilityCatalog(supplierId: string, catalog: SupplierCatalogItem[]) {
  localStorage.setItem(catalogKey(supplierId), JSON.stringify(catalog));
}

function saveProductionHistory(supplierId: string, batches: ProductionBatch[]) {
  localStorage.setItem(productionKey(supplierId), JSON.stringify(batches));
}

function makeProductionBatch(
  product: SupplierProduct,
  quantity: number,
): ProductionBatch {
  return {
    id: `batch-${Date.now()}`,
    productId: product.productId,
    productName: product.name,
    quantity,
    createdAt: new Date().toISOString(),
  };
}

export const supplierPortalService = {
  getCatalog(supplierId: string, companyId = supplierId): SupplierCatalogItem[] {
    let facilityCatalog: SupplierCatalogItem[] = [];
    try {
      const stored = localStorage.getItem(catalogKey(supplierId));
      if (stored) facilityCatalog = JSON.parse(stored) as SupplierCatalogItem[];
    } catch {
      // Load the demo catalog when the saved value is invalid.
    }

    if (facilityCatalog.length === 0) {
      const supplier = MOCK_SUPPLIERS.find((item) => item.id === supplierId) || MOCK_SUPPLIERS[0];
      facilityCatalog = supplier.catalog.map((item, index) => ({
        ...item,
        availableQuantity: [180, 96, 240, 72][index % 4],
      }));
    }

    let companyCatalog = readCompanyCatalog(companyId);
    if (companyCatalog.length === 0) {
      companyCatalog = facilityCatalog.map(({ availableQuantity: _quantity, ...product }) => product);
      saveCompanyCatalog(companyId, companyCatalog);
    }

    const facilityProducts = new Map(
      facilityCatalog.map((item) => [item.productId, item]),
    );
    return companyCatalog.map((product) => ({
      ...product,
      availableQuantity: facilityProducts.get(product.productId)?.availableQuantity ?? 0,
    }));
  },

  saveCatalogItem(
    supplierId: string,
    productId: string,
    changes: Pick<SupplierCatalogItem, 'wholesalePrice' | 'minOrderQuantity' | 'availableQuantity'>,
    companyId = supplierId,
  ): SupplierCatalogItem[] {
    const catalog = this.getCatalog(supplierId, companyId).map((item) =>
      item.productId === productId ? { ...item, ...changes } : item,
    );
    const companyProducts = catalog.map(({ availableQuantity: _quantity, ...product }) => product);

    saveCompanyCatalog(companyId, companyProducts);
    saveFacilityCatalog(supplierId, catalog);
    return catalog;
  },

  getOrders(supplierId: string): PurchaseOrderRecord[] {
    requireMockMode('Đơn giao nhà cung ứng');
    return purchaseOrderService.getOrderHistory()
      .filter((order) => order.type === 'B2B' && order.supplierId === supplierId)
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
  },

  updateOrderStatus(
    supplierId: string,
    orderId: string,
    status: 'CONFIRMED' | 'SHIPPING',
    companyId = supplierId,
  ): PurchaseOrderRecord[] {
    const orders = this.getOrders(supplierId);
    const order = orders.find((item) => item.id === orderId);
    if (!order) throw new Error('Không tìm thấy đơn hàng của nhà cung ứng này.');

    const allowed = status === 'CONFIRMED'
      ? order.status === 'PENDING'
      : order.status === 'CONFIRMED';
    if (!allowed) throw new Error('Trạng thái đơn hàng đã thay đổi. Hãy tải lại danh sách.');

    if (status === 'SHIPPING') {
      const catalog = this.getCatalog(supplierId, companyId);
      const shortages = order.items
        .map((line) => {
          const product = catalog.find((item) => item.productId === line.productId);
          return product && product.availableQuantity < line.quantity ? line.name : null;
        })
        .filter((name): name is string => name !== null);
      if (shortages.length) {
        throw new Error(`Tồn kho không đủ để giao: ${shortages.join(', ')}.`);
      }

      const reducedCatalog = order.items.reduce((items, line) =>
        items.map((product) => product.productId === line.productId
          ? { ...product, availableQuantity: product.availableQuantity - line.quantity }
          : product),
      catalog);
      saveFacilityCatalog(supplierId, reducedCatalog);
    }

    const updatedOrders = purchaseOrderService.getOrderHistory().map((item) =>
      item.id === orderId
        ? {
          ...item,
          status,
          statusLabel: status === 'CONFIRMED'
            ? 'Nhà cung ứng đã xác nhận'
            : 'Đang giao đến cửa hàng',
        }
        : item,
    );
    localStorage.setItem(orderKey, JSON.stringify(updatedOrders));
    return this.getOrders(supplierId);
  },

  getProductionHistory(supplierId: string): ProductionBatch[] {
    requireMockMode('Lịch sử sản xuất');
    try {
      const stored = localStorage.getItem(productionKey(supplierId));
      if (stored) return JSON.parse(stored) as ProductionBatch[];
    } catch {
      // Start with an empty production log.
    }
    return [];
  },

  recordProduction(
    supplierId: string,
    productId: string,
    quantity: number,
    companyId = supplierId,
  ): { catalog: SupplierCatalogItem[]; batches: ProductionBatch[] } {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('Số lượng sản xuất phải từ 1 sản phẩm trở lên.');
    }

    const catalog = this.getCatalog(supplierId, companyId);
    const product = catalog.find((item) => item.productId === productId);
    if (!product) throw new Error('Không tìm thấy sản phẩm trong danh mục.');

    const updatedCatalog = catalog.map((item) =>
      item.productId === productId
        ? { ...item, availableQuantity: item.availableQuantity + quantity }
        : item,
    );
    const batch = makeProductionBatch(product, quantity);
    const batches = [batch, ...this.getProductionHistory(supplierId)].slice(0, 50);

    saveFacilityCatalog(supplierId, updatedCatalog);
    saveProductionHistory(supplierId, batches);
    return { catalog: updatedCatalog, batches };
  },

  createProductAndRecordProduction(
    supplierId: string,
    companyId: string,
    input: Omit<SupplierProduct, 'productId'>,
    quantity: number,
  ): {
    catalog: SupplierCatalogItem[];
    batches: ProductionBatch[];
    product: SupplierProduct;
    reusedExistingProduct: boolean;
  } {
    requireMockMode('Tạo sản phẩm nhà cung ứng');
    validateNewProduct(input, quantity);

    const catalog = this.getCatalog(supplierId, companyId);
    const barcode = input.barcode.trim();
    const companyCatalog = readCompanyCatalog(companyId);
    const existingProduct = companyCatalog.find(
      (product) => product.barcode.trim().toLowerCase() === barcode.toLowerCase(),
    );
    const product: SupplierProduct = existingProduct || {
      ...input,
      barcode,
      name: input.name.trim(),
      categoryName: input.categoryName.trim(),
      productId: `prod-${crypto.randomUUID()}`,
    };
    const nextCompanyCatalog = existingProduct
      ? companyCatalog
      : [...companyCatalog, product];

    const facilityProduct = catalog.find((item) => item.productId === product.productId);
    const updatedCatalog = facilityProduct
      ? catalog.map((item) => item.productId === product.productId
        ? { ...item, availableQuantity: item.availableQuantity + quantity }
        : item)
      : [...catalog, { ...product, availableQuantity: quantity }];
    const batch = makeProductionBatch(product, quantity);
    const batches = [batch, ...this.getProductionHistory(supplierId)].slice(0, 50);

    saveCompanyCatalog(companyId, nextCompanyCatalog);
    saveFacilityCatalog(supplierId, updatedCatalog);
    saveProductionHistory(supplierId, batches);

    return {
      catalog: updatedCatalog,
      batches,
      product,
      reusedExistingProduct: Boolean(existingProduct),
    };
  },
};

function validateNewProduct(input: Omit<SupplierProduct, 'productId'>, quantity: number) {
  if (!input.barcode.trim()) {
    throw new Error('Mã vạch là bắt buộc để tránh tạo trùng sản phẩm.');
  }
  if (!input.name.trim()) throw new Error('Vui lòng nhập tên sản phẩm.');
  if (!input.categoryName.trim()) throw new Error('Vui lòng chọn danh mục sản phẩm.');
  if (!input.unit.trim()) throw new Error('Vui lòng chọn đơn vị tính.');
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('Số lượng sản xuất lô đầu phải từ 1 sản phẩm trở lên.');
  }
  if (!Number.isFinite(input.wholesalePrice) || input.wholesalePrice < 0) {
    throw new Error('Giá sỉ không hợp lệ.');
  }
  if (
    input.suggestedRetailPrice !== undefined
    && (!Number.isFinite(input.suggestedRetailPrice) || input.suggestedRetailPrice < 0)
  ) {
    throw new Error('Giá bán lẻ đề xuất không hợp lệ.');
  }
  if (!Number.isFinite(input.minOrderQuantity) || input.minOrderQuantity < 1) {
    throw new Error('Số lượng đặt tối thiểu phải từ 1 trở lên.');
  }
}
