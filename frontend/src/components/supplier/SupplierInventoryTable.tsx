import { Package, PencilLine } from 'lucide-react';
import type { SupplierCatalogItem } from '../../services/supplierPortalService';

interface SupplierInventoryTableProps {
  products: SupplierCatalogItem[];
  onAdjust: (product: SupplierCatalogItem) => void;
}

function artwork(item: SupplierCatalogItem) {
  const category = item.categoryName.toLowerCase();
  if (category.includes('mì') || category.includes('thực phẩm')) return '🍜';
  if (category.includes('nước') || category.includes('uống')) return '🥤';
  if (category.includes('bánh') || category.includes('kẹo')) return '🍪';
  if (category.includes('sữa')) return '🥛';
  if (category.includes('gia vị')) return '🫙';
  return '📦';
}

export function SupplierInventoryTable({
  products,
  onAdjust,
}: SupplierInventoryTableProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
        <div>
          <h2 className="font-bold text-slate-900">Danh mục sản phẩm xưởng</h2>
          <p className="mt-1 text-sm text-slate-500">
            Chọn một sản phẩm để chỉnh giá sỉ, danh mục, ngưỡng tồn và số lượng.
          </p>
        </div>
      </div>

      {products.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-500">Chưa có sản phẩm trong kho xưởng.</p>
      ) : (
      <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {products.map((item) => (
          (() => {
            const isLowStock = item.availableQuantity <= (item.minStockAlert ?? 30);
            return (
          <article
            key={item.productId}
            className="group overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
          >
            <button
              type="button"
              onClick={() => onAdjust(item)}
              className="block w-full text-left"
              aria-label={`Xem và điều chỉnh ${item.name}`}
            >
              <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-gradient-to-br from-sky-50 via-blue-50 to-indigo-100">
                <span className="text-6xl drop-shadow-sm transition duration-200 group-hover:scale-110" aria-hidden="true">
                  {artwork(item)}
                </span>
                {item.imageUrl && (
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full bg-white object-contain p-2"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] font-bold ${isLowStock ? 'bg-amber-100 text-amber-800' : 'bg-white/90 text-emerald-700'}`}>
                  {isLowStock ? 'Tồn thấp' : 'Còn hàng'}
                </span>
                <span className="absolute bottom-2 right-2 rounded-full bg-white/90 p-1.5 text-slate-500">
                  <Package className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="p-3">
                <p className="line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-slate-800">
                  {item.name}
                </p>
                <p className="mt-2 text-base font-extrabold text-blue-700">
                  {item.wholesalePrice.toLocaleString('vi-VN')} đ
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Danh mục hệ thống: {item.categoryName}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Danh mục kho: {item.storeCategoryName || 'Chưa phân loại'}
                </p>
              </div>
            </button>

            <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
              <span className="text-xs text-slate-500">
                Tồn xưởng:{' '}
                <strong className={isLowStock ? 'text-amber-700' : 'text-slate-700'}>
                  {item.availableQuantity} sản phẩm
                </strong>
              </span>
              <button
                type="button"
                onClick={() => onAdjust(item)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                title="Điều chỉnh tồn kho"
              >
                <PencilLine className="h-3.5 w-3.5" />
                Chỉnh sửa
              </button>
            </div>
          </article>
            );
          })()
        ))}
      </div>
      )}
    </section>
  );
}
