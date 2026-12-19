import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { MOCK_DEFAULT_USER, MOCK_MODE } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { supplierProductService, type ProductCategoryOption } from '../../services/supplierProductService';
import { inventoryService, type SupplierProductionBatch } from '../../services/inventoryService';
import type { SupplierCatalogItem } from '../../services/supplierPortalService';

const initialForm = {
  barcode: '',
  name: '',
  systemCategoryId: '',
  storeCategoryId: '',
  productionCost: '',
  wholesalePrice: '',
  description: '',
  firstBatchQuantity: '',
};

const inputClass =
  'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

const fieldLabels: Record<string, string> = {
  barcode: 'Mã vạch',
  name: 'Tên sản phẩm',
  system_category_id: 'Danh mục hệ thống',
  store_category_id: 'Danh mục riêng của Supplier',
  production_cost: 'Giá sản xuất',
  wholesale_price: 'Giá sỉ',
  first_batch_quantity: 'Số lượng lô đầu',
  image: 'Ảnh sản phẩm',
};

function getSubmitErrorMessage(reason: unknown): string {
  if (typeof reason === 'object' && reason !== null && 'response' in reason) {
    const response = (reason as { response?: { data?: { detail?: unknown } } }).response;
    const detail = response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail.map((item: unknown) => {
        if (typeof item !== 'object' || item === null) return String(item);
        const validation = item as { loc?: unknown[]; msg?: unknown };
        const lastLocation = validation.loc?.at(-1);
        const label = typeof lastLocation === 'string'
          ? fieldLabels[lastLocation] || lastLocation
          : 'Dữ liệu';
        const message = typeof validation.msg === 'string' ? validation.msg : 'không hợp lệ';
        return `${label}: ${message}`;
      }).join(' ');
    }
  }
  return reason instanceof Error ? reason.message : 'Không thể tạo sản phẩm.';
}

export function SupplierNewProductPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const isStaff = user.role === 'STAFF';
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const productionMode = isStaff || searchParams.get('mode') === 'production';
  const [form, setForm] = useState(initialForm);
  const [image, setImage] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [systemCategories, setSystemCategories] = useState<ProductCategoryOption[]>([]);
  const [supplierCategories, setSupplierCategories] = useState<ProductCategoryOption[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(!isStaff);
  const active: DashboardTab = productionMode ? 'SUPPLIER_PRODUCTION' : 'NEW_PRODUCT';

  const updateField = (field: keyof typeof initialForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  useEffect(() => {
    if (isStaff) return;
    supplierProductService.getCategoryOptions()
      .then((options) => {
        setSystemCategories(options.system);
        setSupplierCategories(options.supplier);
      })
      .catch((reason: unknown) => setError(getSubmitErrorMessage(reason)))
      .finally(() => setLoadingCategories(false));
  }, [isStaff]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (MOCK_MODE) {
      setError('Tạo sản phẩm kèm ảnh cần kết nối backend. Hãy tắt MOCK_MODE và đăng nhập bằng tài khoản thật.');
      return;
    }
    if (!form.systemCategoryId || !form.storeCategoryId) {
      setError('Hãy chọn danh mục hệ thống và danh mục riêng của Supplier.');
      return;
    }

    setSubmitting(true);
    try {
      const quantity = Number(form.firstBatchQuantity);
      const result = await supplierProductService.create({
        barcode: form.barcode,
        name: form.name,
        systemCategoryId: form.systemCategoryId,
        storeCategoryId: form.storeCategoryId,
        productionCost: Number(form.productionCost),
        wholesalePrice: Number(form.wholesalePrice),
        description: form.description.trim() || undefined,
        firstBatchQuantity: quantity,
        image,
      });

      const formattedQuantity = quantity.toLocaleString('vi-VN');
      setSuccess(
        result.reusedExistingProduct
          ? `Mã vạch đã có trong hệ thống. Đã dùng sản phẩm “${result.name}” và cộng thêm ${formattedQuantity} sản phẩm vào tồn kho xưởng.`
          : `Đã tạo sản phẩm “${result.name}” và nhập lô đầu ${formattedQuantity} sản phẩm vào kho thành phẩm.`,
      );
      setForm(initialForm);
      setImage(null);
      setFileInputKey((k) => k + 1);
    } catch (reason) {
      setError(getSubmitErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'CATALOG') navigate('/supplier/inventory');
    else if (tab === 'STAFF') navigate('/staff');
    else if (tab === 'SETTINGS') navigate('/settings');
    else if (tab === 'NEW_PRODUCT' && !isStaff) {
      setError('');
      setSuccess('');
      setSearchParams({});
    } else if (tab === 'SUPPLIER_PRODUCTION') {
      setError('');
      setSuccess('');
      setSearchParams({ mode: 'production' });
    }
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
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
              Danh mục nhà cung ứng · Kho xưởng
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {productionMode ? 'Sản xuất lô mới' : 'Tạo mặt hàng mới'}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {productionMode ? 'Tìm mặt hàng đã có theo tên hoặc mã vạch rồi ghi nhận số lượng lô mới vào kho.' : 'Thông tin sản phẩm được lưu trong danh mục công ty; số lượng lô đầu được ghi nhận tại xưởng đang đăng nhập.'}
            </p>
          </div>
          {!isStaff && (
            <button
              type="button"
              onClick={() => navigate('/supplier/inventory')}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Quay lại kho
            </button>
          )}
        </div>

        {!isStaff && (
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
            <button type="button" onClick={() => setSearchParams({})} aria-pressed={!productionMode} className={`rounded-lg px-4 py-2.5 text-sm font-bold ${!productionMode ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              Tạo mặt hàng mới
            </button>
            <button type="button" onClick={() => setSearchParams({ mode: 'production' })} aria-pressed={productionMode} className={`rounded-lg px-4 py-2.5 text-sm font-bold ${productionMode ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              Sản xuất lô mới
            </button>
          </div>
        )}

        {success && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {success}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {productionMode ? (
          <ProductionBatchForm
            onError={setError}
            onSuccess={setSuccess}
          />
        ) : <form
          onSubmit={submit}
          className="mx-auto w-full max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <section>
            <div className="mb-4">
              <h2 className="font-bold text-slate-900">Thông tin sản phẩm</h2>
              <p className="mt-1 text-xs text-slate-500">
                Mã vạch được dùng để nhận diện sản phẩm duy nhất trên toàn hệ thống.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Mã vạch / GTIN" required>
                <input
                  required
                  value={form.barcode}
                  onChange={(event) => updateField('barcode', event.target.value)}
                  placeholder="Ví dụ: 8934567890123"
                  className={inputClass}
                />
              </Field>
              <Field label="Tên sản phẩm" required>
                <input
                  required
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  placeholder="Ví dụ: Mì A vị bò cay 75g"
                  className={inputClass}
                />
              </Field>
              <Field label="Danh mục hệ thống" required>
                <select required value={form.systemCategoryId} onChange={(event) => updateField('systemCategoryId', event.target.value)} className={inputClass} disabled={loadingCategories}>
                  <option value="">{loadingCategories ? 'Đang tải danh mục…' : 'Chọn danh mục hệ thống'}</option>
                  {systemCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                <span className="mt-1 block text-xs font-normal text-slate-500">Danh mục chung được dùng để phân loại sản phẩm trên toàn hệ thống.</span>
              </Field>
              <Field label="Danh mục riêng của Supplier" required>
                <select required value={form.storeCategoryId} onChange={(event) => updateField('storeCategoryId', event.target.value)} className={inputClass} disabled={loadingCategories}>
                  <option value="">{loadingCategories ? 'Đang tải danh mục…' : 'Chọn danh mục của xưởng'}</option>
                  {supplierCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                {!loadingCategories && supplierCategories.length === 0 && <span className="mt-1 block text-xs font-normal text-amber-700">Xưởng chưa có danh mục. Hãy tạo danh mục trong trang Quản lý kho trước.</span>}
                <span className="mt-1 block text-xs font-normal text-slate-500">Danh mục này chỉ dùng để sắp xếp sản phẩm trong kho xưởng của bạn.</span>
              </Field>
              <Field label="Giá sản xuất (₫)" required>
                <input required min="0" type="number" step="1" value={form.productionCost} onChange={(event) => updateField('productionCost', event.target.value)} placeholder="Ví dụ: 12.000" className={inputClass} />
              </Field>
              <Field label="Giá sỉ (₫)" required>
                <input
                  required
                  min="0"
                  type="number"
                  step="1"
                  value={form.wholesalePrice}
                  onChange={(event) => updateField('wholesalePrice', event.target.value)}
                  placeholder="3600"
                  className={inputClass}
                />
              </Field>
              <Field label="Ảnh sản phẩm">
                <input
                  key={fileInputKey}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    if (!selected) {
                      setImage(null);
                      return;
                    }
                    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
                    if (!allowedTypes.has(selected.type)) {
                      setError('Chỉ hỗ trợ ảnh định dạng JPEG, PNG, WEBP hoặc GIF.');
                      setImage(null);
                      setFileInputKey((k) => k + 1);
                      return;
                    }
                    if (selected.size > 5 * 1024 * 1024) {
                      setError('Kích thước ảnh không được vượt quá 5 MB.');
                      setImage(null);
                      setFileInputKey((k) => k + 1);
                      return;
                    }
                    setError('');
                    setImage(selected);
                  }}
                  className={inputClass}
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  JPEG, PNG, WEBP hoặc GIF; tối đa 5 MB. {image ? `Đã chọn: ${image.name}` : ''}
                </span>
              </Field>
              <Field label="Mô tả" className="sm:col-span-2">
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(event) => updateField('description', event.target.value)}
                  placeholder="Khối lượng, hương vị, quy cách đóng gói..."
                  className={inputClass}
                />
              </Field>
            </div>
          </section>

          <section className="border-t border-slate-100 pt-5">
            <div className="mb-4">
              <h2 className="font-bold text-slate-900">Lô sản xuất đầu tiên</h2>
              <p className="mt-1 text-xs text-slate-500">
                Sản lượng chỉ cộng vào kho của xưởng hiện tại.
              </p>
            </div>
            <Field label="Số lượng hoàn thành" required>
              <input
                required
                min="1"
                type="number"
                step="1"
                value={form.firstBatchQuantity}
                onChange={(event) => updateField('firstBatchQuantity', event.target.value)}
                placeholder="Ví dụ: 1200 sản phẩm"
                className={inputClass}
              />
            </Field>
          </section>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : 'Tạo sản phẩm & nhập kho'}
            </button>
          </div>
        </form>}
      </div>
    </DashboardShell>
  );
}

function Field({
  label,
  required,
  className = '',
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block text-sm font-semibold text-slate-700 ${className}`}>
      {label}
      {required && <span className="ml-1 text-rose-600">*</span>}
      {children}
    </label>
  );
}

function ProductionBatchForm({ onError, onSuccess }: { onError: (message: string) => void; onSuccess: (message: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SupplierCatalogItem[]>([]);
  const [selected, setSelected] = useState<SupplierCatalogItem | null>(null);
  const [quantity, setQuantity] = useState('');
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [batches, setBatches] = useState<SupplierProductionBatch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(!MOCK_MODE);
  const [batchRefreshKey, setBatchRefreshKey] = useState(0);

  useEffect(() => {
    if (MOCK_MODE) return;
    let cancelled = false;
    inventoryService.getSupplierProductionBatches()
      .then((rows) => { if (!cancelled) setBatches(rows); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingBatches(false); });
    return () => { cancelled = true; };
  }, [batchRefreshKey]);

  useEffect(() => {
    const term = query.trim();
    if (!term || selected) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      inventoryService.searchSupplierInventory(term)
        .then((items) => { if (!cancelled) setResults(items); })
        .catch((reason: unknown) => { if (!cancelled) onError(getSubmitErrorMessage(reason)); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [query, selected, onError]);

  const submitBatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onError('');
    onSuccess('');
    const amount = Number(quantity);
    if (!selected || !Number.isInteger(amount) || amount <= 0) {
      onError('Hãy chọn sản phẩm và nhập số lượng nguyên lớn hơn 0.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await inventoryService.recordSupplierProduction(selected.productId, amount);
      onSuccess(`Đã ghi nhận lô ${amount.toLocaleString('vi-VN')} sản phẩm “${updated.name}”. Tồn kho mới: ${updated.availableQuantity.toLocaleString('vi-VN')} sản phẩm.`);
      setSelected(null);
      setQuery('');
      setQuantity('');
      setBatchRefreshKey((prev) => prev + 1);
    } catch (reason) {
      onError(getSubmitErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submitBatch} className="mx-auto w-full max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <section>
        <div className="mb-4">
          <h2 className="font-bold text-slate-900">Chọn mặt hàng cần sản xuất</h2>
          <p className="mt-1 text-xs text-slate-500">Tìm theo tên hoặc mã vạch; chỉ tìm trong kho của xưởng hiện tại.</p>
        </div>
        {selected ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="min-w-0"><p className="truncate font-bold text-slate-900">{selected.name}</p><p className="mt-1 text-sm text-slate-600">Mã vạch: {selected.barcode} · Tồn hiện tại: {selected.availableQuantity.toLocaleString('vi-VN')} sản phẩm</p></div>
            <button type="button" onClick={() => { setSelected(null); setQuery(''); setResults([]); setSearching(false); }} aria-label="Chọn sản phẩm khác" className="rounded-lg p-2 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
            <input autoComplete="off" value={query} onChange={(event) => { const next = event.target.value; setQuery(next); if (!next.trim()) { setResults([]); setSearching(false); } }} placeholder="Nhập tên sản phẩm hoặc mã vạch" className={`${inputClass} pl-10`} />
            {query.trim() && <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              {searching ? <p className="p-3 text-sm text-slate-500">Đang tìm sản phẩm…</p> : results.length ? results.map((item) => (
                <button key={item.productId} type="button" onClick={() => { setSelected(item); setResults([]); onError(''); }} className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-slate-50">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{item.name}</span><span className="mt-1 block text-xs text-slate-500">Mã vạch: {item.barcode}</span></span>
                  <span className="shrink-0 text-xs text-slate-600">Tồn: {item.availableQuantity.toLocaleString('vi-VN')}</span>
                </button>
              )) : <p className="p-3 text-sm text-slate-500">Không tìm thấy sản phẩm phù hợp trong kho xưởng.</p>}
            </div>}
          </div>
        )}
      </section>
      <section className="border-t border-slate-100 pt-5">
        <Field label="Số lượng hoàn thành của lô này" required>
          <input required min="1" type="number" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Ví dụ: 1200 sản phẩm" className={inputClass} disabled={!selected} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Số lượng này chỉ cộng vào tồn kho hiện có.</span>
        </Field>
        {selected && Number(quantity) > 0 && Number.isInteger(Number(quantity)) && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Tồn sau khi nhập lô: <strong>{(selected.availableQuantity + Number(quantity)).toLocaleString('vi-VN')} sản phẩm</strong></p>}
      </section>
      <div className="flex justify-end border-t border-slate-100 pt-4">
        <button type="submit" disabled={submitting || !selected} className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? 'Đang ghi nhận…' : 'Ghi nhận lô sản xuất'}
        </button>
      </div>

      <section className="border-t border-slate-100 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Lịch sử lô sản xuất gần đây</h3>
        {loadingBatches ? (
          <p className="mt-2 text-xs text-slate-500">Đang tải lịch sử lô sản xuất…</p>
        ) : batches.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">Chưa có lô sản xuất nào được ghi nhận.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2.5">Sản phẩm</th>
                  <th className="px-3 py-2.5 text-right">Số lượng</th>
                  <th className="px-3 py-2.5 text-right">Thời gian ghi nhận</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.slice(0, 10).map((batch) => (
                  <tr key={batch.id}>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{batch.product_name}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                      +{batch.quantity.toLocaleString('vi-VN')}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-500 tabular-nums">
                      {new Date(batch.produced_at).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </form>
  );
}
