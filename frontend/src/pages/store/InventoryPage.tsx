import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { InventoryProduct, UpdateProductPayload, StoreCategory } from '../../types/inventory';
import { inventoryService } from '../../services/inventoryService';
import { authService } from '../../services/authService';
import { InventoryFilterBar } from '../../components/inventory/InventoryFilterBar';
import { InventoryTable } from '../../components/inventory/InventoryTable';
import { EditProductModal } from '../../components/inventory/EditProductModal';
import { CreatePurchaseOrderModal } from '../../components/inventory/CreatePurchaseOrderModal';
import { PurchaseOrderList } from '../../components/inventory/PurchaseOrderList';
import { purchaseOrderService } from '../../services/purchaseOrderService';
import { MOCK_DEFAULT_USER, MOCK_MODE } from '../../mock/mockConfig';
import {
  ArrowLeft,
  ShoppingCart,
  RotateCcw,
  Store,
  CheckCircle2,
  PackagePlus,
  Boxes,
  Truck,
} from 'lucide-react';

const EMPTY_STATS = {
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

const getErrorMessage = (error: unknown): string => {
  const apiError = error as {
    response?: { data?: { detail?: string | Array<{ msg?: string }> } };
    message?: string;
  };
  const detail = apiError.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) return detail[0].msg || 'Yêu cầu không hợp lệ.';
  return apiError.message || 'Không thể tải dữ liệu kho từ máy chủ.';
};

interface InventoryPageProps {
  embeddedInDashboard?: boolean;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({ embeddedInDashboard = false }) => {
  const navigate = useNavigate();

  // Thông tin tiệm
  const [currentUser] = useState(() => {
    return (
      authService.getStoredUser() || (MOCK_MODE ? MOCK_DEFAULT_USER : null)
    );
  });

  // State bộ lọc và phân trang
  const [keyword, setKeyword] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // State dữ liệu
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryRecords, setCategoryRecords] = useState<StoreCategory[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');
  const [deletingCategory, setDeletingCategory] = useState<StoreCategory | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState('');
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [paginatedData, setPaginatedData] = useState<{
    products: InventoryProduct[];
    total: number;
    totalPages: number;
  }>({
    products: [],
    total: 0,
    totalPages: 1,
  });

  const [stats, setStats] = useState(EMPTY_STATS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // State Modal chỉnh sửa
  const [selectedProduct, setSelectedProduct] = useState<InventoryProduct | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // State Modal tạo đơn nhập hàng (FE-04)
  const [isCreatePOModalOpen, setIsCreatePOModalOpen] = useState(false);

  // Sub-Tab Phân Hệ: Tồn kho vs Đơn nhập hàng (FE-05)
  const [activeSubTab, setActiveSubTab] = useState<'STOCK' | 'PURCHASE_ORDERS'>('STOCK');
  const [poStats, setPoStats] = useState(() => MOCK_MODE ? purchaseOrderService.getOrderStats() : EMPTY_PO_STATS);

  // Toast thông báo
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Tải dữ liệu danh sách sản phẩm theo bộ lọc
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await inventoryService.getInventoryPage({
        keyword,
        category: selectedCategory,
        onlyLowStock,
        page,
        pageSize,
      });
      setPaginatedData({
        products: result.products,
        total: result.total,
        totalPages: result.totalPages,
      });
      setStats(result.stats);
      setCategories(result.categories);
      setCategoryRecords(await inventoryService.getStoreCategories());
      if (MOCK_MODE) setPoStats(purchaseOrderService.getOrderStats());
    } catch (error: unknown) {
      setLoadError(getErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, [keyword, selectedCategory, onlyLowStock, page, pageSize]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Xử lý thay đổi từ khóa
  const handleKeywordChange = (val: string) => {
    setKeyword(val);
    setPage(1);
  };

  // Xử lý thay đổi danh mục
  const handleCategoryChange = (cat: string) => {
    setSelectedCategory(cat);
    setPage(1);
  };

  // Toggle lọc sắp hết hàng
  const handleToggleLowStock = () => {
    setOnlyLowStock((prev) => !prev);
    setPage(1);
  };

  // Mở modal sửa
  const handleEditProduct = (product: InventoryProduct) => {
    setSelectedProduct(product);
    setIsEditModalOpen(true);
  };

  // Lưu sản phẩm sau khi sửa
  const handleSaveProduct = async (id: string, payload: UpdateProductPayload) => {
    const updated = await inventoryService.saveProduct(id, payload);
    if (updated) {
      await loadData();
      setToastMessage(`Đã cập nhật danh mục, giá bán và ngưỡng cảnh báo cho "${updated.name}".`);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const refreshCategories = async () => {
    setCategoryRecords(await inventoryService.getStoreCategories());
    await loadData();
  };

  const handleCreateCategory = async () => {
    try {
      await inventoryService.createStoreCategory(newCategoryName);
      setNewCategoryName('');
      await refreshCategories();
      setToastMessage('Đã thêm danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  const handleRenameCategory = async () => {
    if (!editingCategoryId || !editingCategoryName.trim()) return;
    try {
      await inventoryService.renameStoreCategory(editingCategoryId, editingCategoryName.trim());
      setEditingCategoryId(null);
      await refreshCategories();
      setToastMessage('Đã đổi tên danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  const handleDeleteCategory = async () => {
    if (!deletingCategory) return;
    try {
      await inventoryService.deleteStoreCategory(deletingCategory.id, deleteTargetId || null);
      setDeletingCategory(null);
      setDeleteTargetId('');
      await refreshCategories();
      setToastMessage('Đã xóa danh mục.');
    } catch (error) { setLoadError(getErrorMessage(error)); }
  };

  // Khôi phục dữ liệu mẫu
  const handleResetSampleData = () => {
    if (window.confirm('Bạn có muốn khôi phục lại dữ liệu kho mẫu ban đầu không?')) {
      inventoryService.resetToDefault();
      setKeyword('');
      setSelectedCategory('ALL');
      setOnlyLowStock(false);
      setPage(1);
      loadData();
      setToastMessage('Đã khôi phục dữ liệu kho về trạng thái mặc định.');
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const totalAllProducts = stats.totalProducts;

  return (
    <div className={embeddedInDashboard ? 'space-y-4' : 'min-h-screen bg-slate-100 flex flex-col text-slate-800'}>
      {/* Top Header nếu mở trang độc lập (/inventory) */}
      {!embeddedInDashboard && (
        <header className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between shadow-md shrink-0 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="p-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg transition cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
              title="Quay lại Bảng điều khiển"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Về Dashboard</span>
            </button>

            <div className="h-5 w-px bg-slate-700" />

            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-blue-600 rounded-lg shadow-sm">
                <Store className="w-4 h-4 text-white" />
              </div>
              <div>
                <h1 className="font-bold text-sm tracking-tight text-white leading-none">
                  {currentUser?.storeName || (MOCK_MODE ? MOCK_DEFAULT_USER.storeName : 'Cửa hàng')}
                </h1>
                <span className="text-xs text-blue-300 font-medium">
                  Quản Lý Tồn Kho & Cảnh Báo Hết Hàng
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            {MOCK_MODE && <button
              type="button"
              onClick={() => setIsCreatePOModalOpen(true)}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              title="Tạo đơn nhập hàng (Xưởng B2B hoặc Thủ công)"
            >
              <PackagePlus className="w-4 h-4" />
              <span>+ Nhập Hàng</span>
            </button>}

            <button
              type="button"
              onClick={() => navigate('/pos')}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Sang Quầy Thu Ngân</span>
              <kbd className="keycap text-blue-900">F2</kbd>
            </button>

            {MOCK_MODE && <button
              type="button"
              onClick={handleResetSampleData}
              className="p-2 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-lg transition cursor-pointer"
              title="Khôi phục dữ liệu mẫu ban đầu"
            >
              <RotateCcw className="w-4 h-4" />
            </button>}
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <div className={embeddedInDashboard ? 'space-y-4' : 'flex-1 p-4 md:p-6 space-y-4 max-w-7xl mx-auto w-full'}>
        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <span>{loadError}</span>
            <button type="button" onClick={() => void loadData()} className="shrink-0 font-semibold underline">Thử lại</button>
          </div>
        )}
        {/* Toast thông báo thành công */}
        {toastMessage && (
          <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-300 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Navigation Sub-Tabs: Tồn Kho vs Đơn Nhập Hàng */}
        <div className="bg-white p-1.5 rounded-xl border border-slate-200 shadow-2xs flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSubTab('STOCK')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeSubTab === 'STOCK'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>1. Tồn Kho Cửa Hàng</span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                activeSubTab === 'STOCK'
                  ? 'bg-blue-800 text-white'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {totalAllProducts} mã
            </span>
          </button>

          {MOCK_MODE && <button
            type="button"
            onClick={() => setActiveSubTab('PURCHASE_ORDERS')}
            className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeSubTab === 'PURCHASE_ORDERS'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>2. Đơn Nhập Hàng & Theo Dõi</span>
            {poStats.shippingCount + poStats.pendingCount + poStats.confirmedCount > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold ${
                  activeSubTab === 'PURCHASE_ORDERS'
                    ? 'bg-amber-400 text-slate-900'
                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {poStats.shippingCount + poStats.pendingCount + poStats.confirmedCount} đơn
              </span>
            )}
          </button>}
        </div>

        {/* Tab 1 Content: Tồn Kho & Cảnh Báo Hết Hàng */}
        {activeSubTab === 'STOCK' && (
          <>
            <div className="flex justify-end">
              <button type="button" onClick={() => setCategoryManagerOpen(true)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50">Quản lý danh mục <span className="ml-1 text-slate-400">({categoryRecords.length})</span></button>
            </div>
            {categoryManagerOpen && <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryManagerOpen(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="category-manager-title" className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div><h2 id="category-manager-title" className="text-base font-bold text-slate-900">Quản lý danh mục</h2><p className="mt-0.5 text-xs text-slate-500">Thêm, đổi tên hoặc xóa danh mục của cửa hàng.</p></div>
                <button type="button" onClick={() => setCategoryManagerOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Đóng</button>
              </div>
              <form className="mb-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void handleCreateCategory(); }}>
                <input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} maxLength={100} placeholder="Tên danh mục mới" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Thêm danh mục</button>
              </form>
              <div className="space-y-2">
                {categoryRecords.map((category) => <div key={category.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
                  {editingCategoryId === category.id ? <form className="flex min-w-0 flex-1 gap-2" onSubmit={(event) => { event.preventDefault(); void handleRenameCategory(); }}>
                    <input autoFocus value={editingCategoryName} onChange={(event) => setEditingCategoryName(event.target.value)} maxLength={100} className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1.5" aria-label="Tên danh mục mới" />
                    <button className="rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white">Lưu</button>
                    <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5" onClick={() => setEditingCategoryId(null)}>Hủy</button>
                  </form> : <>
                    <span className="min-w-0 flex-1 font-medium">{category.name} <span className="font-normal text-slate-400">({category.productCount} sản phẩm)</span></span>
                    <button type="button" className="rounded-md px-2 py-1 font-semibold text-blue-700 hover:bg-blue-50" onClick={() => { setEditingCategoryId(category.id); setEditingCategoryName(category.name); }}>Đổi tên</button>
                    <button type="button" className="rounded-md px-2 py-1 font-semibold text-rose-700 hover:bg-rose-50" onClick={() => { setDeletingCategory(category); setDeleteTargetId(''); }}>Xóa</button>
                  </>}
                </div>)}
                {categoryRecords.length === 0 && <p className="text-sm text-slate-500">Chưa có danh mục.</p>}
              </div>
              {deletingCategory && <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3">
                <h3 className="text-sm font-bold text-rose-900">Xóa danh mục “{deletingCategory.name}”</h3>
                <p className="mt-1 text-xs text-rose-800">{deletingCategory.productCount > 0 ? `Danh mục có ${deletingCategory.productCount} sản phẩm. Chọn danh mục nhận sản phẩm:` : 'Danh mục chưa có sản phẩm. Xác nhận xóa danh mục này?'}</p>
                {deletingCategory.productCount > 0 && <select value={deleteTargetId} onChange={(event) => setDeleteTargetId(event.target.value)} className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="">Chọn danh mục nhận</option>
                  {categoryRecords.filter((item) => item.id !== deletingCategory.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>}
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm" onClick={() => setDeletingCategory(null)}>Hủy</button>
                  <button type="button" disabled={deletingCategory.productCount > 0 && !deleteTargetId} className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void handleDeleteCategory()}>Xóa danh mục</button>
                </div>
              </div>}
            </section></div>}
            {/* Thanh công cụ lọc & mini stats */}
            <InventoryFilterBar
              stats={stats}
              keyword={keyword}
              onKeywordChange={handleKeywordChange}
              selectedCategory={selectedCategory}
              onCategoryChange={handleCategoryChange}
              categories={categories}
              onlyLowStock={onlyLowStock}
              onToggleLowStock={handleToggleLowStock}
              totalFiltered={paginatedData.total}
              totalAll={totalAllProducts}
              onOpenCreatePOModal={MOCK_MODE ? () => setIsCreatePOModalOpen(true) : undefined}
            />

            {/* Bảng dữ liệu tồn kho */}
            <InventoryTable
              products={paginatedData.products}
              total={paginatedData.total}
              page={page}
              pageSize={pageSize}
              totalPages={paginatedData.totalPages}
              onPageChange={setPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPage(1);
              }}
              onEditProduct={handleEditProduct}
              isLoading={isLoading}
              onResetFilters={() => {
                setKeyword('');
                setSelectedCategory('ALL');
                setOnlyLowStock(false);
                setPage(1);
              }}
            />
          </>
        )}

        {/* Tab 2 Content: Theo Dõi Đơn Nhập Hàng & Nhận Hàng (FE-05) */}
        {MOCK_MODE && activeSubTab === 'PURCHASE_ORDERS' && (
          <PurchaseOrderList
            onOpenCreatePOModal={() => setIsCreatePOModalOpen(true)}
            onOrderReceivedSuccess={(orderCode) => {
              loadData();
              setToastMessage(
                `Đã xác nhận nhận hàng đơn #${orderCode} thành công! Toàn bộ số lượng sản phẩm đã được cộng vào tồn kho.`
              );
              setTimeout(() => setToastMessage(null), 4500);
            }}
          />
        )}

        {/* Modal chỉnh sửa */}
        <EditProductModal
          product={selectedProduct}
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setSelectedProduct(null);
          }}
          onSave={handleSaveProduct}
          categories={categoryRecords}
        />

        {/* Modal Tạo đơn nhập hàng (FE-04: B2B xưởng & Nhập ngoài thủ công) */}
        {MOCK_MODE && <CreatePurchaseOrderModal
          isOpen={isCreatePOModalOpen}
          onClose={() => setIsCreatePOModalOpen(false)}
          onB2BSuccess={(orderCode) => {
            setIsCreatePOModalOpen(false);
            loadData();
            setToastMessage(`Đã gửi đơn đặt hàng #${orderCode} đến xưởng thành công! Trạng thái: Chờ xác nhận.`);
            setTimeout(() => setToastMessage(null), 4000);
          }}
          onManualSuccess={(orderCode, prodName, qty) => {
            setIsCreatePOModalOpen(false);
            loadData();
            setToastMessage(`Nhập kho thành công ${qty} ${prodName}! Đơn hàng #${orderCode} đã hoàn tất và tồn kho đã được cộng.`);
            setTimeout(() => setToastMessage(null), 4500);
          }}
        />}
      </div>
    </div>
  );
};
