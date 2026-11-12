import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, BadgeCheck, Factory, PackagePlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { supplierPortalService } from '../../services/supplierPortalService';
import type { SupplierProduct } from '../../types/purchaseOrder';

const initialForm = {
  barcode: '',
  name: '',
  categoryName: '',
  unit: 'gói',
  wholesalePrice: '',
  description: '',
  imageUrl: '',
  firstBatchQuantity: '',
};

const inputClass =
  'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

export function SupplierNewProductPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const companyId = user.supplierCompanyId || user.storeId;
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [active] = useState<DashboardTab>('NEW_PRODUCT');

  const updateField = (field: keyof typeof initialForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    try {
      const product: Omit<SupplierProduct, 'productId'> = {
        barcode: form.barcode,
        name: form.name,
        categoryName: form.categoryName,
        unit: form.unit,
        wholesalePrice: Number(form.wholesalePrice),
        minOrderQuantity: 1,
        description: form.description.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
      };
      const quantity = Number(form.firstBatchQuantity);
      const result = supplierPortalService.createProductAndRecordProduction(
        user.storeId,
        companyId,
        product,
        quantity,
      );

      const formattedQuantity = quantity.toLocaleString('vi-VN');
      setSuccess(
        result.reusedExistingProduct
          ? `Mã vạch đã có trong danh mục công ty. Đã dùng sản phẩm “${result.product.name}” hiện có và ghi nhận lô ${formattedQuantity} ${result.product.unit} tại xưởng này.`
          : `Đã tạo sản phẩm “${result.product.name}” và nhập lô đầu ${formattedQuantity} ${result.product.unit} vào kho thành phẩm.`,
      );
      setForm(initialForm);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể tạo sản phẩm.');
    }
  };

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'CATALOG') navigate('/supplier/inventory');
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
              Danh mục nhà cung ứng · Sản phẩm mới
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Tạo mặt hàng mới & ghi nhận lô đầu
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Thông tin sản phẩm được lưu trong danh mục công ty; số lượng sản xuất được ghi nhận riêng tại xưởng đang đăng nhập.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/supplier/inventory')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại kho
          </button>
        </div>

        {success && (
          <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form
          onSubmit={submit}
          className="mx-auto w-full max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <section>
            <div className="mb-4 flex items-center gap-3">
              <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700">
                <PackagePlus className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-bold text-slate-900">Thông tin sản phẩm</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Mã vạch được dùng để nhận diện cùng một sản phẩm giữa các xưởng.
                </p>
              </div>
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
              <Field label="Danh mục" required>
                <input
                  required
                  value={form.categoryName}
                  onChange={(event) => updateField('categoryName', event.target.value)}
                  placeholder="Ví dụ: Mì & thực phẩm ăn liền"
                  className={inputClass}
                />
              </Field>
              <Field label="Đơn vị tính" required>
                <select
                  required
                  value={form.unit}
                  onChange={(event) => updateField('unit', event.target.value)}
                  className={inputClass}
                >
                  {['gói', 'thùng', 'hộp', 'chai', 'lon', 'kg', 'cái'].map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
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
              <Field label="Ảnh sản phẩm (URL)">
                <input
                  type="url"
                  value={form.imageUrl}
                  onChange={(event) => updateField('imageUrl', event.target.value)}
                  placeholder="https://..."
                  className={inputClass}
                />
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
            <div className="mb-4 flex items-center gap-3">
              <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
                <Factory className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-bold text-slate-900">Lô sản xuất đầu tiên</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Sản lượng chỉ cộng vào kho của xưởng hiện tại.
                </p>
              </div>
            </div>
            <Field label="Số lượng hoàn thành" required>
              <input
                required
                min="1"
                type="number"
                step="1"
                value={form.firstBatchQuantity}
                onChange={(event) => updateField('firstBatchQuantity', event.target.value)}
                placeholder="Ví dụ: 1200"
                className={inputClass}
              />
            </Field>
          </section>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              <PackagePlus className="h-4 w-4" />
              Tạo sản phẩm & nhập kho
            </button>
          </div>
        </form>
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
