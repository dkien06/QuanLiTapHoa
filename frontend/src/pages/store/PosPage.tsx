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
import {
  Store,
  Clock,
  ArrowLeft,
  UserCheck,
  Maximize2,
  Minimize2,
  ClipboardList,
  LogOut,
  Settings,
} from 'lucide-react';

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

  // Thêm sản phẩm vào giỏ (tự động cộng dồn số lượng nếu trùng barcode)
  const handleAddProduct = useCallback((product: Product) => {
    setCartItems((prevItems) => {
      const existingIndex = prevItems.findIndex(
        (item) => item.barcode === product.barcode || item.productId === product.id
      );

      if (existingIndex > -1) {
        // Trùng mã -> Tăng số lượng
        return prevItems.map((item, idx) => {
          if (idx === existingIndex) {
            const nextQty = item.quantity + 1;
            return {
              ...item,
              quantity: nextQty,
              subtotal: nextQty * item.price,
            };
          }
          return item;
        });
      }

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
      setCartItems((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }

    setCartItems((prev) =>
      prev.map((item) => {
        if (item.productId === productId) {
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
    setCartItems((prev) => prev.filter((item) => item.productId !== productId));
  }, []);

  // Xóa toàn bộ giỏ
  const handleClearCart = useCallback(() => {
    setCartItems([]);
    setDiscount(0);
    setCurrentOrderCode(generateNewOrderCode());
  }, []);

  // Mở Checkout Modal khi ấn nút thanh toán hoặc F9
  const handleOpenCheckout = useCallback(() => {
    if (cartItems.length === 0 || summary.finalTotal <= 0) return;
    scannerRef.current?.closeCamera();
    setCheckoutError(null);
    setIsCheckoutOpen(true);
  }, [cartItems.length, summary.finalTotal]);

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
        const apiError = error as { response?: { data?: { detail?: string | { message?: string } } }; message?: string };
        const detail = apiError.response?.data?.detail;
        setCheckoutError(
          typeof detail === 'string'
            ? detail
            : detail?.message || apiError.message || 'Không thể hoàn tất thanh toán. Vui lòng thử lại.'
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

  // Chuyển đổi toàn màn hình
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const isStaff = currentUser?.role === 'STAFF';

  const handleLogout = () => {
    authService.logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col select-none text-slate-800">
      {/* Top POS Header Bar */}
      <header className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between shadow-md shrink-0 border-b border-slate-800">
        <div className="flex items-center space-x-3">
          {isStaff ? (
            <button
              type="button"
              onClick={() => navigate('/store/orders')}
              className="p-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl transition cursor-pointer flex items-center gap-1.5 text-xs font-medium"
              title="Mở danh sách đơn hàng đang giao tới"
            >
              <ClipboardList className="w-4 h-4 text-blue-400" />
              <span className="hidden sm:inline">Nhận đơn hàng</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="p-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded-xl transition cursor-pointer flex items-center gap-1 text-xs font-medium"
              title="Quay lại Bảng điều khiển"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Về Dashboard</span>
            </button>
          )}

          <div className="h-5 w-px bg-slate-700" />

          <div className="flex items-center space-x-2">
            <div className="p-1.5 bg-blue-600 rounded-lg shadow-sm">
              <Store className="w-4 h-4 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-xs sm:text-sm tracking-tight text-white leading-none">
                {currentUser?.storeName || 'Cửa hàng'}
              </h1>
              <span className="text-[10px] text-blue-300 font-medium">
                Màn hình Bán lẻ Thu Ngân (POS) - Đơn #{currentOrderCode}
              </span>
            </div>
          </div>
        </div>

        {/* Info & Utility Badges */}
        <div className="flex items-center space-x-3 text-xs">
          {/* Thu ngân viên */}
          <div className="hidden md:flex items-center space-x-1.5 px-2.5 py-1 bg-slate-800/80 rounded-lg border border-slate-700/80 text-slate-300">
            <UserCheck className="w-3.5 h-3.5 text-blue-400" />
            <span className="text-[11px] font-medium">{currentUser?.fullName || 'Thu ngân'}</span>
          </div>

          {/* Đồng hồ */}
          <div className="flex items-center space-x-1.5 px-2.5 py-1 bg-slate-800/80 rounded-lg border border-slate-700/80 text-slate-300 font-mono text-[11px]">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{currentTime}</span>
          </div>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
            title="Bật/Tắt toàn màn hình"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer"
                title="Cài đặt & Thông tin cá nhân"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1 px-2.5 py-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition cursor-pointer text-[11px] font-semibold"
                title="Đăng xuất"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Đăng xuất</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main 2-Column POS Workspace */}
      <main className="flex-1 p-3 md:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* CỘT TRÁI (~60-65%): Bảng giỏ hàng CartTable */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col h-full min-h-[450px]">
          <CartTable
            items={cartItems}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onFocusScanner={() => scannerRef.current?.focusInput()}
          />
        </div>

        {/* CỘT PHẢI (~35-40%): Khung quét barcode + Bảng tổng thanh toán */}
        <div className="lg:col-span-5 xl:col-span-4 flex flex-col space-y-4 h-full overflow-y-auto">
          {/* Khung quét mã vạch BarcodeScannerInput */}
          <BarcodeScannerInput
            ref={scannerRef}
            onAddProduct={handleAddProduct}
            suspendCamera={isCheckoutOpen || isReceiptPreviewOpen}
          />

          {/* Bảng tổng kết thanh toán CartSummary */}
          <CartSummary
            summary={summary}
            onUpdateDiscount={(disc, type) => {
              setDiscount(disc);
              setDiscountType(type);
            }}
            onCheckout={handleOpenCheckout}
            isDisabled={cartItems.length === 0}
            allowTransfer={MOCK_MODE}
          />
        </div>
      </main>

      {/* MODAL 1: Xác Nhận Thanh Toán & Chọn Phương Thức (CheckoutModal) */}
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
        allowTransfer={MOCK_MODE}
        errorMessage={checkoutError}
      />

      {/* MODAL 2: Hóa Đơn Điện Tử Chuẩn In Nhiệt K80 (ReceiptPreviewModal) */}
      <ReceiptPreviewModal
        order={completedOrder}
        isOpen={isReceiptPreviewOpen}
        onClose={() => setIsReceiptPreviewOpen(false)}
        onNewOrder={handleNewOrder}
      />
    </div>
  );
};
