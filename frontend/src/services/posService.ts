import type { Product, SaleOrderDraft, BankConfig, CreateOrderResult } from '../types/pos';
import { MOCK_BANK_CONFIG, MOCK_MODE, requireMockMode } from '../mock/mockConfig';
import { MOCK_ACTIVE_PRODUCTS } from '../mock/mockProducts';
import api, { resolveAssetUrl } from './api';

interface InventorySuggestionApiItem {
  product_id: string;
  barcode: string;
  name: string;
  unit: string | null;
  selling_price: number | string;
  stock_quantity: number;
  category_name: string | null;
  image_url: string | null;
}

interface InventorySuggestionApiResponse {
  items: InventorySuggestionApiItem[];
  count: number;
}

interface CheckoutApiResponse {
  id: string;
  store_id: string;
  cashier_id: string;
  total_amount: number | string;
  discount_amount: number | string;
  payment_method: 'CASH' | 'TRANSFER';
  created_at: string;
  items: Array<{
    product_id: string;
    quantity: number;
    unit_price: number | string;
  }>;
}

const mapSuggestion = (item: InventorySuggestionApiItem): Product => ({
  id: item.product_id,
  barcode: item.barcode,
  name: item.name,
  unit: 'sản phẩm',
  price: Number(item.selling_price),
  stockQuantity: item.stock_quantity,
  categoryName: item.category_name || undefined,
  imageUrl: resolveAssetUrl(item.image_url),
});

// Re-export từ mockConfig để các module khác vẫn có thể import qua posService
export const DEFAULT_BANK_CONFIG: BankConfig = MOCK_BANK_CONFIG;

// Hàm sinh URL ảnh mã VietQR động theo chuẩn mở Napas/VietQR
export const generateVietQRUrl = (
  bank: BankConfig,
  amount: number,
  orderCode: string
): string => {
  const cleanAmount = Math.max(0, Math.round(amount));
  const encodedName = encodeURIComponent(bank.accountName);
  const encodedInfo = encodeURIComponent(orderCode);
  return `https://img.vietqr.io/image/${bank.bankId}-${bank.accountNo}-compact2.png?amount=${cleanAmount}&addInfo=${encodedInfo}&accountName=${encodedName}`;
};

// Re-export từ mockProducts.ts để các module khác vẫn import được qua posService
let sharedAudioContext: AudioContext | null = null;

// Hàm phát âm thanh beep của máy quét mã vạch POS
export const playScannerBeep = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioContextClass();
    }
    if (sharedAudioContext.state === 'suspended') {
      sharedAudioContext.resume().catch(() => {});
    }
    const ctx = sharedAudioContext;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, ctx.currentTime); // Âm bíp cao tần (A6)
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // Không ném lỗi nếu trình duyệt chặn autoplay
  }
};

export const posService = {
  // Quick-pick mẫu chỉ xuất hiện trong mock mode.
  getAllProducts(): Product[] {
    return MOCK_MODE ? MOCK_ACTIVE_PRODUCTS.map((product) => ({ ...product, unit: 'sản phẩm' })) : [];
  },

  // Tìm sản phẩm chính xác theo mã barcode
  async findProductByBarcode(barcode: string): Promise<Product | null> {
    const trimmed = barcode.trim().toLowerCase();
    if (!trimmed) return null;
    if (MOCK_MODE) {
      const product = MOCK_ACTIVE_PRODUCTS.find((p) => p.barcode.toLowerCase() === trimmed);
      return product ? { ...product, unit: 'sản phẩm' } : null;
    }

    const response = await api.get<InventorySuggestionApiResponse>('/inventory/suggestions', {
      params: { search: barcode.trim(), limit: 5 },
    });
    const exactMatch = response.data.items.find(
      (item) => item.barcode.toLowerCase() === trimmed
    );
    return exactMatch ? mapSuggestion(exactMatch) : null;
  },

  // Tìm kiếm theo từ khóa (tên hoặc barcode - hỗ trợ cả tiếng Việt không dấu)
  async searchProducts(keyword: string, signal?: AbortSignal): Promise<Product[]> {
    const query = keyword.trim().toLowerCase();
    if (!query) return [];
    if (!MOCK_MODE) {
      const response = await api.get<InventorySuggestionApiResponse>('/inventory/suggestions', {
        params: { search: keyword.trim(), limit: 5 },
        signal,
      });
      return response.data.items.map(mapSuggestion);
    }

    const normalizedQuery = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    return MOCK_ACTIVE_PRODUCTS.filter((p) => {
      const nameLower = p.name.toLowerCase();
      const nameNorm = nameLower.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      const catNorm = (p.categoryName || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      return (
        nameLower.includes(query) ||
        nameNorm.includes(normalizedQuery) ||
        p.barcode.toLowerCase().includes(query) ||
        catNorm.includes(normalizedQuery)
      );
    }).slice(0, 5).map((product) => ({ ...product, unit: 'sản phẩm' }));
  },

  // Lưu và xử lý đơn hàng bán lẻ POS
  async createSalesOrder(order: SaleOrderDraft): Promise<CreateOrderResult> {
    if (!MOCK_MODE) {
      const response = await api.post<CheckoutApiResponse>('/orders/checkout', {
        items: order.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
        })),
        payment_method: order.paymentMethod === 'CASH' ? 'CASH' : 'TRANSFER',
        discount_amount: order.summary.discountAmount,
    });
      const data = response.data;
      const serverItems = new Map(data.items.map((item) => [item.product_id, item]));
      const items = order.items.map((item) => {
        const savedItem = serverItems.get(item.productId);
        const price = savedItem ? Number(savedItem.unit_price) : item.price;
        return {
          ...item,
          price,
          subtotal: price * item.quantity,
          stockQuantity: Math.max(0, item.stockQuantity - item.quantity),
        };
      });
      const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
      const finalTotal = Number(data.total_amount);
      const discountAmount = Number(data.discount_amount);
      const shortOrderCode = `HD-${data.id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
      const isTransfer = data.payment_method === 'TRANSFER';
      const activeBank = isTransfer ? order.bankInfo || DEFAULT_BANK_CONFIG : undefined;
      const finalOrder: SaleOrderDraft = {
        ...order,
        id: data.id,
        orderCode: shortOrderCode,
        createdAt: data.created_at,
        items,
        summary: {
          ...order.summary,
          subtotal,
          discountAmount,
          finalTotal,
          changeAmount: order.paymentMethod === 'CASH'
            ? Math.max(0, order.summary.customerPaid - finalTotal)
            : 0,
        },
        paymentMethod: data.payment_method,
        bankInfo: activeBank,
        qrPayloadUrl: isTransfer && activeBank
          ? generateVietQRUrl(activeBank, finalTotal, order.orderCode || shortOrderCode)
          : undefined,
      };

      return { success: true, message: 'Thanh toán đơn hàng thành công!', order: finalOrder };
    }

    await new Promise((resolve) => setTimeout(resolve, 350));

    // Đảm bảo thông tin ngân hàng và link VietQR
    const finalOrder: SaleOrderDraft = {
      ...order,
      bankInfo: order.bankInfo || DEFAULT_BANK_CONFIG,
      qrPayloadUrl:
        order.qrPayloadUrl ||
        (order.paymentMethod === 'TRANSFER' || order.paymentMethod === 'QR'
          ? generateVietQRUrl(
              order.bankInfo || DEFAULT_BANK_CONFIG,
              order.summary.finalTotal,
              order.orderCode
            )
          : undefined),
    };

    // Lưu vào lịch sử đơn hàng trong localStorage
    try {
      const historyStr = localStorage.getItem('pos_sales_history') || '[]';
      const history: SaleOrderDraft[] = JSON.parse(historyStr);
      history.unshift(finalOrder);
      // Giữ tối đa 50 đơn gần nhất
      localStorage.setItem('pos_sales_history', JSON.stringify(history.slice(0, 50)));
    } catch {
      // Bỏ qua lỗi nếu quota vượt mức hoặc môi trường test
    }

    return {
      success: true,
      message: 'Thanh toán đơn hàng thành công!',
      order: finalOrder,
    };
  },

  // Giữ lại để tương thích ngược
  async checkoutOrder(order: SaleOrderDraft): Promise<{ success: boolean; message: string; orderId: string }> {
    const res = await this.createSalesOrder(order);
    return {
      success: res.success,
      message: res.message,
      orderId: res.order.orderCode,
    };
  },

  // Lấy danh sách lịch sử đơn hàng đã bán
  getOrderHistory(): SaleOrderDraft[] {
    requireMockMode('Lịch sử POS');
    try {
      const historyStr = localStorage.getItem('pos_sales_history') || '[]';
      return JSON.parse(historyStr);
    } catch {
      return [];
    }
  },
};
