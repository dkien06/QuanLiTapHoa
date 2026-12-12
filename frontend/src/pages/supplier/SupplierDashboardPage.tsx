import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { SupplierDashboard } from '../../components/supplier/SupplierDashboard';

interface SupplierDashboardPageProps {
  user: User;
  onLogout: () => void;
}

export function SupplierDashboardPage({ user, onLogout }: SupplierDashboardPageProps) {
  const navigate = useNavigate();
  const [activeMenu, setActiveMenu] = useState<DashboardTab>('OVERVIEW');

  const selectMenu = (tab: DashboardTab) => {
    if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'CATALOG') navigate('/supplier/inventory');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else setActiveMenu(tab);
  };

  return (
    <DashboardShell
      user={user}
      activeMenu={activeMenu}
      onSelectMenu={selectMenu}
      onLogout={onLogout}
    >
      <SupplierDashboard
        user={user}
        activeMenu={activeMenu}
        onSelectMenu={selectMenu}
      />
    </DashboardShell>
  );
}
