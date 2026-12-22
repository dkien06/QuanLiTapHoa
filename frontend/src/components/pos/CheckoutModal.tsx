import React, { useState, useEffect, useCallback } from 'react';
import type { PaymentMethod } from '../../types/pos';
import {
  X,
  Banknote,
  CreditCard,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderCode: string;
  finalTotal: number;
  itemCount: number;
  totalQuantity: number;
  allowTransfer?: boolean;
  errorMessage?: string | null;
  onConfirmPayment: (paymentData: {
    paymentMethod: PaymentMethod;
  }) => Promise<void> | void;
  isProcessing?: boolean;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = (props) => {
  if (!props.isOpen) return null;
  return <CheckoutModalContent key={props.orderCode} {...props} />;
};

const CheckoutModalContent: React.FC<CheckoutModalProps> = ({
  onClose,
  orderCode,
  finalTotal,
  itemCount,
  totalQuantity,
  onConfirmPayment,
  isProcessing = false,
  allowTransfer = true,
  errorMessage = null,
}) => {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');

  const handleConfirm = useCallback(() => {
    if (isProcessing) return;
    onConfirmPayment({ paymentMethod });
  }, [isProcessing, onConfirmPayment, paymentMethod]);

  // Xử lý phím tắt trong modal (Enter để xác nhận, Esc để thoát)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!isProcessing) onClose();
      } else if (e.key === 'Enter') {
        if (!isProcessing) {
          e.preventDefault();
          handleConfirm();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProcessing, onClose, handleConfirm]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-lg rounded-xl shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-4.5 flex items-center justify-between border-b border-slate-800">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 text-xs font-mono font-bold border border-blue-400/30">
                #{orderCode}
              </span>
              <span className="text-xs text-slate-400 font-medium">
                ({itemCount} món - {totalQuantity} cái)
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white mt-1">
              Xác Nhận Thanh Toán Đơn Hàng
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition cursor-pointer disabled:opacity-50"
            title="Đóng (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tổng tiền nổi bật */}
        <div className="bg-blue-50/90 px-5 py-3 border-b border-blue-200/80 flex items-center justify-between">
          <span className="text-xs font-bold text-blue-950 uppercase tracking-wide">
            Tổng Tiền Phải Thu:
          </span>
          <div className="text-right">
            <span className="text-2xl sm:text-3xl font-black text-blue-700 font-mono tabular-nums tracking-tight">
              {finalTotal.toLocaleString('vi-VN')}
            </span>
            <span className="text-sm font-bold text-blue-700 ml-1.5">VNĐ</span>
          </div>
        </div>

        {/* Thân Modal */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Lựa chọn phương thức thanh toán */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2.5">
              Phương Thức Thanh Toán
            </label>
            <div className={`grid ${allowTransfer ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5`}>
              {/* Nút Tiền mặt */}
              <button
                type="button"
                onClick={() => setPaymentMethod('CASH')}
                className={`py-3 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer border-2 ${
                  paymentMethod === 'CASH'
                    ? 'bg-blue-50 border-blue-600 text-blue-800 shadow-2xs'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <div
                  className={`p-1.5 rounded-md ${
                    paymentMethod === 'CASH' ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                </div>
                <span>TIỀN MẶT (CASH)</span>
              </button>

              {/* Nút Chuyển khoản */}
              {allowTransfer ? (
                <button
                  type="button"
                  onClick={() => setPaymentMethod('TRANSFER')}
                  className={`py-3 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer border-2 ${
                    paymentMethod === 'TRANSFER'
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-800 shadow-2xs'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-md ${
                      paymentMethod === 'TRANSFER'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <span>CHUYỂN KHOẢN</span>
                </button>
              ) : null}
            </div>
          </div>

          {errorMessage && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition cursor-pointer disabled:opacity-50"
          >
            Hủy Bỏ (Esc)
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={isProcessing}
            className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:translate-y-0.5"
          >
            {isProcessing ? (
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Đang xử lý đơn hàng...</span>
              </div>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-200" />
                <span>XÁC NHẬN THANH TOÁN (Enter)</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
