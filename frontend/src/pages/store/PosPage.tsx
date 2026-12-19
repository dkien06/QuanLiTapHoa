import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  Product,
  CartItem,
  CartSummaryData,
  DiscountType,
  PaymentMethod,
  BankConfig,
  SaleOrderDraft,
} from '../../types/pos';
import { authService } from '../../services/authService';
import { posService } from '../../services/posService';
import { MOCK_DEFAULT_USER, MOCK_MODE } from '../../mock/mockConfig';
import {
  BarcodeScannerInput,
  type BarcodeScannerInputRef,
} from '../../components/pos/BarcodeScannerInput';
import { CartTable } from '../../components/pos/CartTable';
import { CartSummary } from '../../components/pos/CartSummary';
import { CheckoutModal } from '../../components/pos/CheckoutModal';
import { ReceiptPreviewModal } from '../../components/pos/ReceiptPreviewModal';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { NotificationDropdown } from '../../components/notifications/NotificationDropdown';
import { getApiErrorMessage } from '../../services/api';

const generateNewOrderCode = () => {
  return `HD${Math.floor(100000 + Math.random() * 900000)}`;
};

export const PosPage: React.FC = () => {
  const navigate = useNavigate();
  const scannerRef = useRef<BarcodeScannerInputRef>(null);

  // Thông tin người dùng / ca bán hàng
  const [currentUser] = useState(() => authService.getStoredUser() || (MOCK_MODE ? MOCK_DEFAULT_USER : null));

  const [currentTime, setCurrentTime] = useState(
    new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Mã hóa đơn đang xử lý
  const [currentOrderCode, setCurrentOrderCode] = useState<string>(() => generateNewOrderCode());

  // Trạng thái Giỏ hàng
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    // Sản phẩm mẫu ban đầu để giao diện trực quan ngay khi mở
    const defaultProduct = MOCK_MODE ? posService.getAllProducts()[0] : undefined;
    if (defaultProduct) {
      return [
        {
          productId: defaultProduct.id,
          barcode: defaultProduct.barcode,
          name: defaultProduct.name,
          unit: defaultProduct.unit,
          price: defaultProduct.price,
          quantity: 2,
          subtotal: defaultProduct.price * 2,
          stockQuantity: defaultProduct.stockQuantity,
        },
      ];
    }
    return [];
  });

  // Trạng thái Giảm giá
  const [discount, setDiscount] = useState<number>(0);
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED');

  // Trạng thái Modals
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [isReceiptPreviewOpen, setIsReceiptPreviewOpen] = useState<boolean>(false);
  const [isProcessingCheckout, setIsProcessingCheckout] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [cartWarning, setCartWarning] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<SaleOrderDraft | null>(null);

  // Cập nhật đồng hồ thời gian thực
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Tính toán Tổng kết theo thời gian thực
  const computeSummary = useCallback((): CartSummaryData => {
    const itemCount = cartItems.length;
    const totalQuantity = cartItems.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = cartItems.reduce((sum, item) => sum + item.subtotal, 0);

    let discountAmount = 0;
    if (discountType === 'FIXED') {
      discountAmount = Math.min(discount, subtotal);
    } else {
      discountAmount = Math.round((subtotal * Math.min(100, discount)) / 100);
    }

    const finalTotal = Math.max(0, subtotal - discountAmount);

    return {
      itemCount,
      totalQuantity,
      subtotal,
      discount,
      discountType,
      discountAmount,
      finalTotal,
      customerPaid: finalTotal,
      changeAmount: 0,
    };
  }, [cartItems, discount, discountType]);

  const summary = computeSummary();

  // Thêm sản phẩm vào giỏ (tự động cộng dồn số lượng nếu trùng barcode, chặn vượt tồn)
  const handleAddProduct = useCallback((product: Product) => {
    setCartItems((prevItems) => {
      const existingIndex = prevItems.findIndex(
        (item) => item.barcode === product.barcode || item.productId === product.id
      );

      if (existingIndex > -1) {
        const current = prevItems[existingIndex];
        if (current.quantity >= product.stockQuantity) {
          setCartWarning(`"${product.name}" chỉ còn ${product.stockQuantity} ${product.unit} trong kho.`);
          return prevItems;
        }
        setCartWarning(null);
        // Trùng mã -> Tăng số lượng
        return prevItems.map((item, idx) => {
          if (idx === existingIndex) {
            const nextQty = item.quantity + 1;
            return {
              ...item,
              stockQuantity: product.stockQuantity,
              quantity: nextQty,
              subtotal: nextQty * item.price,
            };
          }
          return item;
        });
      }

      if (product.stockQuantity <= 0) {
        setCartWarning(`"${product.name}" hiện đã hết hàng trong kho.`);
        return prevItems;
      }

      setCartWarning(null);
      // Chưa có trong giỏ -> Thêm dòng mới lên đầu
      const newItem: CartItem = {
        productId: product.id,
        barcode: product.barcode,
        name: product.name,
        unit: product.unit,
        price: product.price,
        quantity: 1,
        subtotal: product.price,
        stockQuantity: product.stockQuantity,
      };

      return [newItem, ...prevItems];
    });
  }, []);

  // Cập nhật số lượng mặt hàng
  const handleUpdateQuantity = useCallback((productId: string, newQuantity: number) => {
    if (newQuantity <= 0) {
      setCartWarning(null);
      setCartItems((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }

    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId === productId) {
          if (newQuantity > item.stockQuantity) {
            setCartWarning(`"${item.name}" chỉ còn ${item.stockQuantity} ${item.unit} trong kho.`);
            return item;
          }
          setCartWarning(null);
          return {
            ...item,
            quantity: newQuantity,
            subtotal: newQuantity * item.price,
          };
        }
        return item;
      })
    );
  }, []);

  // Xóa một món khỏi giỏ
  const handleRemoveItem = useCallback((productId: string) => {
    setCartWarning(null);
    setCartItems((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  // Xóa toàn bộ giỏ
  const handleClearCart = useCallback(() => {
    setCartItems([]);
    setDiscount(0);
    setDiscountType('FIXED');
    setCartWarning(null);
    setCurrentOrderCode(generateNewOrderCode());
  }, []);

  const hasOverStockItem = cartItems.some((item) => item.quantity > item.stockQuantity);

  // Mở Checkout Modal khi ấn nút thanh toán hoặc F9
  const handleOpenCheckout = useCallback(() => {
    if (cartItems.length === 0 || summary.finalTotal <= 0) return;
    if (hasOverStockItem) {
      setCartWarning('Vui lòng điều chỉnh số lượng các mặt hàng vượt tồn kho trước khi thanh toán.');
      return;
    }
    scannerRef.current?.closeCamera();
    setCheckoutError(null);
    setCartWarning(null);
    setIsCheckoutOpen(true);
  }, [cartItems.length, summary.finalTotal, hasOverStockItem]);

  // Xử lý xác nhận thanh toán từ CheckoutModal
  const handleConfirmPayment = useCallback(
    async (paymentData: {
      paymentMethod: PaymentMethod;
      customerPaid: number;
      changeAmount: number;
      bankInfo?: BankConfig;
    }) => {
      if (cartItems.length === 0) return;

      setIsProcessingCheckout(true);
      setCheckoutError(null);

      const draftOrder: SaleOrderDraft = {
        id: `ord-${Date.now()}`,
        orderCode: currentOrderCode,
        createdAt: new Date().toLocaleString('vi-VN'),
        items: [...cartItems],
        summary: {
          ...summary,
          customerPaid: paymentData.customerPaid,
          changeAmount: paymentData.changeAmount,
        },
        paymentMethod: paymentData.paymentMethod,
        cashierName: currentUser?.fullName || 'Thu ngân',
        storeName: currentUser?.storeName || '',
        storeAddress: currentUser?.storeAddress || '',
        bankInfo: paymentData.bankInfo,
      };

      try {
        const result = await posService.createSalesOrder(draftOrder);
        setCompletedOrder(result.order);
        setIsCheckoutOpen(false);
        setIsReceiptPreviewOpen(true);
      } catch (error: unknown) {
        setCheckoutError(
          getApiErrorMessage(error, 'Không thể hoàn tất thanh toán. Vui lòng thử lại.')
        );
      } finally {
        setIsProcessingCheckout(false);
      }
    },
    [cartItems, currentOrderCode, summary, currentUser]
  );

  // Tạo đơn mới sau khi xem / in hóa đơn
  const handleNewOrder = useCallback(() => {
    setIsReceiptPreviewOpen(false);
    setCompletedOrder(null);
    handleClearCart();
    scannerRef.current?.focusInput();
  }, [handleClearCart]);

  // Đăng ký Phím tắt toàn trang (F2: focus scanner, F4: bật/tắt camera, F9: mở checkout modal)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Khi modal đang mở, để modal tự xử lý phím tắt của nó
      if (isCheckoutOpen || isReceiptPreviewOpen) return;

      if (e.key === 'F2') {
        e.preventDefault();
        scannerRef.current?.focusInput();
      } else if (e.key === 'F4') {
        e.preventDefault();
        scannerRef.current?.toggleCamera();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleOpenCheckout();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isCheckoutOpen, isReceiptPreviewOpen, handleOpenCheckout]);

  // Đồng bộ trạng thái toàn màn hình khi người dùng bấm Esc
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // Chuyển đổi toàn màn hình
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const isStaff = currentUser?.role === 'STAFF';

  const handleLogout = () => {
    authService.logout();
    navigate('/login', { replace: true });
  };

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'STATISTIC') navigate('/statistic');
    else if (tab === 'POS') navigate('/pos');
    else if (tab === 'INVENTORY') navigate('/inventory');
    else if (tab === 'STORE_ORDERS') navigate('/store/orders');
    else if (tab === 'STAFF') navigate('/staff');
    else if (tab === 'SETTINGS') navigate('/settings');
  };

  const workspace = (
    <div className="flex flex-1 flex-col gap-3 select-none text-slate-800">
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs">
        <span className="font-semibold text-slate-700">
          Đơn hiện tại: <span className="font-mono text-slate-900">#{currentOrderCode}</span>
        </span>
        <div className="flex items-center gap-3 text-slate-500">
          <span className="font-mono">{currentTime}</span>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            {isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
          </button>
        </div>
      </div>

      {cartWarning && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          {cartWarning}
        </div>
      )}

      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex min-h-[450px] flex-col lg:col-span-7 xl:col-span-8">
          <CartTable
            items={cartItems}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onFocusScanner={() => scannerRef.current?.focusInput()}
          />
        </div>

        <div className="flex flex-col space-y-4 lg:col-span-5 xl:col-span-4">
          <BarcodeScannerInput
            ref={scannerRef}
            onAddProduct={handleAddProduct}
            suspendCamera={isCheckoutOpen || isReceiptPreviewOpen}
          />

          <CartSummary
            summary={summary}
            onUpdateDiscount={(disc, type) => {
              setDiscount(disc);
              setDiscountType(type);
            }}
            onCheckout={handleOpenCheckout}
            isDisabled={cartItems.length === 0 || hasOverStockItem}
            allowTransfer={true}
          />
        </div>
      </div>

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => {
          setIsCheckoutOpen(false);
          setCheckoutError(null);
        }}
        orderCode={currentOrderCode}
        finalTotal={summary.finalTotal}
        itemCount={summary.itemCount}
        totalQuantity={summary.totalQuantity}
        onConfirmPayment={handleConfirmPayment}
        isProcessing={isProcessingCheckout}
        allowTransfer={true}
        errorMessage={checkoutError}
      />

      <ReceiptPreviewModal
        order={completedOrder}
        isOpen={isReceiptPreviewOpen}
        onClose={() => setIsReceiptPreviewOpen(false)}
        onNewOrder={handleNewOrder}
      />
    </div>
  );

  if (!isStaff && !isFullscreen && currentUser) {
    return (
      <DashboardShell
        user={currentUser}
        activeMenu="POS"
        onSelectMenu={selectMenu}
        onLogout={handleLogout}
      >
        {workspace}
      </DashboardShell>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col select-none text-slate-800">
      <header className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between shrink-0 border-b border-slate-800">
        <div className="flex items-center gap-3 text-xs">
          {isStaff ? (
            <button
              type="button"
              onClick={() => navigate('/store/orders')}
              className="rounded-lg px-2.5 py-1.5 font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              Nhận đơn hàng
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="rounded-lg px-2.5 py-1.5 font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              Về Dashboard
            </button>
          )}
          <span className="text-slate-600">|</span>
          <span className="font-semibold text-white">
            {currentUser?.storeName || 'Cửa hàng'}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <NotificationDropdown user={currentUser ?? undefined} />
          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="rounded-lg px-2.5 py-1.5 font-medium text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Cài đặt
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg px-2.5 py-1.5 font-semibold text-rose-400 hover:bg-rose-500/15 cursor-pointer"
              >
                Đăng xuất
              </button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 p-3 md:p-4 flex flex-col">
        {workspace}
      </main>
    </div>
  );
};
