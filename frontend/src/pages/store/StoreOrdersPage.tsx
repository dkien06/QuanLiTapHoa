import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { PurchaseOrderList } from '../../components/inventory/PurchaseOrderList';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';

export function StoreOrdersPage() {
  const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
  const isStaff = user.role === 'STAFF';
  const navigate = useNavigate();
  const [notice, setNotice] = useState('');
  const [active] = useState<DashboardTab>('STORE_ORDERS');

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'STATISTIC') navigate('/statistic');
    else if (tab === 'POS') navigate('/pos');
    else if (tab === 'INVENTORY') navigate('/inventory');
    else if (tab === 'STAFF') navigate('/staff');
    else if (tab === 'SETTINGS') navigate('/settings');
  };

  const logout = () => {
    authService.logout();
    navigate('/login');
  };

  return (
    <DashboardShell
      user={user}
      activeMenu={active}
      onSelectMenu={selectMenu}
      onLogout={logout}
    >
      <div className="space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">
            Cửa hàng · {isStaff ? 'Nhận đơn hàng' : 'Đơn nhập hàng'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {isStaff ? 'Nhận đơn hàng đang giao tới' : 'Theo dõi trạng thái đơn'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isStaff
              ? 'Kiểm tra các đơn đang giao tới cửa hàng và bấm xác nhận khi đã nhận đủ hàng.'
              : 'Theo dõi tiến độ đơn từ xưởng và xác nhận nhận hàng để cập nhật tồn kho.'}
          </p>
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            Đã nhận đơn {notice} và cập nhật tồn kho.
          </div>
        )}
        <PurchaseOrderList
          trackingMode
          initialStatus={isStaff ? 'SHIPPING' : 'PENDING'}
          allowedStatuses={isStaff ? ['SHIPPING'] : undefined}
          onOrderReceivedSuccess={setNotice}
        />
      </div>
    </DashboardShell>
  );
}
