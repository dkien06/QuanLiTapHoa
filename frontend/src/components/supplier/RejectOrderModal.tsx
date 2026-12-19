import { useState } from 'react';
import { X } from 'lucide-react';

interface RejectOrderModalProps {
  orderCode: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function RejectOrderModal({
  orderCode,
  isSubmitting = false,
  onClose,
  onConfirm,
}: RejectOrderModalProps) {
  const [reason, setReason] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="reject-order-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex justify-between">
          <div>
            <h2 id="reject-order-title" className="font-bold text-slate-900">
              Hủy đơn hàng
            </h2>
            <p className="mt-1 text-sm text-slate-500">Đơn {orderCode}</p>
          </div>
          <button type="button" disabled={isSubmitting} onClick={onClose} aria-label="Đóng" className="disabled:opacity-40">
            <X className="h-5 w-5" />
          </button>
        </div>

        <label className="mt-5 block text-sm font-semibold">
          Lý do từ chối
          <textarea
            autoFocus
            required
            minLength={5}
            maxLength={1000}
            disabled={isSubmitting}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={4}
            placeholder="Ví dụ: Không đủ nguyên liệu sản xuất..."
            className="mt-1.5 w-full rounded-lg border border-slate-300 p-3 text-sm disabled:bg-slate-50"
          />
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50"
          >
            Quay lại
          </button>
          <button
            type="button"
            disabled={isSubmitting || reason.trim().length < 5}
            onClick={() => onConfirm(reason.trim())}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {isSubmitting ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
          </button>
        </div>
      </section>
    </div>
  );
}
