import { useState, type ReactNode } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  ClipboardClock,
  PackagePlus,
  Plus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { StockAdjustmentModal } from '../../components/supplier/StockAdjustmentModal';
import { SupplierInventoryTable } from '../../components/supplier/SupplierInventoryTable';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import {
  supplierService,
  type AdjustmentReason,
  type StockAdjustment,
} from '../../services/supplierService';
import type { SupplierCatalogItem } from '../../services/supplierPortalService';

export function SupplierInventoryPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const companyId = user.supplierCompanyId || user.storeId;
  const navigate = useNavigate();
  const [products, setProducts] = useState(() =>
    supplierService.getCatalog(user.storeId, companyId),
  );
  const [history, setHistory] = useState<StockAdjustment[]>(() =>
    supplierService.getHistory(user.storeId),
  );
  const [selected, setSelected] = useState<SupplierCatalogItem>();
  const [modal, setModal] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState('');
  const [active] = useState<DashboardTab>('CATALOG');

  const adjust = (
    productId: string,
    quantity: number,
    reason: AdjustmentReason,
    mode: 'absolute' | 'delta',
  ) => {
    try {
      const result = supplierService.adjustStock(
        user.storeId,
        productId,
        quantity,
        reason,
        mode,
        companyId,
      );
      setProducts(result.catalog);
      setHistory(result.history);
      setNotice('Đã cập nhật tồn kho và ghi nhận lý do điều chỉnh.');
      setModal(false);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không thể cập nhật tồn kho.');
    }
  };

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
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
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Kho xưởng · FE-06
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Quản lý & điều chỉnh tồn kho
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Kiểm kê thành phẩm, cập nhật tồn kho và giá sỉ cho cửa hàng.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/supplier/products/new')}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-sm font-bold text-blue-700 hover:bg-blue-50"
            >
              <PackagePlus className="h-4 w-4" />
              Tạo mặt hàng mới
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected(undefined);
                setModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              Điều chỉnh hàng loạt
            </button>
          </div>
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
            {notice}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Mã sản phẩm" value={products.length} icon={<Boxes className="h-5 w-5" />} />
          <Stat
            label="Tổng tồn kho"
            value={products.reduce((total, product) => total + product.availableQuantity, 0).toLocaleString('vi-VN')}
            icon={<ArrowUpRight className="h-5 w-5" />}
          />
          <Stat label="Lượt kiểm kê gần đây" value={history.length} icon={<ClipboardClock className="h-5 w-5" />} />
        </div>

        <SupplierInventoryTable
          products={products}
          onAdjust={(product) => {
            setSelected(product);
            setModal(true);
          }}
          onHistory={() => setShowHistory((visible) => !visible)}
        />

        {showHistory && <AdjustmentHistory history={history} />}
      </div>

      {modal && (
        <StockAdjustmentModal
          products={products}
          initialProduct={selected}
          onClose={() => setModal(false)}
          onSave={adjust}
        />
      )}
    </DashboardShell>
  );
}

function Stat({
  label,
  value,
  icon,
}: {
  label: string;
  value: number | string;
  icon: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">{icon}</span>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <strong className="text-lg text-slate-900">{value}</strong>
      </div>
    </div>
  );
}

function AdjustmentHistory({ history }: { history: StockAdjustment[] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="font-bold text-slate-900">Lịch sử điều chỉnh gần nhất</h2>
      {history.length ? (
        <div className="mt-3 divide-y divide-slate-100">
          {history.map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className={`rounded-lg p-2 ${entry.delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                {entry.delta >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              </span>
              <div className="min-w-48 flex-1">
                <p className="text-sm font-semibold text-slate-800">{entry.productName}</p>
                <p className="text-xs text-slate-500">
                  {entry.reason} · {new Date(entry.createdAt).toLocaleString('vi-VN')}
                </p>
              </div>
              <span className="text-xs text-slate-500">{entry.before} → {entry.after}</span>
              <strong className={entry.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                {entry.delta > 0 ? '+' : ''}{entry.delta}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
          Chưa có lần điều chỉnh nào.
        </p>
      )}
    </section>
  );
}
