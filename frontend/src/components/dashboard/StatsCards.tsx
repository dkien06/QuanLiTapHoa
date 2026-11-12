import React from 'react';
import { DollarSign, TrendingUp, Layers, PackageCheck, AlertTriangle, ShieldAlert } from 'lucide-react';
import type { FinancialSummary, OperationsSummary } from '../../types/analytics';
import { StatCard } from './StatCard';

interface StatsCardsProps {
  financial?: FinancialSummary | null;
  operations?: OperationsSummary | null;
  loading?: boolean;
}

const formatCurrency = (amount: string | number | undefined): string => {
  if (amount === undefined || amount === null) return '0 đ';
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  return Number.isNaN(num) ? '0 đ' : `${new Intl.NumberFormat('vi-VN').format(num)} đ`;
};
const formatNumber = (num: number | undefined): string => num === undefined || Number.isNaN(num) ? '0' : new Intl.NumberFormat('vi-VN').format(num);

export const StatsCards: React.FC<StatsCardsProps> = ({ financial, operations, loading = false }) => {
  const lowStockNames = operations?.low_stock_items?.length
    ? operations.low_stock_items.slice(0, 3).map((item) => item.product_name).join(', ')
    : 'Kho hàng an toàn';
  const lowStockCount = operations?.low_stock_count ?? 0;

  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {loading ? [0, 1, 2, 3].map((item) => <StatCard key={item} label="Đang tải" icon={<span />} loading />) : <>
      <StatCard label="Tổng Doanh Thu" icon={<DollarSign className="h-4 w-4" />} tone="blue">
        <p className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(financial?.total_revenue)}</p>
        <div className="mt-2 flex flex-col gap-0.5 text-xs"><div className="flex items-center space-x-1.5 font-semibold text-emerald-600"><TrendingUp className="h-3.5 w-3.5" /><span>Lợi nhuận: {formatCurrency(financial?.total_profit)}</span>{financial?.profit_margin !== undefined && financial.profit_margin > 0 && <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[11px] text-emerald-700">{financial.profit_margin}%</span>}</div><div className="text-[11px] text-slate-400">Vốn: {formatCurrency(financial?.total_cost)}</div></div>
      </StatCard>
      <StatCard label="Sản Phẩm Khác Nhau Đã Bán" icon={<Layers className="h-4 w-4" />} tone="indigo">
        <div className="mt-3 flex items-baseline space-x-2"><p className="text-2xl font-bold text-slate-900">{formatNumber(operations?.total_distinct_products_sold)}</p><span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-600">Mặt hàng</span></div>
        <p className="mt-2 truncate text-xs text-slate-500">Tổng tồn kho: <span className="font-semibold text-slate-700">{formatNumber(operations?.total_stock_quantity)}</span> sản phẩm</p>
      </StatCard>
      <StatCard label="Tổng Đơn Đã Bán" icon={<PackageCheck className="h-4 w-4" />} tone="emerald">
        <p className="mt-3 text-2xl font-bold text-slate-900">{formatNumber(operations?.total_orders_sold)} đơn</p><p className="mt-2 flex items-center space-x-1 text-xs font-semibold text-emerald-600">Hoàn tất thành công</p>
      </StatCard>
      <StatCard label="Cảnh Báo Tồn Kho" icon={lowStockCount > 0 ? <AlertTriangle className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />} tone={lowStockCount > 0 ? 'amber' : 'emerald'}>
        <div className="mt-3 flex items-baseline space-x-2"><p className={`text-2xl font-bold ${lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{formatNumber(lowStockCount)}</p><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${lowStockCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{lowStockCount > 0 ? 'Cần nhập gấp' : 'An toàn'}</span></div>
        <p className="mt-2 truncate text-xs text-slate-500" title={lowStockNames}>{lowStockNames}</p>
      </StatCard>
    </>}
  </div>;
};
