import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Boxes,
  CheckCircle2,
  FolderCog,
  PackagePlus,
  RotateCcw,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import type { InventoryProduct, InventoryStats, StoreCategory, UpdateProductPayload } from '../../types/inventory';
import { authService } from '../../services/authService';
import { inventoryService } from '../../services/inventoryService';
import { purchaseOrderService } from '../../services/purchaseOrderService';
import { MOCK_DEFAULT_USER, MOCK_MODE } from '../../mock/mockConfig';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { InventoryFilterBar } from '../../components/inventory/InventoryFilterBar';
import { InventoryTable } from '../../components/inventory/InventoryTable';
import { EditProductModal } from '../../components/inventory/EditProductModal';
import { CreatePurchaseOrderModal } from '../../components/inventory/CreatePurchaseOrderModal';
import { PurchaseOrderList } from '../../components/inventory/PurchaseOrderList';

const EMPTY_STATS: InventoryStats = {
  totalProducts: 0,
  totalStockQuantity: 0,
  lowStockCount: 0,
  criticalCount: 0,
  totalCostValue: 0,
  totalRetailValue: 0,
};

const EMPTY_PO_STATS = {
  total: 0,
  pendingCount: 0,
  confirmedCount: 0,
  shippingCount: 0,
  receivedCount: 0,
  cancelledCount: 0,
  totalAmountSpent: 0,
};

type InventoryPageProps = { embeddedInDashboard?: boolean };
type InventorySubTab = 'STOCK' | 'PURCHASE_ORDERS';

function getErrorMessage(error: unknown): string {
  const apiError = error as {
    response?: { data?: { detail?: string | Array<{ msg?: string }> } };
    message?: string;
  };
  const detail = apiError.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length) return detail[0].msg || 'Yêu cầu không hợp lệ.';
  return apiError.message || 'Không thể tải dữ liệu kho từ máy chủ.';
}

export const InventoryPage: React.FC<InventoryPageProps> = ({ embeddedInDashboard = false }) => {
  const navigate = useNavigate();
  const user = authService.getStoredUser() || (MOCK_MODE ? MOCK_DEFAULT_USER : null);
  const isSupplier = user?.storeType === 'SUPPLIER';
  const priceLabel = isSupplier ? 'Giá sỉ' : 'Giá bán lẻ';
  const stockName = isSupplier ? 'kho xưởng' : 'kho cửa hàng';

  const [keyword, setKeyword] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState<InventoryStats>(EMPTY_STATS);
  const [categoryRecords, setCategoryRecords] = useState<StoreCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<InventoryProduct | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [deletingCategory, setDeletingCategory] = useState<StoreCategory | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<InventorySubTab>('STOCK');
  const [poStats, setPoStats] = useState(() => MOCK_MODE ? purchaseOrderService.getOrderStats() : EMPTY_PO_STATS);
  const [createPOModalOpen, setCreatePOModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [result, categories] = await Promise.all([
        inventoryService.getInventoryPage({ keyword, category: selectedCategory, onlyLowStock, page, pageSize }),
        inventoryService.getStoreCategories(),
      ]);
      setProducts(result.products);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setStats(result.stats);
      setCategoryRecords(categories);
      if (MOCK_MODE && !isSupplier) setPoStats(purchaseOrderService.getOrderStats());
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [keyword, selectedCategory, onlyLowStock, page, pageSize, isSupplier]);

  useEffect(() => { void loadData(); }, [loadData]);

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(null), 3500);
  };

  const refreshCategories = async () => {
    setCategoryRecords(await inventoryService.getStoreCategories());
    await loadData();
  };

  const saveProduct = async (id: string, payload: UpdateProductPayload) => {
    const updated = await inventoryService.saveProduct(id, payload);
    if (updated) {
      await loadData();
      showToast(`Đã cập nhật ${priceLabel.toLowerCase()}, danh mục và ngưỡng tồn của “${updated.name}”.`);
    }
  };

  const createCategory = async () => {
    try {
      await inventoryService.createStoreCategory(newCategoryName);
      setNewCategoryName('');
      await refreshCategories();
      showToast('Đã thêm danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  const renameCategory = async () => {
    if (!editingCategoryId || !editingCategoryName.trim()) return;
    try {
      await inventoryService.renameStoreCategory(editingCategoryId, editingCategoryName.trim());
      setEditingCategoryId(null);
      await refreshCategories();
      showToast('Đã đổi tên danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  const deleteCategory = async () => {
    if (!deletingCategory || deletingCategory.productCount > 0) return;
    try {
      await inventoryService.deleteStoreCategory(deletingCategory.id);
      setDeletingCategory(null);
      await refreshCategories();
      showToast('Đã xóa danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  const resetSampleData = () => {
    if (!window.confirm('Bạn có muốn khôi phục lại dữ liệu kho mẫu ban đầu không?')) return;
    inventoryService.resetToDefault();
    setKeyword('');
    setSelectedCategory('ALL');
    setOnlyLowStock(false);
    setPage(1);
    void loadData();
    showToast('Đã khôi phục dữ liệu kho mẫu.');
  };

  const selectSupplierMenu = (tab: DashboardTab) => {
    if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else if (tab === 'SUPPLIER_PRODUCTION') navigate('/supplier/production');
    else if (tab === 'OVERVIEW') navigate('/dashboard');
  };

  const resetFilters = () => {
    setKeyword('');
    setSelectedCategory('ALL');
    setOnlyLowStock(false);
    setPage(1);
  };

  const categoryManager = categoryManagerOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryManagerOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="inventory-category-title" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><h2 id="inventory-category-title" className="font-bold text-slate-900">Danh mục {stockName}</h2><p className="mt-1 text-xs text-slate-500">Thêm, đổi tên hoặc xóa danh mục của kho.</p></div>
          <button type="button" onClick={() => setCategoryManagerOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Đóng</button>
        </div>
        <form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void createCategory(); }}>
          <input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} maxLength={100} placeholder="Tên danh mục mới" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Thêm danh mục</button>
        </form>
        <div className="space-y-2">
          {categoryRecords.map((category) => <div key={category.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            {editingCategoryId === category.id ? <form className="flex min-w-0 flex-1 gap-2" onSubmit={(event) => { event.preventDefault(); void renameCategory(); }}>
              <input autoFocus value={editingCategoryName} onChange={(event) => setEditingCategoryName(event.target.value)} maxLength={100} className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1.5" aria-label="Tên danh mục mới" />
              <button className="rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white">Lưu</button>
              <button type="button" onClick={() => setEditingCategoryId(null)} className="rounded-md border border-slate-300 px-3 py-1.5">Hủy</button>
            </form> : <>
              <span className="min-w-0 flex-1 font-medium">{category.name} <span className="font-normal text-slate-400">({category.productCount} sản phẩm)</span></span>
              <button type="button" onClick={() => { setEditingCategoryId(category.id); setEditingCategoryName(category.name); }} className="rounded-md px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50">Đổi tên</button>
              <button type="button" onClick={() => setDeletingCategory(category)} className="rounded-md px-2 py-1 font-semibold text-rose-700 hover:bg-rose-50">Xóa</button>
            </>}
          </div>)}
          {categoryRecords.length === 0 && <p className="text-sm text-slate-500">Chưa có danh mục.</p>}
        </div>
        {deletingCategory && <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-sm font-bold text-rose-900">Xóa danh mục “{deletingCategory.name}”?</p>
          <p className="mt-1 text-xs text-rose-800">{deletingCategory.productCount ? `Danh mục đang có ${deletingCategory.productCount} sản phẩm. Hãy gỡ danh mục khỏi sản phẩm trước.` : 'Danh mục chưa có sản phẩm.'}</p>
          <div className="mt-3 flex justify-end gap-2"><button type="button" onClick={() => setDeletingCategory(null)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm">Hủy</button><button type="button" disabled={deletingCategory.productCount > 0} onClick={() => void deleteCategory()} className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Xóa danh mục</button></div>
        </div>}
      </section>
    </div>
  );

  const content = (
    <div className={isSupplier ? 'space-y-5' : embeddedInDashboard ? 'space-y-4' : 'flex-1 p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full'}>
      {isSupplier && <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-wider text-blue-600">Kho xưởng · FE-06</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Quản lý kho xưởng</h1><p className="mt-1 text-sm text-slate-500">Quản lý giá sỉ, danh mục và ngưỡng tồn.</p></div>
        <button type="button" onClick={() => setCategoryManagerOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><FolderCog className="h-4 w-4" />Danh mục kho ({categoryRecords.length})</button>
      </div>}

      {loadError && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><span>{loadError}</span><button type="button" onClick={() => void loadData()} className="shrink-0 font-semibold underline">Thử lại</button></div>}
      {toastMessage && <div role="status" className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />{toastMessage}</div>}

      {!isSupplier && <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs">
        <button type="button" onClick={() => setActiveSubTab('STOCK')} className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold sm:flex-initial ${activeSubTab === 'STOCK' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Boxes className="h-4 w-4" /><span>Tồn kho cửa hàng</span><span className="rounded-full bg-blue-800 px-1.5 text-[10px]">{stats.totalProducts} mã</span></button>
        {MOCK_MODE && <button type="button" onClick={() => setActiveSubTab('PURCHASE_ORDERS')} className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold sm:flex-initial ${activeSubTab === 'PURCHASE_ORDERS' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><Truck className="h-4 w-4" /><span>Đơn nhập hàng</span>{poStats.shippingCount + poStats.pendingCount + poStats.confirmedCount > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-900">{poStats.shippingCount + poStats.pendingCount + poStats.confirmedCount} đơn</span>}</button>}
      </div>}

      {(isSupplier || activeSubTab === 'STOCK') && <>
        {!isSupplier && <div className="flex justify-end"><button type="button" onClick={() => setCategoryManagerOpen(true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">Quản lý danh mục ({categoryRecords.length})</button></div>}
        <InventoryFilterBar
          stats={stats}
          keyword={keyword}
          onKeywordChange={(value) => { setKeyword(value); setPage(1); }}
          selectedCategory={selectedCategory}
          onCategoryChange={(value) => { setSelectedCategory(value); setPage(1); }}
          categories={categoryRecords.map((category) => category.name)}
          onlyLowStock={onlyLowStock}
          onToggleLowStock={() => { setOnlyLowStock((value) => !value); setPage(1); }}
          totalFiltered={total}
          totalAll={stats.totalProducts}
          stockUnitLabel="sản phẩm"
          lowStockLabel={isSupplier ? 'Sản phẩm tồn thấp' : 'Sắp hết hàng'}
          onOpenCreatePOModal={!isSupplier ? () => setCreatePOModalOpen(true) : undefined}
        />
        <InventoryTable
          products={products}
          total={total}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          onEditProduct={(product) => { setSelectedProduct(product); setEditOpen(true); }}
          onResetFilters={resetFilters}
          isLoading={isLoading}
          priceLabel={priceLabel}
        />
      </>}

      {!isSupplier && MOCK_MODE && activeSubTab === 'PURCHASE_ORDERS' && <PurchaseOrderList
        onOpenCreatePOModal={() => setCreatePOModalOpen(true)}
        onOrderReceivedSuccess={(orderCode) => { void loadData(); showToast(`Đã nhận hàng đơn #${orderCode}, số lượng đã được cộng vào kho.`); }}
      />}

      <EditProductModal
        product={selectedProduct}
        isOpen={editOpen}
        onClose={() => { setEditOpen(false); setSelectedProduct(null); }}
        onSave={saveProduct}
        categories={categoryRecords}
        priceLabel={`${priceLabel} (VNĐ):`}
        title={`Chỉnh sửa ${priceLabel.toLowerCase()} & ngưỡng tồn`}
      />
      {!isSupplier && <CreatePurchaseOrderModal
        isOpen={createPOModalOpen}
        onClose={() => setCreatePOModalOpen(false)}
        enableManual={MOCK_MODE}
        onB2BSuccess={(orderCode) => { setCreatePOModalOpen(false); void loadData(); showToast(`Đã gửi đơn đặt hàng #${orderCode} đến xưởng.`); }}
        onManualSuccess={(orderCode, name, quantity) => { setCreatePOModalOpen(false); void loadData(); showToast(`Đã nhập ${quantity} ${name}; đơn #${orderCode} hoàn tất.`); }}
      />}
      {categoryManager}
    </div>
  );

  if (isSupplier && user) {
    return <DashboardShell
      user={user}
      activeMenu="CATALOG"
      onSelectMenu={selectSupplierMenu}
      onLogout={() => { authService.logout(); navigate('/login'); }}
    >{content}</DashboardShell>;
  }

  return <div className={embeddedInDashboard ? 'space-y-4' : 'min-h-screen bg-slate-100 flex flex-col text-slate-800'}>
    {!embeddedInDashboard && <header className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-3 text-white shadow-md">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => navigate('/dashboard')} className="flex items-center gap-1.5 rounded-lg p-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"><ArrowLeft className="h-4 w-4" /><span>Về Dashboard</span></button>
        <div className="h-5 w-px bg-slate-700" />
        <div className="flex items-center gap-2"><div className="rounded-lg bg-blue-600 p-1.5"><Store className="h-4 w-4" /></div><div><h1 className="text-sm font-bold leading-none">{user?.storeName || 'Cửa hàng'}</h1><span className="text-xs font-medium text-blue-300">Quản lý tồn kho & cảnh báo</span></div></div>
      </div>
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={() => setCreatePOModalOpen(true)} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"><PackagePlus className="h-4 w-4" />+ Nhập hàng</button>
        <button type="button" onClick={() => navigate('/pos')} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"><ShoppingCart className="h-4 w-4" />Sang quầy thu ngân</button>
        {MOCK_MODE && <button type="button" onClick={resetSampleData} title="Khôi phục dữ liệu mẫu" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-200"><RotateCcw className="h-4 w-4" /></button>}
      </div>
    </header>}
    {content}
  </div>;
};
