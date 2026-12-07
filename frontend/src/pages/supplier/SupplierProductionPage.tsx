import { useEffect, useState, type FormEvent } from 'react';
import { Factory, PackageCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { inventoryService, type SupplierProductionBatch } from '../../services/inventoryService';
import type { SupplierCatalogItem } from '../../services/supplierPortalService';

export function SupplierProductionPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const navigate = useNavigate();
  const [products, setProducts] = useState<SupplierCatalogItem[]>([]);
  const [batches, setBatches] = useState<SupplierProductionBatch[]>([]);
  const [productId, setProductId] = useState('');
  const [mode, setMode] = useState<'absolute' | 'delta'>('delta');
  const [quantity, setQuantity] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [active] = useState<DashboardTab>('SUPPLIER_PRODUCTION');

  const loadProducts = async () => {
    setLoading(true);
    try {
      const data = await inventoryService.getSupplierInventory();
      setProducts(data.products);
      setProductId((current) => current || data.products[0]?.productId || '');
      setBatches(await inventoryService.getSupplierProductionBatches());
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tải danh sách sản phẩm.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadProducts(); }, []);

  const selectedProduct = products.find((product) => product.productId === productId);
  const parsedQuantity = Number(quantity);
  const nextQuantity = mode === 'absolute'
    ? parsedQuantity
    : (selectedProduct?.availableQuantity ?? 0) + parsedQuantity;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!Number.isInteger(parsedQuantity)) {
      setError('Nhập số lượng là số nguyên.');
      return;
    }
    if (nextQuantity < 0) {
      setError('Tồn kho sau điều chỉnh không được âm.');
      return;
    }
    setSaving(true);
    try {
      if (mode === 'delta' && parsedQuantity > 0) {
        await inventoryService.recordSupplierProduction(productId, parsedQuantity);
      } else {
        await inventoryService.adjustSupplierStock(productId, parsedQuantity, mode);
      }
      await loadProducts();
      setQuantity('');
      setMessage(mode === 'delta' && parsedQuantity > 0 ? 'Đã ghi nhận lô sản xuất và cập nhật tồn kho.' : 'Đã cập nhật tồn kho thành phẩm.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể cập nhật tồn kho.');
    } finally {
      setSaving(false);
    }
  };

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'CATALOG') navigate('/supplier/inventory');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'OVERVIEW') navigate('/dashboard');
  };

  return (
    <DashboardShell
      user={user}
      activeMenu={active}
      onSelectMenu={selectMenu}
      onLogout={() => { authService.logout(); navigate('/login'); }}
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Sản xuất · FE-06</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Sản xuất & điều chỉnh tồn kho</h1>
          <p className="mt-1 text-sm text-slate-500">Ghi nhận thành phẩm mới hoặc cập nhật số lượng kiểm kê tại xưởng.</p>
        </header>

        {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}

        <form onSubmit={(event) => void save(event)} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700"><Factory className="h-5 w-5" /></span>
            <div><h2 className="font-bold text-slate-900">Cập nhật thành phẩm</h2><p className="mt-1 text-xs text-slate-500">Chọn sản phẩm và nhập số lượng hoàn thành hoặc chênh lệch kiểm kê.</p></div>
          </div>

          <label className="block text-sm font-semibold text-slate-700">
            Sản phẩm
            <select required disabled={loading || !products.length} value={productId} onChange={(event) => setProductId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
              {products.map((product) => <option key={product.productId} value={product.productId}>{product.name} · tồn {product.availableQuantity}</option>)}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => setMode('delta')} className={`rounded-xl border p-4 text-left ${mode === 'delta' ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
              <span className="block text-sm font-bold text-slate-800">Cộng/trừ số lượng</span>
              <span className="mt-1 block text-xs text-slate-500">Ghi nhận lô sản xuất mới hoặc hao hụt.</span>
            </button>
            <button type="button" onClick={() => setMode('absolute')} className={`rounded-xl border p-4 text-left ${mode === 'absolute' ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
              <span className="block text-sm font-bold text-slate-800">Đặt tồn kho mới</span>
              <span className="mt-1 block text-xs text-slate-500">Dùng khi kiểm kê và thay số tồn hiện tại.</span>
            </button>
          </div>

          <label className="block text-sm font-semibold text-slate-700">
            {mode === 'absolute' ? 'Tồn kho sau kiểm kê' : 'Số lượng chênh lệch (+/-)'}
            <input required type="number" step="1" min={mode === 'absolute' ? 0 : undefined} value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder={mode === 'absolute' ? 'Ví dụ: 120' : 'Ví dụ: 120 hoặc -3'} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
            <span className="mt-1 block text-xs font-normal text-slate-500">Tồn hiện tại: {selectedProduct?.availableQuantity ?? 0} → sau cập nhật: {quantity ? nextQuantity : (selectedProduct?.availableQuantity ?? 0)} sản phẩm</span>
          </label>

          {!loading && !products.length && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Chưa có mặt hàng trong kho. Hãy tạo sản phẩm trước khi ghi nhận sản xuất.</p>}

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button disabled={saving || loading || !products.length} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"><PackageCheck className="h-4 w-4" />{saving ? 'Đang lưu…' : 'Lưu tồn kho'}</button>
          </div>
        </form>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="font-bold text-slate-900">Lịch sử lô sản xuất</h2>
            <p className="mt-1 text-xs text-slate-500">Các lần ghi nhận sản xuất được lưu riêng với thao tác kiểm kê tồn kho.</p>
          </div>
          {batches.length ? <div className="divide-y divide-slate-100">
            {batches.map((batch) => <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 sm:px-6">
              <div><p className="text-sm font-semibold text-slate-800">{batch.product_name}</p><p className="mt-1 text-xs text-slate-500">{new Date(batch.produced_at).toLocaleString('vi-VN')}</p></div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">+{batch.quantity.toLocaleString('vi-VN')} sản phẩm</span>
            </div>)}
          </div> : <p className="px-5 py-8 text-center text-sm text-slate-500">Chưa có lô sản xuất nào được ghi nhận.</p>}
        </section>
      </div>
    </DashboardShell>
  );
}
