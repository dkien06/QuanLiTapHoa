import type { ReactNode } from 'react';
import type { PurchaseOrderRecord, PurchaseOrderStatus } from '../../types/purchaseOrder';

const statusPresentation: Record<PurchaseOrderStatus, { label: string; classes: string }> = {
  PENDING: { label: 'Cần xác nhận', classes: 'bg-amber-50 text-amber-800 ring-amber-200' },
  CONFIRMED: { label: 'Cần lấy hàng', classes: 'bg-blue-50 text-blue-800 ring-blue-200' },
  SHIPPING: { label: 'Đang giao hàng', classes: 'bg-violet-50 text-violet-800 ring-violet-200' },
  RECEIVED: { label: 'Đã giao thành công', classes: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  CANCELLED: { label: 'Đã hủy', classes: 'bg-slate-100 text-slate-700 ring-slate-200' },
};

interface PurchaseOrderCardProps {
  order: PurchaseOrderRecord;
  counterpartyName: string;
  counterpartyDetail?: string;
  displayAmount?: number;
  actions?: ReactNode;
}

export function PurchaseOrderCard({
  order,
  counterpartyName,
  counterpartyDetail,
  displayAmount = order.totalAmount,
  actions,
}: PurchaseOrderCardProps) {
  const status = statusPresentation[order.status];

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
              {order.orderCode}
            </span>
            <p className="truncate text-sm font-bold text-slate-900">{counterpartyName}</p>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {counterpartyDetail ? `${counterpartyDetail} · ` : ''}
            {new Date(order.createdAt).toLocaleString('vi-VN')}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${status.classes}`}>
            {status.label}
          </span>
          <p className="mt-2 text-sm font-bold text-slate-900">
            {displayAmount.toLocaleString('vi-VN')} đ
          </p>
        </div>
      </div>

      <div className="my-3 space-y-2 border-y border-slate-100 py-3">
        {order.items.map((item) => (
          <div key={`${order.id}-${item.barcode}`} className="flex justify-between gap-3 text-xs">
            <span className="min-w-0 truncate text-slate-700">{item.name}</span>
            <strong className="shrink-0 text-slate-800">
              × {item.quantity} {item.unit}
            </strong>
          </div>
        ))}
      </div>

      {order.note && (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Ghi chú: {order.note}
        </p>
      )}
      {order.cancellationReason && (
        <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          Lý do hủy: {order.cancellationReason}
        </p>
      )}
      {actions && <div className="flex flex-col gap-2 sm:flex-row">{actions}</div>}
    </article>
  );
}
