import type { PurchaseOrderRecord, PurchaseOrderStatus } from '../../types/purchaseOrder';

export const ORDER_TRACKING_STATUSES: {
  status: PurchaseOrderStatus;
  label: string;
  tone: 'amber' | 'blue' | 'violet' | 'emerald' | 'rose';
}[] = [
  { status: 'PENDING', label: 'Cần xác nhận', tone: 'amber' },
  { status: 'CONFIRMED', label: 'Cần lấy hàng', tone: 'blue' },
  { status: 'SHIPPING', label: 'Đang giao hàng', tone: 'violet' },
  { status: 'RECEIVED', label: 'Đã giao thành công', tone: 'emerald' },
  { status: 'CANCELLED', label: 'Đã hủy', tone: 'rose' },
];

const selectedTone: Record<(typeof ORDER_TRACKING_STATUSES)[number]['tone'], string> = {
  amber: 'bg-amber-100 text-amber-800',
  blue: 'bg-blue-100 text-blue-800',
  violet: 'bg-violet-100 text-violet-800',
  emerald: 'bg-emerald-100 text-emerald-800',
  rose: 'bg-rose-100 text-rose-800',
};

interface OrderStatusSwitchProps {
  orders: PurchaseOrderRecord[];
  selectedStatus: PurchaseOrderStatus;
  onSelect: (status: PurchaseOrderStatus) => void;
  allowedStatuses?: PurchaseOrderStatus[];
}

export function OrderStatusSwitch({
  orders,
  selectedStatus,
  onSelect,
  allowedStatuses,
}: OrderStatusSwitchProps) {
  const visibleStatuses = allowedStatuses?.length
    ? ORDER_TRACKING_STATUSES.filter((item) => allowedStatuses.includes(item.status))
    : ORDER_TRACKING_STATUSES;
  const gridColsClass =
    visibleStatuses.length <= 2
      ? 'grid-cols-2 sm:grid-cols-2'
      : visibleStatuses.length === 5
        ? 'grid-cols-2 sm:grid-cols-5'
        : 'grid-cols-2 sm:grid-cols-4';

  return (
    <div
      role="tablist"
      aria-label="Lọc đơn theo trạng thái"
      className={`grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2 ${gridColsClass}`}
    >
      {visibleStatuses.map((item) => {
        const count = orders.filter((order) => order.status === item.status).length;
        const isSelected = selectedStatus === item.status;

        return (
          <button
            key={item.status}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelect(item.status)}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${isSelected ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-500 hover:bg-white/70 hover:text-slate-800'}`}
          >
            <span>{item.label}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] ${isSelected ? selectedTone[item.tone] : 'bg-slate-200 text-slate-600'}`}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
