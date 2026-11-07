import type {
  InventoryProduct,
  StockStatusLevel,
  UpdateProductPayload,
  InventoryFilterParams,
  InventoryStats,
  StoreCategory,
} from '../types/inventory';
import api from './api';
import { MOCK_ACTIVE_PRODUCTS as MOCK_PRODUCTS } from '../mock/mockProducts';
import { MOCK_MODE, requireMockMode } from '../mock/mockConfig';
import { MOCK_DEFAULT_PRODUCT_CATEGORY, MOCK_DEFAULT_STOCK_ALERT, MOCK_IMPORTED_PRODUCT_CATEGORY, MOCK_STOCK_ALERTS } from '../mock/mockInventory';

interface InventoryListApiResponse {
  items: Array<{
    product_id: string;
    barcode: string;
    name: string;
    unit: string | null;
    category_name: string | null;
    category_id: string | null;
    image_url: string | null;
    stock_quantity: number;
    cost_price: number | string;
    selling_price: number | string;
    min_stock_alert: number;
    status: StockStatusLevel;
    updated_at: string;
  }>;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  categories: string[];
  stats: {
    total_products: number;
    total_stock_quantity: number;
    low_stock_count: number;
    critical_count: number;
    total_cost_value: number | string;
    total_retail_value: number | string;
  };
}

export interface InventoryPageData {
  products: InventoryProduct[];
  total: number;
  totalPages: number;
  stats: InventoryStats;
  categories: string[];
}

type InventoryItemApiResponse = InventoryListApiResponse['items'][number];

const STORAGE_KEY = 'inventory_products_store';
const CATEGORY_STORAGE_KEY = 'inventory_categories_store';

// Hàm xác định trạng thái tồn kho theo 3 mức chuẩn
export const determineStockStatus = (
  stockQuantity: number,
  minStockAlert: number
): StockStatusLevel => {
  if (stockQuantity <= minStockAlert || stockQuantity === 0) {
    return 'CRITICAL'; // Đỏ: Sắp hết / Đạt ngưỡng / Hết hàng
  }
  if (stockQuantity <= 10) {
    return 'LOW'; // Vàng: Còn ít (<= 10)
  }
  return 'NORMAL'; // Xanh: Còn nhiều (> 10)
};

// Hàm chuẩn hóa tiếng Việt không dấu để tìm kiếm thông minh hơn
export const normalizeVietnamese = (str: string): string => {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .trim();
};

// Khởi tạo dữ liệu mẫu phong phú kế thừa từ posService và bổ sung ngưỡng cảnh báo
const createInitialProducts = (): InventoryProduct[] => {
  return MOCK_PRODUCTS.map((p) => {
    const minAlert = MOCK_STOCK_ALERTS[p.id] ?? MOCK_DEFAULT_STOCK_ALERT;
    const status = determineStockStatus(p.stockQuantity, minAlert);
    return {
      id: p.id,
      barcode: p.barcode,
      name: p.name,
      unit: 'sản phẩm',
      categoryName: p.categoryName || MOCK_DEFAULT_PRODUCT_CATEGORY,
      stockQuantity: p.stockQuantity,
      costPrice: p.costPrice || Math.round(p.price * 0.8),
      sellingPrice: p.price,
      minStockAlert: minAlert,
      updatedAt: new Date().toISOString(),
      status,
    };
  });
};

export const inventoryService = {
  async saveProduct(id: string, payload: UpdateProductPayload): Promise<InventoryProduct | null> {
    if (!MOCK_MODE) {
      const response = await api.patch<InventoryItemApiResponse>(`/inventory/${id}`, {
        selling_price: payload.sellingPrice,
        min_stock_alert: payload.minStockAlert,
        category_id: payload.categoryId ?? null,
      });
      const item = response.data;
      return {
        id: item.product_id,
        barcode: item.barcode,
        name: item.name,
        unit: 'sản phẩm',
        categoryName: item.category_name || '',
        categoryId: item.category_id,
        imageUrl: item.image_url,
        stockQuantity: item.stock_quantity,
        costPrice: Number(item.cost_price),
        sellingPrice: Number(item.selling_price),
        minStockAlert: item.min_stock_alert,
        updatedAt: item.updated_at,
        status: item.status,
      };
    }
    return this.updateProduct(id, payload);
  },

  async getInventoryPage(params: InventoryFilterParams): Promise<InventoryPageData> {
    if (!MOCK_MODE) {
      const response = await api.get<InventoryListApiResponse>('/inventory', {
        params: {
          search: params.keyword || undefined,
          category: params.category === 'ALL' ? undefined : params.category,
          low_stock_only: params.onlyLowStock,
          page: params.page,
          page_size: params.pageSize,
        },
      });
      const data = response.data;
      return {
        products: data.items.map((item) => ({
          id: item.product_id,
          barcode: item.barcode,
          name: item.name,
          unit: 'sản phẩm',
          categoryName: item.category_name || '',
          categoryId: item.category_id,
          imageUrl: item.image_url,
          stockQuantity: item.stock_quantity,
          costPrice: Number(item.cost_price),
          sellingPrice: Number(item.selling_price),
          minStockAlert: item.min_stock_alert,
          updatedAt: item.updated_at,
          status: item.status,
        })),
        total: data.total,
        totalPages: data.total_pages,
        categories: data.categories,
        stats: {
          totalProducts: data.stats.total_products,
          totalStockQuantity: data.stats.total_stock_quantity,
          lowStockCount: data.stats.low_stock_count,
          criticalCount: data.stats.critical_count,
          totalCostValue: Number(data.stats.total_cost_value),
          totalRetailValue: Number(data.stats.total_retail_value),
        },
      };
    }

    const result = this.getFilteredProducts(params);
    return {
      products: result.products,
      total: result.total,
      totalPages: result.totalPages,
      stats: this.getInventoryStats(),
      categories: this.getCategories(),
    };
  },

  async getStoreCategories(): Promise<StoreCategory[]> {
    if (!MOCK_MODE) {
      const response = await api.get<{items: Array<{id:string;name:string;product_count:number}>}>('/inventory/categories');
      return response.data.items.map((item) => ({id:item.id,name:item.name,productCount:item.product_count}));
    }
    const names = this.getCategories();
    return names.map((name) => ({id:name,name,productCount:this.getAllProducts().filter((p) => p.categoryName === name).length}));
  },

  async createStoreCategory(name: string): Promise<StoreCategory> {
    if (!MOCK_MODE) {
      const response = await api.post<{id:string;name:string;product_count:number}>('/inventory/categories',{name});
      return {id:response.data.id,name:response.data.name,productCount:response.data.product_count};
    }
    const clean = name.trim();
    if (!clean || this.getCategories().some((item) => item.toLowerCase() === clean.toLowerCase())) throw new Error('Tên danh mục trống hoặc đã tồn tại.');
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify([...this.getCategories(), clean]));
    return {id:clean,name:clean,productCount:0};
  },

  async renameStoreCategory(id: string, name: string): Promise<void> {
    if (!MOCK_MODE) { await api.patch(`/inventory/categories/${id}`,{name}); return; }
    const products = this.getAllProducts();
    if (products.some((p) => p.categoryName.toLowerCase() === name.trim().toLowerCase() && p.categoryName !== id)) throw new Error('Tên danh mục đã tồn tại.');
    this.saveProducts(products.map((p) => p.categoryName === id ? {...p,categoryName:name.trim()} : p));
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(this.getCategories().filter((item) => item !== id).concat(name.trim())));
  },

  async deleteStoreCategory(id: string, moveToCategoryId: string | null): Promise<void> {
    if (!MOCK_MODE) { await api.delete(`/inventory/categories/${id}`,{data:{move_to_category_id:moveToCategoryId}}); return; }
    const products = this.getAllProducts();
    if (products.some((p) => p.categoryName === id) && !moveToCategoryId) throw new Error('Hãy chọn danh mục nhận sản phẩm.');
    this.saveProducts(products.map((p) => p.categoryName === id ? {...p,categoryName:moveToCategoryId || ''} : p));
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(this.getCategories().filter((item) => item !== id)));
  },

  // Lấy toàn bộ danh sách từ localStorage (hoặc nạp mẫu ban đầu)
  getAllProducts(): InventoryProduct[] {
    requireMockMode('Quản lý kho');
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: InventoryProduct[] = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Tính lại status theo stock hiện tại phòng trường hợp logic đổi
          return parsed.map((item) => ({
            ...item,
            status: determineStockStatus(item.stockQuantity, item.minStockAlert),
          }));
        }
      }
    } catch {
      // Fallback
    }

    const initial = createInitialProducts();
    this.saveProducts(initial);
    return initial;
  },

  // Lưu danh sách sản phẩm vào localStorage
  saveProducts(products: InventoryProduct[]): void {
    requireMockMode('Lưu kho mẫu');
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
    } catch {
      // Bỏ qua lỗi quota
    }
  },

  // Lấy sản phẩm theo ID
  getProductById(id: string): InventoryProduct | null {
    const products = this.getAllProducts();
    return products.find((p) => p.id === id) || null;
  },

  // Lấy danh sách danh mục hàng hóa duy nhất
  getCategories(): string[] {
    const products = this.getAllProducts();
    const categoriesSet = new Set<string>();
    products.forEach((p) => {
      if (p.categoryName) categoriesSet.add(p.categoryName);
    });
    try { (JSON.parse(localStorage.getItem(CATEGORY_STORAGE_KEY) || '[]') as string[]).forEach((name) => categoriesSet.add(name)); } catch { /* ignore invalid mock cache */ }
    return Array.from(categoriesSet);
  },

  // Tìm kiếm, lọc và phân trang sản phẩm
  getFilteredProducts(params: InventoryFilterParams): {
    products: InventoryProduct[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  } {
    const all = this.getAllProducts();
    const { keyword, category, onlyLowStock, page = 1, pageSize = 10 } = params;

    const query = keyword.trim().toLowerCase();
    const normalizedQuery = normalizeVietnamese(keyword);

    const filtered = all.filter((item) => {
      // Lọc từ khóa: Tên hoặc Barcode (hỗ trợ cả có dấu và không dấu tiếng Việt)
      if (query) {
        const nameLower = item.name.toLowerCase();
        const nameNormalized = normalizeVietnamese(item.name);
        const matchName =
          nameLower.includes(query) ||
          nameNormalized.includes(normalizedQuery);
        const matchBarcode = item.barcode.toLowerCase().includes(query);
        if (!matchName && !matchBarcode) return false;
      }

      // Lọc theo Danh mục
      if (category && category !== 'ALL') {
        if (item.categoryName !== category) return false;
      }

      // Lọc nhanh sắp hết hàng (Vàng hoặc Đỏ)
      if (onlyLowStock) {
        if (item.status === 'NORMAL') return false;
      }

      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(Math.max(1, page), totalPages);
    const startIndex = (currentPage - 1) * pageSize;
    const paginatedProducts = filtered.slice(startIndex, startIndex + pageSize);

    return {
      products: paginatedProducts,
      total,
      page: currentPage,
      pageSize,
      totalPages,
    };
  },

  // Cập nhật giá bán lẻ và ngưỡng cảnh báo tồn tối thiểu
  updateProduct(id: string, payload: UpdateProductPayload): InventoryProduct | null {
    const all = this.getAllProducts();
    const index = all.findIndex((p) => p.id === id);
    if (index === -1) return null;

    const existing = all[index];
    const newSellingPrice = Math.max(0, Math.round(payload.sellingPrice));
    const newMinAlert = Math.max(0, Math.round(payload.minStockAlert));
    const newStatus = determineStockStatus(existing.stockQuantity, newMinAlert);

    const updated: InventoryProduct = {
      ...existing,
      sellingPrice: newSellingPrice,
      minStockAlert: newMinAlert,
      categoryName: payload.categoryId === undefined ? existing.categoryName : payload.categoryId || '',
      status: newStatus,
      updatedAt: new Date().toISOString(),
    };

    all[index] = updated;
    this.saveProducts(all);
    return updated;
  },

  // Tính toán các chỉ số thống kê kho
  getInventoryStats(): InventoryStats {
    const all = this.getAllProducts();

    let totalStockQuantity = 0;
    let lowStockCount = 0;
    let criticalCount = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;

    all.forEach((p) => {
      totalStockQuantity += p.stockQuantity;
      totalCostValue += p.stockQuantity * p.costPrice;
      totalRetailValue += p.stockQuantity * p.sellingPrice;

      if (p.status === 'CRITICAL') {
        criticalCount++;
        lowStockCount++;
      } else if (p.status === 'LOW') {
        lowStockCount++;
      }
    });

    return {
      totalProducts: all.length,
      totalStockQuantity,
      lowStockCount,
      criticalCount,
      totalCostValue,
      totalRetailValue,
    };
  },

  // Cộng dồn tồn kho và cập nhật giá vốn từ đơn nhập hàng thủ công
  addOrUpdateStockFromManualImport(payload: {
    barcode: string;
    name: string;
    unit: string;
    quantity: number;
    costPrice: number;
    sellingPrice?: number;
  }): InventoryProduct {
    const all = this.getAllProducts();
    const barcodeTrimmed = payload.barcode.trim();
    const index = all.findIndex(
      (p) => p.barcode.toLowerCase() === barcodeTrimmed.toLowerCase()
    );

    if (index > -1) {
      // Đã có trong kho -> Cộng dồn số lượng, cập nhật giá vốn mới
      const existing = all[index];
      const newStock = existing.stockQuantity + payload.quantity;
      const updated: InventoryProduct = {
        ...existing,
        name: payload.name || existing.name,
        unit: 'sản phẩm',
        stockQuantity: newStock,
        costPrice: payload.costPrice > 0 ? payload.costPrice : existing.costPrice,
        sellingPrice:
          payload.sellingPrice && payload.sellingPrice > 0
            ? payload.sellingPrice
            : existing.sellingPrice,
        status: determineStockStatus(newStock, existing.minStockAlert),
        updatedAt: new Date().toISOString(),
      };
      all[index] = updated;
      this.saveProducts(all);
      return updated;
    } else {
      // Chưa có trong kho -> Thêm sản phẩm mới vào danh mục
      const minAlert = MOCK_DEFAULT_STOCK_ALERT;
      const newProduct: InventoryProduct = {
        id: `prod-${Date.now()}`,
        barcode: barcodeTrimmed,
        name: payload.name,
        unit: 'sản phẩm',
        categoryName: MOCK_IMPORTED_PRODUCT_CATEGORY,
        stockQuantity: payload.quantity,
        costPrice: payload.costPrice,
        sellingPrice: payload.sellingPrice || Math.round(payload.costPrice * 1.2),
        minStockAlert: minAlert,
        status: determineStockStatus(payload.quantity, minAlert),
        updatedAt: new Date().toISOString(),
      };
      all.unshift(newProduct);
      this.saveProducts(all);
      return newProduct;
    }
  },

  // Khôi phục dữ liệu gốc
  resetToDefault(): InventoryProduct[] {
    requireMockMode('Khôi phục kho mẫu');
    const initial = createInitialProducts();
    this.saveProducts(initial);
    return initial;
  },
};
