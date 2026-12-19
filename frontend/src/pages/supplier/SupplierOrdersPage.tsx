import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock3, PackageCheck, Truck, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { OrderStatusSwitch } from '../../components/orders/OrderStatusSwitch';
import { ORDER_TRACKING_STATUSES } from '../../components/orders/orderStatusConstants';
import { PurchaseOrderCard } from '../../components/orders/PurchaseOrderCard';
import { RejectOrderModal } from '../../components/supplier/RejectOrderModal';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { supplierService } from '../../services/supplierService';
import { purchaseOrderService } from '../../services/purchaseOrderService';
import { getApiErrorMessage } from '../../services/api';
import { MOCK_MODE } from '../../mock/mockConfig';
import type { PurchaseOrderRecord, PurchaseOrderStatus } from '../../types/purchaseOrder';

export function SupplierOrdersPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const isStaff = user.role === 'STAFF';
  const companyId = user.supplierCompanyId || user.storeId;
  const navigate = useNavigate();
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<PurchaseOrderStatus>(
    isStaff ? 'CONFIRMED' : 'PENDING',
  );
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [reject, setReject] = useState<PurchaseOrderRecord>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [active] = useState<DashboardTab>('SUPPLIER_ORDERS');

  const allowedStatuses: PurchaseOrderStatus[] | undefined = isStaff
    ? ['CONFIRMED', 'SHIPPING']
    : undefined;

  const storeId = user.storeId;
  const loadOrders = async () => {
    try {
      setError('');
      const all = MOCK_MODE ? supplierService.getOrders(storeId) : await purchaseOrderService.listApiOrders();
      setOrders(all);
    } catch (reason) {
      setError(getApiErrorMessage(reason, 'Không thể tải đơn hàng.'));
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (MOCK_MODE ? Promise.resolve(supplierService.getOrders(storeId)) : purchaseOrderService.listApiOrders())
      .then((all) => {
        if (!cancelled) {
          setOrders(all);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(getApiErrorMessage(reason, 'Không thể tải đơn hàng.'));
        }
      });
    return () => { cancelled = true; };
  }, [storeId]);

  const update = async (
    orderId: string,
    status: 'CONFIRMED' | 'SHIPPING' | 'CANCELLED',
    reason?: string,
  ) => {
    setUpdatingOrderId(orderId);
    try {
      setError('');
      if (MOCK_MODE) {
        setOrders(supplierService.updateStatus(user.storeId, orderId, status, reason, companyId));
      } else {
        await purchaseOrderService.updateApiOrderStatus(orderId, status, reason);
        await loadOrders();
      }
      setNotice(
        status === 'CONFIRMED'
          ? 'Đã xác nhận đơn hàng.'
          : status === 'SHIPPING'
            ? 'Đơn hàng đang được giao.'
            : 'Đã từ chối đơn và lưu lý do.',
      );
      setReject(undefined);
    } catch (reason) {
      setError(getApiErrorMessage(reason, 'Không thể cập nhật đơn.'));
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const visibleOrders = orders.filter((order) => order.status === selectedStatus);
  const totalOrders = visibleOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedOrders = visibleOrders.slice(startIndex, startIndex + pageSize);
  const selectedLabel = ORDER_TRACKING_STATUSES.find((item) => item.status === selectedStatus)?.label;

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'CATALOG') navigate('/supplier/inventory');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else if (tab === 'SUPPLIER_PRODUCTION') navigate('/supplier/production');
    else if (tab === 'STAFF') navigate('/staff');
    else if (tab === 'SETTINGS') navigate('/settings');
    else if (tab === 'OVERVIEW') navigate('/dashboard');
  };

  return (
    <DashboardShell
      user={user}
      activeMenu={active}
      onSelectMenu={selectMenu}
      onLogout={() => {
        authService.logout();
        navigate('/login');
      }}
    >
      <div className="space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Điều phối đơn B2B
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {isStaff ? 'Chuẩn bị & giao đơn hàng' : 'Đơn đặt hàng & vận chuyển'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isStaff
              ? 'Chuẩn bị hàng cho các đơn đã được chủ xưởng duyệt và chuyển sang trạng thái đang giao.'
              : 'Duyệt đơn, chuẩn bị hàng và theo dõi tiến độ giao đến tiệm.'}
          </p>
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <OrderStatusSwitch
          orders={orders}
          selectedStatus={selectedStatus}
          onSelect={(status) => {
            setSelectedStatus(status);
            setPage(1);
          }}
          allowedStatuses={allowedStatuses}
        />

        <section aria-label={`Đơn ${selectedLabel}`} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <Clock3 className="h-5 w-5 text-slate-500" />
            <h2 className="font-bold text-slate-900">{selectedLabel}</h2>
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-600">
              {visibleOrders.length}
            </span>
          </div>

          {paginatedOrders.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {paginatedOrders.map((order) => (
                <PurchaseOrderCard
                  key={order.id}
                  order={order}
                  counterpartyName={order.retailerName || 'Tiệm tạp hóa'}
                  counterpartyDetail={
                    order.retailerPhone
                      ? `☎ ${order.retailerPhone}`
                      : MOCK_MODE
                        ? `☎ ${supplierService.getRetailerPhone(order.id)}`
                        : 'Chưa cập nhật SĐT'
                  }
                  actions={
                    !isStaff && order.status === 'PENDING' ? (
                      <>
                        <button
                          type="button"
                          disabled={updatingOrderId === order.id}
                          onClick={() => update(order.id, 'CONFIRMED')}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Check className="h-4 w-4" />
                          Xác nhận đơn
                        </button>
                        <button
                          type="button"
                          disabled={updatingOrderId === order.id}
                          onClick={() => setReject(order)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <X className="h-4 w-4" />
                          Hủy đơn
                        </button>
                      </>
                    ) : order.status === 'CONFIRMED' ? (
                      <button
                        type="button"
                        disabled={updatingOrderId === order.id}
                        onClick={() => update(order.id, 'SHIPPING')}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Truck className="h-4 w-4" />
                        Lấy hàng &amp; Giao hàng
                      </button>
                    ) : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Không có đơn ở trạng thái này.
            </p>
          )}
          {totalOrders > 0 && (
            <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600 sm:flex-row">
              <span>
                Hiển thị <strong className="font-mono text-slate-900">{startIndex + 1} - {Math.min(startIndex + pageSize, totalOrders)}</strong> trong tổng số <strong className="font-mono text-slate-900">{totalOrders}</strong> đơn hàng
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Trước
                </button>
                <span className="px-2 font-mono font-semibold text-slate-800">
                  Trang {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <PackageCheck className="h-4 w-4" />
          Tồn kho được kiểm tra trước khi xác nhận đơn.
        </div>
      </div>

      {reject && (
        <RejectOrderModal
          orderCode={reject.orderCode}
          isSubmitting={Boolean(updatingOrderId)}
          onClose={() => setReject(undefined)}
          onConfirm={(reason) => update(reject.id, 'CANCELLED', reason)}
        />
      )}
    </DashboardShell>
  );
}
