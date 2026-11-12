import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { AdjustmentReason } from '../../services/supplierService';
import type { SupplierCatalogItem } from '../../services/supplierPortalService';

interface StockAdjustmentModalProps {
  products: SupplierCatalogItem[];
  initialProduct?: SupplierCatalogItem;
  onClose: () => void;
  onSave: (
    productId: string,
    quantity: number,
    reason: AdjustmentReason,
    mode: 'absolute' | 'delta',
  ) => void;
}

export function StockAdjustmentModal({
  products,
  initialProduct,
  onClose,
  onSave,
}: StockAdjustmentModalProps) {
  const [productId, setProductId] = useState(
    initialProduct?.productId || products[0]?.productId || '',
  );
  const [mode, setMode] = useState<'absolute' | 'delta'>('absolute');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<AdjustmentReason>('Kiểm kê lại');
  const [error, setError] = useState('');
  const product = products.find((item) => item.productId === productId);
  const currentQuantity = product?.availableQuantity ?? 0;
  const quantityValue = Number(quantity || 0);
  const nextQuantity = mode === 'absolute' ? quantityValue : currentQuantity + quantityValue;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = Number(quantity);
    if (!Number.isInteger(value)) {
      setError('Nhập số nguyên hợp lệ.');
      return;
    }
    if (nextQuantity < 0) {
      setError('Tồn kho sau điều chỉnh không được âm.');
      return;
    }
    onSave(productId, value, reason, mode);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-adjustment-title"
        className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="stock-adjustment-title" className="text-lg font-bold text-slate-900">
              Điều chỉnh tồn kho
            </h2>
            <p className="mt-1 text-sm text-slate-500">Ghi nhận thay đổi và lý do kiểm kê.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-700">
            Sản phẩm
            <select
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            >
              {products.map((item) => (
                <option key={item.productId} value={item.productId}>
                  {item.name} · tồn {item.availableQuantity}
                </option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-700">Cách nhập số lượng</legend>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setMode('absolute')}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === 'absolute' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                Tồn kho mới
              </button>
              <button
                type="button"
                onClick={() => setMode('delta')}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === 'delta' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                Số lượng chênh lệch
              </button>
            </div>
          </fieldset>

          <label className="block text-sm font-semibold text-slate-700">
            {mode === 'absolute' ? 'Số lượng tồn mới' : 'Chênh lệch (+/-)'}
            <input
              required
              type="number"
              step="1"
              min={mode === 'absolute' ? 0 : undefined}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder={mode === 'absolute' ? 'Ví dụ: 120' : 'Ví dụ: 20 hoặc -3'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Tồn hiện tại: {currentQuantity} → sau điều chỉnh: {nextQuantity}
            </span>
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Lý do
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value as AdjustmentReason)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            >
              <option>Sản xuất lô mới</option>
              <option>Hao hụt/Hỏng hóc</option>
              <option>Kiểm kê lại</option>
            </select>
          </label>

          {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Hủy
            </button>
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">
              Lưu điều chỉnh
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
