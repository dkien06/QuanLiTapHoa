import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  ClipboardList,
  Factory,
  Truck,
  Wallet,
} from 'lucide-react';
import type { User } from '../../types/auth';
import type { PurchaseOrderRecord } from '../../types/purchaseOrder';
import type { DashboardTab } from '../dashboard/Sidebar';
import { StatCard } from '../dashboard/StatCard';
import { MOCK_MODE } from '../../mock/mockConfig';
import {
  supplierPortalService,
  type SupplierCatalogItem,
} from '../../services/supplierPortalService';

interface SupplierDashboardProps {
  user: User;
  activeMenu: DashboardTab;
  onSelectMenu: (tab: DashboardTab) => void;
}

const money = (value: number) => `${value.toLocaleString('vi-VN')} đ`;
const formatDate = (value: string) =>
  new Date(value).toLocaleString('vi-VN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

const statusStyle: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  SHIPPING: 'bg-violet-100 text-violet-800',
  RECEIVED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-slate-100 text-slate-600',
};

const statusText: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  SHIPPING: 'Đang giao',
  RECEIVED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

export function SupplierDashboard({ user, activeMenu, onSelectMenu }: SupplierDashboardProps) {
  const companyId = user.supplierCompanyId || user.storeId;
  const [catalog, setCatalog] = useState<SupplierCatalogItem[]>(() =>
    MOCK_MODE ? supplierPortalService.getCatalog(user.storeId, companyId) : [],
  );
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>(() =>
    MOCK_MODE ? supplierPortalService.getOrders(user.storeId) : [],
  );
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const pendingOrders = useMemo(
    () => orders.filter((order) => order.status === 'PENDING').length,
    [orders],
  );
  const activeOrders = useMemo(
    () => orders.filter((order) => order.status === 'CONFIRMED' || order.status === 'SHIPPING').length,
    [orders],
  );
  const totalStock = useMemo(
    () => catalog.reduce((sum, item) => sum + item.availableQuantity, 0),
    [catalog],
  );
  const revenue = useMemo(
    () => orders
      .filter((order) => order.status !== 'CANCELLED')
      .reduce((sum, order) => sum + order.totalAmount, 0),
    [orders],
  );

  const runAction = (action: () => void, successMessage: string) => {
    setNotice('');
    setError('');
    try {
      action();
      setNotice(successMessage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể cập nhật dữ liệu.');
    }
  };

  const changeOrderStatus = (orderId: string, status: 'CONFIRMED' | 'SHIPPING') => {
    const successMessage = status === 'CONFIRMED'
      ? 'Đã xác nhận đơn hàng.'
      : 'Đã chuyển đơn sang trạng thái đang giao và trừ kho thành phẩm.';

    runAction(() => {
      setOrders(supplierPortalService.updateOrderStatus(user.storeId, orderId, status, companyId));
      setCatalog(supplierPortalService.getCatalog(user.storeId, companyId));
    }, successMessage);
  };

  const saveCatalog = (
    productId: string,
    changes: Pick<SupplierCatalogItem, 'wholesalePrice' | 'minOrderQuantity' | 'availableQuantity'>,
  ) => {
    const updatedCatalog = supplierPortalService.saveCatalogItem(
      user.storeId,
      productId,
      changes,
      companyId,
    );
    setCatalog(updatedCatalog);
    setNotice('Đã lưu thông tin sản phẩm.');
    setError('');
  };

  if (!MOCK_MODE) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-white p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 text-amber-600" />
          <div>
            <h3 className="font-bold text-slate-900">Dashboard nhà cung ứng chưa nối API</h3>
            <p className="mt-1 text-sm leading-6 text-slate-600">
              Giao diện và quy trình mẫu đã sẵn sàng. Cần bổ sung API cho danh mục nhà cung ứng,
              đơn đặt hàng và lịch sử sản xuất để dùng dữ liệu thật.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const visibleOrders = activeMenu === 'OVERVIEW'
    ? orders
      .filter((order) => order.status !== 'CANCELLED' && order.status !== 'RECEIVED')
      .slice(0, 4)
    : orders;
  const pageTitle = activeMenu === 'OVERVIEW'
    ? `Xin chào, ${user.fullName}`
    : activeMenu === 'SUPPLIER_ORDERS'
      ? 'Đơn hàng cần giao'
      : 'Kho thành phẩm & danh mục sỉ';

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Cổng nhà cung ứng
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{pageTitle}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi đơn từ cửa hàng và lượng hàng sẵn sàng xuất kho.
          </p>
        </div>
        {activeMenu === 'OVERVIEW' && (
          <button
            type="button"
            onClick={() => onSelectMenu('SUPPLIER_ORDERS')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            Mở đơn hàng
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
      </header>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {activeMenu === 'OVERVIEW' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={<ClipboardList className="h-5 w-5" />}
              label="Đơn mới cần xác nhận"
              value={pendingOrders}
              tone="amber"
              onClick={() => onSelectMenu('SUPPLIER_ORDERS')}
            />
            <StatCard
              icon={<Truck className="h-5 w-5" />}
              label="Đơn đang xử lý / giao"
              value={activeOrders}
              tone="blue"
              onClick={() => onSelectMenu('SUPPLIER_ORDERS')}
            />
            <StatCard
              icon={<Boxes className="h-5 w-5" />}
              label="Thành phẩm sẵn có"
              value={`${totalStock.toLocaleString('vi-VN')} sản phẩm`}
              tone="emerald"
              onClick={() => onSelectMenu('CATALOG')}
            />
            <StatCard
              icon={<Wallet className="h-5 w-5" />}
              label="Giá trị đơn không bị hủy"
              value={money(revenue)}
              tone="violet"
              onClick={() => onSelectMenu('SUPPLIER_ORDERS')}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
            <OrderPanel orders={visibleOrders} onStatus={changeOrderStatus} compact />
            <OperationsPanel
              orders={orders}
              pendingOrders={pendingOrders}
              totalStock={totalStock}
              onCreateProduct={() => onSelectMenu('NEW_PRODUCT')}
            />
          </div>
        </>
      )}

      {activeMenu === 'SUPPLIER_ORDERS' && (
        <OrderPanel orders={orders} onStatus={changeOrderStatus} />
      )}

      {activeMenu === 'CATALOG' && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5">
            <h2 className="font-bold text-slate-900">Kho thành phẩm & danh mục sỉ</h2>
            <p className="mt-1 text-sm text-slate-500">
              Cập nhật giá sỉ, số lượng tối thiểu và tồn kho sẵn sàng giao.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {catalog.map((product) => (
              <CatalogRow key={product.productId} product={product} onSave={saveCatalog} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function OperationsPanel({
  orders,
  pendingOrders,
  totalStock,
  onCreateProduct,
}: {
  orders: PurchaseOrderRecord[];
  pendingOrders: number;
  totalStock: number;
  onCreateProduct: () => void;
}) {
  const steps = [
    { label: 'Đơn mới', value: pendingOrders, color: 'bg-amber-500' },
    {
      label: 'Đã xác nhận',
      value: orders.filter((order) => order.status === 'CONFIRMED').length,
      color: 'bg-blue-500',
    },
    {
      label: 'Đang giao',
      value: orders.filter((order) => order.status === 'SHIPPING').length,
      color: 'bg-violet-500',
    },
    { label: 'Sẵn sàng trong kho', value: totalStock, color: 'bg-emerald-500' },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-slate-900">Luồng vận hành</h2>
          <p className="mt-1 text-xs text-slate-500">Từ đơn đặt đến giao hàng</p>
        </div>
        <Factory className="h-5 w-5 text-blue-600" />
      </div>
      <div className="mt-5 space-y-3">
        {steps.map((step) => (
          <div key={step.label} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            <span className={`h-2.5 w-2.5 rounded-full ${step.color}`} />
            <span className="flex-1 text-sm font-medium text-slate-700">{step.label}</span>
            <strong className="text-sm text-slate-900">
              {step.value.toLocaleString('vi-VN')}
            </strong>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onCreateProduct}
        className="mt-4 flex w-full items-center justify-between rounded-xl border border-dashed border-blue-300 p-3 text-left text-sm font-semibold text-blue-700 hover:bg-blue-50"
      >
        <span className="flex items-center gap-2">
          <Factory className="h-4 w-4" />
          Tạo mặt hàng mới & nhập lô đầu
        </span>
        <ArrowRight className="h-4 w-4" />
      </button>
    </section>
  );
}

interface OrderPanelProps {
  orders: PurchaseOrderRecord[];
  onStatus: (id: string, status: 'CONFIRMED' | 'SHIPPING') => void;
  compact?: boolean;
}

function OrderPanel({ orders, onStatus, compact = false }: OrderPanelProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 p-5">
        <div>
          <h2 className="font-bold text-slate-900">
            {compact ? 'Đơn cần xử lý' : 'Đơn đặt từ cửa hàng'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Xác nhận đơn, chuẩn bị hàng và cập nhật giao nhận.
          </p>
        </div>
        <ClipboardList className="h-5 w-5 text-blue-600" />
      </div>

      {orders.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Chưa có đơn hàng cho nhà cung ứng này.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {orders.map((order) => (
            <OrderRow key={order.id} order={order} onStatus={onStatus} />
          ))}
        </div>
      )}
    </section>
  );
}

function OrderRow({
  order,
  onStatus,
}: {
  order: PurchaseOrderRecord;
  onStatus: (id: string, status: 'CONFIRMED' | 'SHIPPING') => void;
}) {
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <article className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-bold text-blue-700">{order.orderCode}</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {order.items.length} mặt hàng · {itemCount} sản phẩm
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatDate(order.createdAt)}{order.note ? ` · ${order.note}` : ''}
          </p>
        </div>
        <div className="text-right">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${statusStyle[order.status]}`}>
            {statusText[order.status]}
          </span>
          <p className="mt-2 font-bold text-slate-900">{money(order.totalAmount)}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {order.items.map((item) => (
          <span key={`${order.id}-${item.barcode}`} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
            {item.name} <strong className="text-slate-800">× {item.quantity}</strong>
          </span>
        ))}
      </div>

      {(order.status === 'PENDING' || order.status === 'CONFIRMED') && (
        <div className="mt-4 flex justify-end">
          {order.status === 'PENDING' ? (
            <button
              type="button"
              onClick={() => onStatus(order.id, 'CONFIRMED')}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              Xác nhận đơn
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onStatus(order.id, 'SHIPPING')}
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700"
            >
              <Truck className="h-4 w-4" />
              Bắt đầu giao hàng
            </button>
          )}
        </div>
      )}
    </article>
  );
}

interface CatalogRowProps {
  product: SupplierCatalogItem;
  onSave: (
    id: string,
    changes: Pick<SupplierCatalogItem, 'wholesalePrice' | 'minOrderQuantity' | 'availableQuantity'>,
  ) => void;
}

function CatalogRow({ product, onSave }: CatalogRowProps) {
  const [price, setPrice] = useState(String(product.wholesalePrice));
  const [minimum, setMinimum] = useState(String(product.minOrderQuantity));
  const [quantity, setQuantity] = useState(String(product.availableQuantity));

  return (
    <div className="grid gap-3 p-4 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(100px,.6fr))_auto] md:items-center">
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{product.name}</p>
        <p className="mt-1 text-xs text-slate-500">
          {product.categoryName} · {product.barcode}
        </p>
      </div>
      <label className="text-[11px] font-semibold text-slate-500">
        Giá sỉ
        <input
          min="0"
          type="number"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
        />
      </label>
      <label className="text-[11px] font-semibold text-slate-500">
        Tối thiểu đặt
        <input
          min="1"
          type="number"
          value={minimum}
          onChange={(event) => setMinimum(event.target.value)}
          className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
        />
      </label>
      <label className="text-[11px] font-semibold text-slate-500">
        Tồn sẵn
        <input
          min="0"
          type="number"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
        />
      </label>
      <button
        type="button"
        onClick={() => onSave(product.productId, {
          wholesalePrice: Number(price),
          minOrderQuantity: Number(minimum),
          availableQuantity: Number(quantity),
        })}
        className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"
      >
        Lưu
      </button>
    </div>
  );
}
