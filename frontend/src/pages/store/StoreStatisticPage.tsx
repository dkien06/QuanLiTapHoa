import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import type { CategoryDistributionData, FinancialSummary, LowStockItem, OperationsSummary, RevenueSeries, TopSellingProduct } from '../../types/analytics';
import type { SaleOrderDraft } from '../../types/pos';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { ReceiptPreviewModal } from '../../components/pos/ReceiptPreviewModal';
import { analyticsService } from '../../services/analyticsService';
import { statisticService, type PurchaseHistoryItem, type SalesHistoryItem, type SalesHistoryPage } from '../../services/statisticService';

type ReportRange = 'TODAY' | 'WEEK' | 'MONTH' | 'ALL' | 'CUSTOM';

const rangeOptions: Array<{ value: ReportRange; label: string }> = [
  { value: 'TODAY', label: 'Hôm nay' },
  { value: 'WEEK', label: 'Tuần này' },
  { value: 'MONTH', label: 'Tháng này' },
  { value: 'ALL', label: 'Tất cả' },
];
const currency = (value: number) => `${new Intl.NumberFormat('vi-VN').format(Math.round(value))} đ`;
const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
const moneyValue = (value: string | number | undefined) => Number(value ?? 0) || 0;
const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const localDateIso = (date: Date, end = false) => {
  const value = new Date(date);
  value.setHours(end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0);
  return value.toISOString();
};

function getPresetDates(range: Exclude<ReportRange, 'CUSTOM'>) {
  if (range === 'ALL') return { start: undefined, end: undefined };
  const today = new Date();
  const start = new Date(today);
  if (range === 'WEEK') {
    const day = (today.getDay() + 6) % 7;
    start.setDate(today.getDate() - day);
  } else if (range === 'MONTH') {
    start.setDate(1);
  }
  return { start: localDateIso(start), end: localDateIso(today, true) };
}

function dateBounds(range: ReportRange, startDay: string, endDay: string) {
  if (range === 'CUSTOM') {
    return {
      start: startDay ? localDateIso(new Date(`${startDay}T00:00:00`)) : undefined,
      end: endDay ? localDateIso(new Date(`${endDay}T00:00:00`), true) : undefined,
    };
  }
  return getPresetDates(range);
}

const formatShortOrderCode = (id: string) =>
  `HD-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

const sanitizeCsvCell = (value: string): string => {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str.trim()) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
};

function exportCsv(rows: string[][], filename: string) {
  const csv = `\uFEFF${rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StoreStatisticPage({ user, onLogout }: { user: User; onLogout: () => void }) {
  const navigate = useNavigate();
  const [range, setRange] = useState<ReportRange>('MONTH');
  const [startDay, setStartDay] = useState(isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [endDay, setEndDay] = useState(isoDay(new Date()));
  const [financial, setFinancial] = useState<FinancialSummary | null>(null);
  const [operations, setOperations] = useState<OperationsSummary | null>(null);
  const [products, setProducts] = useState<TopSellingProduct[]>([]);
  const [categories, setCategories] = useState<CategoryDistributionData | null>(null);
  const [series, setSeries] = useState<RevenueSeries | null>(null);
  const [history, setHistory] = useState<SalesHistoryPage | null>(null);
  const [purchaseHistory, setPurchaseHistory] = useState<PurchaseHistoryItem[]>([]);
  const [historyTab, setHistoryTab] = useState<'SALES' | 'PURCHASES'>('SALES');
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedSale, setSelectedSale] = useState<SalesHistoryItem | null>(null);
  const [receipt, setReceipt] = useState<SaleOrderDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [exportingSales, setExportingSales] = useState(false);
  const [error, setError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const bounds = useMemo(() => dateBounds(range, startDay, endDay), [range, startDay, endDay]);
  const invalidCustomRange = range === 'CUSTOM' && Boolean(startDay && endDay && startDay > endDay);

  // Load report metrics + purchase history only when the selected date range changes
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (invalidCustomRange) {
        if (!cancelled) {
          setError('Ngày bắt đầu cần trước hoặc bằng ngày kết thúc.');
          setLoading(false);
        }
        return;
      }
      if (!cancelled) {
        setLoading(true);
        setError('');
      }
      try {
        const timeRange = range === 'CUSTOM' ? undefined : range;
        const analyticsStart = range === 'CUSTOM' ? bounds.start : undefined;
        const analyticsEnd = range === 'CUSTOM' ? bounds.end : undefined;
        const [financialData, operationsData, productData, categoryData, revenueSeries, purchaseHistoryData] =
          await Promise.all([
            analyticsService.getFinancialSummary(timeRange, analyticsStart, analyticsEnd),
            analyticsService.getOperationsSummary(timeRange, analyticsStart, analyticsEnd, true, 10),
            analyticsService.getTopSellingProducts(timeRange, 50, analyticsStart, analyticsEnd),
            analyticsService.getCategoryDistribution(timeRange, analyticsStart, analyticsEnd),
            analyticsService.getRevenueSeries(timeRange, analyticsStart, analyticsEnd),
            statisticService.getPurchaseHistory(bounds.start, bounds.end),
          ]);
        if (cancelled) return;
        setFinancial(financialData);
        setOperations(operationsData);
        setProducts(productData);
        setCategories(categoryData);
        setSeries(revenueSeries);
        setPurchaseHistory(purchaseHistoryData);
      } catch (reason) {
        if (cancelled) return;
        const e = reason as { response?: { data?: { detail?: string } }; message?: string };
        setError(e.response?.data?.detail || e.message || 'Không thể tải dữ liệu báo cáo.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [range, invalidCustomRange, bounds.start, bounds.end, reloadNonce]);

  // Load paginated sales history independently so switching pages doesn't reload analytics
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (invalidCustomRange) return;
      if (!cancelled) setHistoryLoading(true);
      try {
        const historyData = await statisticService.getSalesHistoryPage(
          historyPage,
          10,
          bounds.start,
          bounds.end,
        );
        if (!cancelled) setHistory(historyData);
      } catch (reason) {
        if (cancelled) return;
        const e = reason as { response?: { data?: { detail?: string } }; message?: string };
        setError(e.response?.data?.detail || e.message || 'Không thể tải lịch sử bán hàng.');
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [historyPage, invalidCustomRange, bounds.start, bounds.end, reloadNonce]);

  const loadReport = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const revenue = moneyValue(financial?.total_revenue);
  const orderCount = operations?.total_orders_sold ?? 0;
  const purchaseCost = moneyValue(financial?.total_purchase_cost);
  const periodDifference = moneyValue(financial?.estimated_period_profit ?? revenue - purchaseCost);
  const averageOrder = moneyValue(financial?.average_order_value) || (orderCount ? revenue / orderCount : 0);
  const growth = financial?.revenue_growth_percent;
  const revenueNote = financial?.previous_period_revenue == null
    ? `${number(orderCount)} đơn bán trong kỳ`
    : growth == null
      ? `${number(orderCount)} đơn · Kỳ trước chưa có doanh thu để so sánh`
      : `${number(orderCount)} đơn · ${Number(growth) >= 0 ? '+' : ''}${Number(growth).toLocaleString('vi-VN')}% so với kỳ trước`;

  const chart = useMemo(() => (series?.points ?? []).map((point) => ({
    label: point.label,
    revenue: moneyValue(point.revenue),
    orders: point.orders_count,
  })), [series]);
  const chartCaption = series?.granularity === 'hour' ? 'Theo giờ' : series?.granularity === 'month' ? 'Theo tháng' : 'Theo ngày';
  const purchasePageSize = 10;
  const purchaseTotalPages = Math.max(1, Math.ceil(purchaseHistory.length / purchasePageSize));
  const visiblePurchaseHistory = purchaseHistory.slice((historyPage - 1) * purchasePageSize, historyPage * purchasePageSize);

  const handleExportSalesCsv = async () => {
    setExportingSales(true);
    try {
      const allSales = await statisticService.getAllSalesHistory(bounds.start, bounds.end);
      const rows: string[][] = [
        ['Mã hóa đơn', 'Thời gian', 'Thu ngân', 'Phương thức thanh toán', 'Giảm giá (VNĐ)', 'Tổng tiền (VNĐ)', 'Chi tiết mặt hàng'],
        ...allSales.map((sale) => [
          formatShortOrderCode(sale.id),
          new Date(sale.created_at).toLocaleString('vi-VN'),
          sale.cashier_name || '—',
          sale.payment_method === 'TRANSFER' ? 'Chuyển khoản' : 'Tiền mặt',
          String(sale.discount_amount),
          String(sale.total_amount),
          sale.items.map((item) => `${item.product_name} x${item.quantity}`).join('; '),
        ]),
      ];
      exportCsv(rows, `lich-su-ban-hang-pos-${isoDay(new Date())}.csv`);
    } catch (reason) {
      const e = reason as { response?: { data?: { detail?: string } }; message?: string };
      setError(e.response?.data?.detail || e.message || 'Không thể xuất CSV lịch sử bán hàng.');
    } finally {
      setExportingSales(false);
    }
  };

  const handleExportPurchasesCsv = () => {
    const rows: string[][] = [
      ['Mã phiếu', 'Loại nhập', 'Thời gian nhập', 'Nhà cung cấp', 'Sản phẩm', 'Tổng tiền (VNĐ)'],
      ...purchaseHistory.map((item) => [
        item.order_code,
        item.purchase_type === 'MANUAL' ? 'Nhập thủ công' : 'Đơn xưởng B2B',
        new Date(item.created_at).toLocaleString('vi-VN'),
        item.supplier_name,
        item.item_summary,
        String(item.total_amount),
      ]),
    ];
    exportCsv(rows, `lich-su-nhap-hang-${isoDay(new Date())}.csv`);
  };

  const openReceipt = (sale: SalesHistoryItem) => {
    const subtotal = sale.items.reduce((sum, item) => sum + item.subtotal, 0);
    const totalQuantity = sale.items.reduce((sum, item) => sum + item.quantity, 0);
    setReceipt({
      id: sale.id,
      orderCode: formatShortOrderCode(sale.id),
      createdAt: sale.created_at,
      items: sale.items.map((item) => ({
        productId: item.product_id,
        barcode: item.barcode,
        name: item.product_name,
        unit: 'sản phẩm',
        price: item.unit_price,
        quantity: item.quantity,
        subtotal: item.subtotal,
        stockQuantity: 0,
      })),
      summary: { itemCount: sale.items.length, totalQuantity, subtotal, discount: sale.discount_amount, discountType: 'FIXED', discountAmount: sale.discount_amount, finalTotal: sale.total_amount, customerPaid: sale.total_amount, changeAmount: 0 },
      paymentMethod: sale.payment_method || 'CASH',
      cashierName: sale.cashier_name || 'Thu ngân',
      storeName: user.storeName,
      storeAddress: user.storeAddress,
    });
  };

  const changeMenu = (tab: DashboardTab) => {
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'POS') navigate('/pos');
    else if (tab === 'INVENTORY') navigate('/inventory');
    else if (tab === 'STORE_ORDERS') navigate('/store/orders');
  };

  return <DashboardShell user={user} activeMenu="STATISTIC" onSelectMenu={changeMenu} onLogout={onLogout}>
    <div className="mx-auto w-full max-w-7xl space-y-8 pb-8">
      <section className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">Báo cáo cửa hàng</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-800">Doanh thu & hoạt động</h1>
          <p className="mt-1 text-sm text-slate-500">Theo dõi bán hàng, nhập hàng và tồn kho trong kỳ.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {rangeOptions.map((option) => <button key={option.value} type="button" onClick={() => { setRange(option.value); setHistoryPage(1); }} className={`rounded-lg px-3 py-2 text-sm transition ${range === option.value ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>{option.label}</button>)}
          </div>
          <button type="button" onClick={() => { setRange('CUSTOM'); setHistoryPage(1); }} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${range === 'CUSTOM' ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>Khoảng ngày</button>
        </div>
      </section>

      {range === 'CUSTOM' && <section className="flex flex-wrap items-end gap-3 border-b border-slate-200 pb-5">
        <label className="grid gap-1 text-sm text-slate-600">Từ ngày<input type="date" value={startDay} onChange={(event) => { setStartDay(event.target.value); setHistoryPage(1); }} className="rounded-lg border border-slate-200 px-3 py-2 text-slate-800 outline-none focus:border-blue-400" /></label>
        <label className="grid gap-1 text-sm text-slate-600">Đến ngày<input type="date" value={endDay} onChange={(event) => { setEndDay(event.target.value); setHistoryPage(1); }} className="rounded-lg border border-slate-200 px-3 py-2 text-slate-800 outline-none focus:border-blue-400" /></label>
      </section>}

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><span>{error}</span><button type="button" onClick={() => void loadReport()} className="inline-flex shrink-0 items-center gap-2 font-medium">Thử lại</button></div>}

      <section className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-4 sm:px-5">
        <SectionHeading title="Tổng quan" subtitle="Các chỉ số chính trong kỳ đã chọn" />
        <div className="grid gap-0 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Doanh thu sau giảm giá" value={currency(revenue)} note={revenueNote} loading={loading} />
        <KpiCard label="Chênh lệch bán - nhập" value={currency(periodDifference)} note="Doanh thu bán trừ tiền nhập đã nhận trong kỳ" loading={loading} />
        <KpiCard label="Đơn bán & trung bình/đơn" value={`${number(orderCount)} đơn`} note={`TB ${currency(averageOrder)} / đơn · Giảm ${currency(moneyValue(financial?.total_discount))}`} loading={loading} />
        <KpiCard label="Tiền nhập hàng đã nhận" value={currency(purchaseCost)} note={`Tồn kho hiện tại ${number(operations?.total_stock_quantity ?? 0)} sản phẩm`} loading={loading} />
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-start justify-between gap-3"><SectionHeading title="Doanh thu theo thời gian" subtitle={`${chartCaption} trong kỳ đã chọn · Di chuột lên cột để xem số đơn`} /><span className="shrink-0 pt-1 text-sm font-medium text-slate-600">Tổng {currency(revenue)}</span></div>
          <RevenueChart data={chart} loading={loading} />
      </section>

      <section className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-4 sm:p-5">
        <CategoryChart data={categories} loading={loading} />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="mb-3 flex items-start justify-between"><SectionHeading title="Sản phẩm bán chạy" subtitle="Xếp theo số lượng bán" /><span className="pt-1 text-xs text-slate-500">Top {products.length}</span></div>
          {products.length ? (
            <div className="max-h-[34rem] divide-y divide-slate-100 overflow-y-auto pr-1">
              {products.map((product, index) => (
                <div key={product.id} className="flex items-center gap-3 py-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{product.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {product.category} · Tồn {number(product.stock)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-800">
                      {number(product.sold_count)} {product.unit}
                    </p>
                    <p className="text-xs text-slate-500">
                      {currency(moneyValue(product.revenue))}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyMessage text="Chưa có dữ liệu sản phẩm bán trong kỳ." />
          )}
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-4 sm:p-5">
          <LowStockCard
            items={operations?.low_stock_items ?? []}
            loading={loading}
            onOpenInventory={() => navigate('/inventory')}
          />
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 p-4 sm:p-5">
          <div>
            <SectionHeading
              title="Lịch sử giao dịch"
              subtitle={
                historyTab === 'SALES'
                  ? `${number(history?.total ?? 0)} hóa đơn bán trong kỳ`
                  : `${number(purchaseHistory.length)} lần nhập hàng trong kỳ`
              }
            />
            <div className="mt-3 inline-flex rounded-lg border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => {
                  setHistoryTab('SALES');
                  setHistoryPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm ${
                  historyTab === 'SALES'
                    ? 'bg-blue-50 font-medium text-blue-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Bán hàng
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistoryTab('PURCHASES');
                  setHistoryPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-sm ${
                  historyTab === 'PURCHASES'
                    ? 'bg-emerald-50 font-medium text-emerald-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Nhập hàng
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportSalesCsv()}
              disabled={loading || historyLoading || exportingSales || (history?.total ?? 0) === 0}
              className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exportingSales ? 'Đang xuất...' : 'Xuất CSV bán hàng POS'}
            </button>
            <button
              type="button"
              onClick={handleExportPurchasesCsv}
              disabled={loading || purchaseHistory.length === 0}
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Xuất CSV nhập hàng
            </button>
          </div>
        </div>
        {historyTab === 'SALES' ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Mã hóa đơn</th>
                    <th className="px-5 py-3">Thời gian</th>
                    <th className="px-5 py-3">Thu ngân</th>
                    <th className="px-5 py-3 text-right">Giảm giá</th>
                    <th className="px-5 py-3 text-right">Tổng tiền</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history?.items.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono font-medium text-slate-800">
                        {formatShortOrderCode(sale.id)}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {new Date(sale.created_at).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{sale.cashier_name || '—'}</td>
                      <td className="px-5 py-3 text-right text-slate-600">
                        {currency(sale.discount_amount)}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-800">
                        {currency(sale.total_amount)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              setSelectedSale(await statisticService.getSalesOrderDetail(sale.id));
                            } catch {
                              setSelectedSale(sale);
                            }
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-white"
                        >
                          Chi tiết
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {history?.items.length === 0 && (
                <EmptyMessage text="Chưa có hóa đơn trong khoảng thời gian này." />
              )}
            </div>
            <HistoryPagination
              page={history?.page ?? 1}
              totalPages={history?.total_pages ?? 1}
              disabled={loading || historyLoading}
              onChange={setHistoryPage}
            />
          </>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Mã phiếu</th>
                    <th className="px-5 py-3">Thời gian nhập</th>
                    <th className="px-5 py-3">Nhà cung cấp</th>
                    <th className="px-5 py-3">Sản phẩm</th>
                    <th className="px-5 py-3 text-right">Tổng tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiblePurchaseHistory.map((item) => (
                    <tr key={`${item.purchase_type}-${item.id}`} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-800">
                        {item.order_code}
                        <span
                          className={`ml-2 rounded-md px-2 py-1 text-[11px] ${
                            item.purchase_type === 'MANUAL'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {item.purchase_type === 'MANUAL' ? 'Thủ công' : 'Đơn xưởng'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {new Date(item.created_at).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{item.supplier_name}</td>
                      <td
                        className="max-w-sm truncate px-5 py-3 text-slate-600"
                        title={item.item_summary}
                      >
                        {item.item_summary}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-800">
                        {currency(item.total_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {purchaseHistory.length === 0 && (
                <EmptyMessage text="Chưa có lần nhập hàng nào trong khoảng thời gian này." />
              )}
            </div>
            <HistoryPagination
              page={historyPage}
              totalPages={purchaseTotalPages}
              disabled={loading}
              onChange={setHistoryPage}
            />
          </>
        )}
      </section>
    </div>

    {selectedSale && <SalesDetailModal sale={selectedSale} onClose={() => setSelectedSale(null)} onPrint={() => openReceipt(selectedSale)} />}
    <ReceiptPreviewModal order={receipt} isOpen={Boolean(receipt)} onClose={() => setReceipt(null)} onNewOrder={() => setReceipt(null)} />
  </DashboardShell>;
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) { return <div><h2 className="text-base font-semibold text-slate-800">{title}</h2><p className="mt-1 text-sm text-slate-500">{subtitle}</p></div>; }

function KpiCard({ label, value, note, loading }: { label: string; value: string; note: string; loading: boolean }) {
  return <div className="border-b border-slate-100 py-4 sm:px-4 xl:border-b-0 xl:border-l first:xl:border-l-0"><div className="flex items-center justify-between gap-3"><span className="text-sm text-slate-500">{label}</span></div>{loading ? <div className="mt-3 h-7 w-36 animate-pulse rounded bg-slate-100" /> : <p className="mt-3 truncate text-xl font-semibold text-slate-800" title={value}>{value}</p>}<p className="mt-1.5 truncate text-xs text-slate-500" title={note}>{note}</p></div>;
}

interface SeriesPoint { label: string; revenue: number; orders: number }

function RevenueChart({ data, loading }: { data: SeriesPoint[]; loading: boolean }) {
  if (loading) return <div className="h-64 animate-pulse rounded-xl bg-slate-50" />;
  if (!data.length) return <EmptyMessage text="Chưa có dữ liệu để vẽ biểu đồ." />;
  const width = 760; const height = 230; const left = 54; const right = 12; const top = 12; const bottom = 34;
  const plotWidth = width - left - right; const plotHeight = height - top - bottom;
  const maximum = Math.max(1, ...data.map((point) => point.revenue));
  const groupWidth = plotWidth / data.length; const barWidth = Math.max(3, Math.min(22, groupWidth * 0.52));
  const labelEvery = Math.max(1, Math.ceil(data.length / 8));
  return <div className="overflow-x-auto rounded-lg bg-slate-50/80 px-2 py-3"><svg viewBox={`0 0 ${width} ${height}`} className="h-64 min-w-[620px] w-full" role="img" aria-label="Biểu đồ doanh thu theo thời gian">
    {[0, 1, 2, 3].map((tick) => { const y = top + plotHeight * tick / 3; return <g key={tick}><line x1={left} x2={width - right} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" /><text x={left - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 0 }).format(maximum * (1 - tick / 3))}</text></g>; })}
    {data.map((point, index) => { const x = left + groupWidth * index + (groupWidth - barWidth) / 2; const barHeight = point.revenue / maximum * plotHeight; return <g key={`${point.label}-${index}`}><rect x={x} y={top + plotHeight - barHeight} width={barWidth} height={Math.max(2, barHeight)} rx="4" fill="#93c5fd"><title>{`${point.label}: ${currency(point.revenue)} · ${point.orders} đơn`}</title></rect>{index % labelEvery === 0 && <text x={x + barWidth / 2} y={height - 10} textAnchor="middle" fill="#64748b" fontSize="10">{point.label}</text>}</g>; })}
  </svg><div className="mt-2 flex items-center gap-2 text-xs text-slate-500"><span className="h-2.5 w-2.5 rounded-sm bg-blue-300" />Doanh thu <span className="ml-auto">Di chuột lên cột để xem số đơn và doanh thu</span></div></div>;
}

function CategoryChart({
  data,
  loading,
}: {
  data: CategoryDistributionData | null;
  loading: boolean;
}) {
  const categories = data?.categories ?? [];
  const colors = ['#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#fb7185', '#22d3ee', '#94a3b8'];
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const segments = categories.slice(0, 7).reduce<
    Array<{
      category: CategoryDistributionData['categories'][number];
      color: string;
      dash: string;
      offset: number;
    }>
  >((acc, category, index) => {
    const prevEnd = acc.length > 0 ? acc[acc.length - 1].offset + parseFloat(acc[acc.length - 1].dash) : 0;
    const length = (circumference * Math.min(100, Math.max(0, category.percent))) / 100;
    acc.push({
      category,
      color: colors[index % colors.length],
      dash: `${length} ${circumference - length}`,
      offset: prevEnd,
    });
    return acc;
  }, []);

  return (
    <div>
      <SectionHeading title="Phân bổ ngành hàng" subtitle="Tỷ trọng số mặt hàng đã bán trong kỳ" />
      {loading ? (
        <div className="mt-5 h-40 animate-pulse rounded-lg bg-slate-50" />
      ) : segments.length ? (
        <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
          <svg
            viewBox="0 0 160 160"
            className="h-40 w-40 shrink-0 -rotate-90"
            role="img"
            aria-label="Biểu đồ phân bổ ngành hàng"
          >
            <circle cx="80" cy="80" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="24" />
            {segments.map(({ category, color, dash, offset }) => (
              <circle
                key={category.name}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth="24"
                strokeDasharray={dash}
                strokeDashoffset={-offset}
              >
                <title>{`${category.name}: ${category.percent}%`}</title>
              </circle>
            ))}
          </svg>
          <div className="grid w-full gap-x-8 gap-y-3 sm:grid-cols-2">
            {segments.map(({ category, color }) => (
              <div key={category.name} className="flex items-center gap-2 text-sm">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="min-w-0 flex-1 truncate text-slate-600">{category.name}</span>
                <span className="font-medium text-slate-700">{category.percent}%</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <EmptyMessage text="Chưa có dữ liệu ngành hàng." />
      )}
    </div>
  );
}

function LowStockCard({
  items,
  loading,
  onOpenInventory,
}: {
  items: LowStockItem[];
  loading: boolean;
  onOpenInventory: () => void;
}) {
  return (
    <div>
      <div>
        <h2 className="text-base font-semibold text-slate-800">Hàng sắp hết</h2>
        <p className="mt-1 text-sm text-slate-500">Cần kiểm tra và lên kế hoạch nhập</p>
      </div>
      {loading ? (
        <div className="mt-4 h-40 animate-pulse rounded-lg bg-slate-50" />
      ) : items.length ? (
        <div className="mt-3 divide-y divide-slate-100">
          {items.slice(0, 6).map((item) => (
            <div key={item.product_id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-700">{item.product_name}</p>
                <p className="text-xs text-slate-500">Mã {item.barcode || '—'}</p>
              </div>
              <span className="shrink-0 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                Còn {item.quantity} / ngưỡng {item.low_stock_threshold}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyMessage text="Không có mặt hàng nào chạm ngưỡng tồn kho." />
      )}
      <button
        type="button"
        onClick={onOpenInventory}
        className="mt-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
      >
        Mở quản lý kho
      </button>
    </div>
  );
}

function EmptyMessage({ text }: { text: string }) {
  return <div className="px-4 py-12 text-center text-sm text-slate-500">{text}</div>;
}

function HistoryPagination({
  page,
  totalPages,
  disabled,
  onChange,
}: {
  page: number;
  totalPages: number;
  disabled: boolean;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
      <span>
        Trang {page} / {totalPages}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1 || disabled}
          onClick={() => onChange(Math.max(1, page - 1))}
          className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
        >
          Trước
        </button>
        <button
          type="button"
          disabled={page >= totalPages || disabled}
          onClick={() => onChange(page + 1)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
        >
          Sau
        </button>
      </div>
    </div>
  );
}

function SalesDetailModal({
  sale,
  onClose,
  onPrint,
}: {
  sale: SalesHistoryItem;
  onClose: () => void;
  onPrint: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-detail-title"
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="sale-detail-title" className="font-semibold text-slate-800">
              Chi tiết hóa đơn
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {formatShortOrderCode(sale.id)} · {new Date(sale.created_at).toLocaleString('vi-VN')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            ×
          </button>
        </div>
        <div className="mt-4 divide-y divide-slate-100">
          {sale.items.map((item) => (
            <div
              key={`${item.product_id}-${item.barcode}`}
              className="flex justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-medium text-slate-700">{item.product_name}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {item.quantity} × {currency(item.unit_price)}
                </p>
              </div>
              <span className="font-medium text-slate-700">{currency(item.subtotal)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between text-slate-500">
            <span>Giảm giá</span>
            <span>{currency(sale.discount_amount)}</span>
          </div>
          <div className="flex justify-between font-semibold text-slate-800">
            <span>Tổng thanh toán</span>
            <span>{currency(sale.total_amount)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onPrint}
          className="mt-5 w-full rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
        >
          In lại hóa đơn
        </button>
      </section>
    </div>
  );
}
