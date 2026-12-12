import React, { useCallback, useEffect, useState } from 'react';
import type { Product } from '../../types/pos';
import { useCameraBarcodeScanner } from '../../hooks/useCameraBarcodeScanner';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Loader2,
  RefreshCw,
  Repeat,
  ScanLine,
  X,
} from 'lucide-react';

export interface CameraScanOutcome {
  status: 'success' | 'error';
  barcode: string;
  message: string;
  product?: Product;
}

interface CameraBarcodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeScanned: (barcode: string) => Promise<CameraScanOutcome>;
}

export const CameraBarcodeModal: React.FC<CameraBarcodeModalProps> = ({
  isOpen,
  onClose,
  onBarcodeScanned,
}) => {
  const [continuousMode, setContinuousMode] = useState(true);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<CameraScanOutcome | null>(null);
  const [scanCount, setScanCount] = useState(0);

  const handleCloseRef = React.useRef<() => void>(() => {});

  const handleDetected = useCallback(
    async (barcode: string) => {
      setIsLookingUp(true);
      try {
        const outcome = await onBarcodeScanned(barcode);
        setLastOutcome(outcome);
        if (outcome.status === 'success') {
          setScanCount((prev) => prev + 1);
          if (!continuousMode) {
            handleCloseRef.current();
          }
        }
      } finally {
        setIsLookingUp(false);
      }
    },
    [continuousMode, onBarcodeScanned]
  );

  const {
    videoRef,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    isStarting,
    isScanning,
    errorMessage,
    torchSupported,
    torchEnabled,
    toggleTorch,
    retry,
    stopScanner,
  } = useCameraBarcodeScanner({
    active: isOpen,
    onDetected: handleDetected,
  });

  const handleClose = useCallback(() => {
    stopScanner();
    onClose();
  }, [stopScanner, onClose]);

  useEffect(() => {
    handleCloseRef.current = handleClose;
  }, [handleClose]);

  // Hỗ trợ nhấn Esc để đóng modal camera an toàn
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quét mã vạch bằng camera"
    >
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">
                Quét Mã Vạch Bằng Camera
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Đưa mã vạch sản phẩm vào giữa khung ngắm (EAN-13, Code 128, QR...)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {scanCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold tabular-nums">
                +{scanCount} món
              </span>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              title="Đóng Camera (Esc)"
              aria-label="Đóng Camera"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-slate-950 aspect-video w-full overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="w-full h-full object-cover"
          />

          {/* Khung ngắm căn giữa khi camera đang hoạt động */}
          {!errorMessage && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-3/4 max-w-sm h-40 sm:h-44 rounded-xl border-2 border-white/60 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]">
                {/* 4 góc khung ngắm */}
                <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-4 border-l-4 border-blue-400 rounded-tl-lg" />
                <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-4 border-r-4 border-blue-400 rounded-tr-lg" />
                <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-4 border-l-4 border-blue-400 rounded-bl-lg" />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-4 border-r-4 border-blue-400 rounded-br-lg" />

                {/* Đường quét */}
                {isScanning && (
                  <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-0.5 bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.95)] animate-pulse" />
                )}
              </div>
            </div>
          )}

          {/* Badge trạng thái góc trên trái */}
          {!errorMessage && (
            <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/80 text-white text-[11px] font-medium border border-white/15 backdrop-blur-xs">
              {isStarting || isLookingUp ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                  <span>{isStarting ? 'Đang mở camera...' : 'Đang tra cứu sản phẩm...'}</span>
                </>
              ) : (
                <>
                  <ScanLine className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Đang quét mã vạch</span>
                </>
              )}
            </div>
          )}

          {/* Nút đèn Flash (nếu thiết bị hỗ trợ) */}
          {torchSupported && !errorMessage && (
            <button
              type="button"
              onClick={() => {
                void toggleTorch();
              }}
              className={`absolute top-3 right-3 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
                torchEnabled
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-900/80 text-white border-white/15 hover:bg-slate-800'
              }`}
              title={torchEnabled ? 'Tắt đèn flash' : 'Bật đèn flash'}
            >
              {torchEnabled ? (
                <FlashlightOff className="w-3.5 h-3.5" />
              ) : (
                <Flashlight className="w-3.5 h-3.5" />
              )}
              <span>{torchEnabled ? 'Tắt đèn' : 'Đèn flash'}</span>
            </button>
          )}

          {/* Overlay lỗi camera */}
          {errorMessage && (
            <div className="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <div className="p-3 rounded-full bg-red-500/15 border border-red-400/30 text-red-400">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-white max-w-md leading-relaxed">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          )}
        </div>

        {/* Thanh tùy chọn camera & chế độ quét */}
        <div className="p-4 space-y-3 bg-slate-50 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Chọn thiết bị camera (luôn hiện khi phát hiện camera để dễ kiểm tra / đổi nguồn) */}
            {devices.length >= 1 ? (
              <label className="flex items-center gap-2 text-xs text-slate-700 min-w-0 flex-1">
                <span className="font-semibold shrink-0">Camera:</span>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {devices.map((device, index) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label || `Camera ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="text-xs text-slate-500">
                Chống quét trùng tự động sau mỗi 1.8 giây
              </span>
            )}

            {/* Bật/tắt chế độ quét liên tục */}
            <button
              type="button"
              onClick={() => setContinuousMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                continuousMode
                  ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Chuyển giữa Quét liên tục và Quét 1 lần rồi đóng"
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>{continuousMode ? 'Quét liên tục' : 'Quét 1 lần rồi đóng'}</span>
            </button>
          </div>

          {/* Kết quả quét gần nhất */}
          {lastOutcome ? (
            <div
              className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                lastOutcome.status === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-red-50 border-red-200 text-red-950'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {lastOutcome.status === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {lastOutcome.product ? lastOutcome.product.name : lastOutcome.message}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] opacity-85">
                    <span className="font-mono px-1.5 py-0.5 rounded bg-white/70 border border-current/15">
                      {lastOutcome.barcode}
                    </span>
                    {lastOutcome.product && (
                      <span>{lastOutcome.message}</span>
                    )}
                  </div>
                </div>
              </div>

              {lastOutcome.product && (
                <span className="text-xs font-bold font-mono tabular-nums text-emerald-700 shrink-0">
                  {lastOutcome.product.price.toLocaleString('vi-VN')} đ
                </span>
              )}
            </div>
          ) : (
            <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-500 text-center">
              Chưa có mã nào được quét. Hãy đưa mã vạch vào giữa khung ngắm.
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-500">
              Nhấn <kbd className="keycap">Esc</kbd> hoặc <kbd className="keycap">F4</kbd> để đóng nhanh
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
            >
              Đóng Camera
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
