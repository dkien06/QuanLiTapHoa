import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import type {
  CategoryDistributionData,
  FinancialSummary,
  OperationsSummary,
  TopSellingProduct,
} from '../../types/analytics';
import { CategoryDistribution } from '../../components/dashboard/CategoryDistribution';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import { PosPlaceholder } from '../../components/dashboard/PosPlaceholder';
import { QuickActions } from '../../components/dashboard/QuickActions';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { StatsCards } from '../../components/dashboard/StatsCards';
import { TopSellingProducts } from '../../components/dashboard/TopSellingProducts';
import { MOCK_MODE } from '../../mock/mockConfig';
import { analyticsService } from '../../services/analyticsService';
import { InventoryPage } from './InventoryPage';

interface StoreDashboardPageProps {
  user: User;
  onLogout: () => void;
}

type TimeRange = 'TODAY' | 'WEEK' | 'MONTH';

const timeRangeOptions: { value: TimeRange; label: string }[] = [
  { value: 'TODAY', label: 'Hôm nay' },
  { value: 'WEEK', label: 'Tuần này' },
  { value: 'MONTH', label: 'Tháng này' },
];

export function StoreDashboardPage({ user, onLogout }: StoreDashboardPageProps) {
  const navigate = useNavigate();
  const [activeMenu, setActiveMenu] = useState<DashboardTab>('OVERVIEW');
  const [timeRange, setTimeRange] = useState<TimeRange>('MONTH');
  const [financial, setFinancial] = useState<FinancialSummary | null>(null);
  const [operations, setOperations] = useState<OperationsSummary | null>(null);
  const [topProducts, setTopProducts] = useState<TopSellingProduct[]>([]);
  const [categoryDistribution, setCategoryDistribution] = useState<CategoryDistributionData | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  const fetchDashboardMetrics = useCallback(async () => {
    setLoadingMetrics(true);
    setMetricsError(null);

    try {
      const [financialData, operationsData, topProductsData, categoryData] = await Promise.all([
        analyticsService.getFinancialSummary(timeRange),
        analyticsService.getOperationsSummary(timeRange),
        analyticsService.getTopSellingProducts(timeRange, 5),
        analyticsService.getCategoryDistribution(timeRange),
      ]);

      setFinancial(financialData);
      setOperations(operationsData);
      setTopProducts(topProductsData);
      setCategoryDistribution(categoryData);
    } catch (reason) {
      const error = reason as {
        response?: { data?: { detail?: string } };
        message?: string;
      };
      console.error('Lỗi khi tải dữ liệu thống kê:', reason);
      setMetricsError(
        error.response?.data?.detail
          || error.message
          || 'Không thể kết nối đến máy chủ thống kê',
      );
    } finally {
      setLoadingMetrics(false);
    }
  }, [timeRange]);

  useEffect(() => {
    void Promise.resolve().then(() => fetchDashboardMetrics());
  }, [fetchDashboardMetrics]);

  const renderOverview = () => (
    <>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-bold text-slate-800">
            Hiệu Suất Kinh Doanh & Phân Tích Mặt Hàng
          </h3>
          <p className="text-xs text-slate-500">
            Thống kê dữ liệu bán buôn và bán lẻ theo thời gian thực
          </p>
        </div>
        <div className="flex self-start items-center rounded-xl bg-slate-200/80 p-1 text-xs font-semibold sm:self-auto">
          {timeRangeOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setTimeRange(option.value)}
              className={`rounded-lg px-3 py-1.5 transition ${timeRange === option.value ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {metricsError && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <span>⚠️ {metricsError}</span>
          <button
            type="button"
            onClick={() => void fetchDashboardMetrics()}
            className="font-bold underline hover:text-amber-950"
          >
            Thử lại
          </button>
        </div>
      )}

      <StatsCards financial={financial} operations={operations} loading={loadingMetrics} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TopSellingProducts products={topProducts} loading={loadingMetrics} onViewAll={user.role === 'OWNER' ? () => navigate('/statistic') : undefined} />
        </div>
        <CategoryDistribution data={categoryDistribution} loading={loadingMetrics} />
      </div>
      <QuickActions canExportReport={user.role === 'OWNER'} />
    </>
  );

  const renderActivePage = () => {
    if (activeMenu === 'OVERVIEW') return renderOverview();
    if (activeMenu === 'POS') {
      return MOCK_MODE
        ? <PosPlaceholder onBackToOverview={() => setActiveMenu('OVERVIEW')} />
        : <ApiUnavailableMessage feature="bán hàng" />;
    }
    return MOCK_MODE
      ? <InventoryPage embeddedInDashboard />
      : <ApiUnavailableMessage feature="kho" />;
  };

  return (
    <DashboardShell
      user={user}
      activeMenu={activeMenu}
      onSelectMenu={setActiveMenu}
      onLogout={onLogout}
    >
      {renderActivePage()}
    </DashboardShell>
  );
}

function ApiUnavailableMessage({ feature }: { feature: string }) {
  return (
    <section className="rounded-2xl border border-amber-200 bg-white p-6 text-sm text-slate-700">
      API {feature} chưa được triển khai. Ở chế độ API, ứng dụng không dùng dữ liệu mẫu.
    </section>
  );
}
