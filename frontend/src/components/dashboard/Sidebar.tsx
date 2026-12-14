import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import { inventoryService } from '../../services/inventoryService';
import { MOCK_MODE, MOCK_DEFAULT_USER } from '../../mock/mockConfig';

export type DashboardTab = 'OVERVIEW' | 'STATISTIC' | 'POS' | 'INVENTORY' | 'SUPPLIER_ORDERS' | 'SUPPLIER_PRODUCTION' | 'STORE_ORDERS' | 'NEW_PRODUCT' | 'CATALOG' | 'STAFF' | 'SETTINGS';

interface SidebarProps {
  user: User;
  activeMenu: DashboardTab;
  onSelectMenu: (menu: DashboardTab) => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ user, activeMenu, onSelectMenu, onLogout }) => {
  const navigate = useNavigate();
  const lowStockCount = MOCK_MODE && user.storeType === 'GROCERY' ? inventoryService.getInventoryStats().lowStockCount : 0;
  const menuClass = (tab: DashboardTab) =>
    `w-full flex items-center justify-between border-l-2 rounded-r-lg px-3 py-2.5 text-sm transition ${
      activeMenu === tab
        ? 'border-blue-500 bg-slate-800/90 text-white font-semibold'
        : 'border-transparent text-slate-300 font-medium hover:bg-slate-800/50 hover:text-white'
    }`;

  const roleLabel =
    user.storeType === 'SUPPLIER'
      ? (user.role === 'STAFF' ? 'Nhân viên' : 'Nhà cung cấp')
      : (user.role === 'STAFF' ? 'Nhân viên' : 'Chủ tiệm');

  return (
    <aside className="w-full shrink-0 border-r border-slate-800 bg-slate-900 text-white md:flex md:w-64 md:flex-col">
      <div className="border-b border-slate-800 px-4 py-4">
        <h1 className="text-sm font-bold tracking-tight text-white">
          {user.storeType === 'SUPPLIER' ? 'Quản lý Nhà cung ứng' : 'Quản lý Tạp hóa'}
        </h1>
        <p className="mt-0.5 text-xs text-slate-400">
          {user.storeType === 'SUPPLIER' ? 'Sản xuất & Giao hàng' : 'Bán lẻ & Quản lý Kho'}
        </p>
      </div>

      <button
        type="button"
        onClick={() => navigate('/settings')}
        title="Mở Cài đặt & Thông tin cá nhân"
        className="mx-3 my-3 block w-[calc(100%-1.5rem)] rounded-lg border border-slate-800 bg-slate-800/60 px-3 py-2.5 text-left transition hover:border-slate-700 hover:bg-slate-800 cursor-pointer"
      >
        <p className="truncate text-sm font-semibold text-white">
          {user.storeName || MOCK_DEFAULT_USER.storeName}
        </p>
        <p className="mt-0.5 truncate text-xs text-slate-400">
          {user.fullName} · {roleLabel}
        </p>
        {user.storeAddress && (
          <p className="mt-1 truncate text-[11px] text-slate-500">{user.storeAddress}</p>
        )}
      </button>

      <nav className="flex-1 space-y-1 px-3 py-2">
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Danh mục
        </p>
        {user.storeType === 'SUPPLIER' ? (
          user.role === 'OWNER' ? <>
            <button type="button" onClick={() => onSelectMenu('OVERVIEW')} className={menuClass('OVERVIEW')}><span>Tổng quan</span></button>
            <button type="button" onClick={() => navigate('/supplier/orders')} className={menuClass('SUPPLIER_ORDERS')}><span>Đơn cần giao</span></button>
            <button type="button" onClick={() => onSelectMenu('NEW_PRODUCT')} className={menuClass('NEW_PRODUCT')}><span>Tạo mặt hàng mới</span></button>
            <button type="button" onClick={() => navigate('/supplier/inventory')} className={menuClass('CATALOG')}><span>Kho & Điều chỉnh</span></button>
            <button type="button" onClick={() => navigate('/staff')} className={menuClass('STAFF')}><span>Nhân viên</span></button>
          </> : <>
            <button type="button" onClick={() => navigate('/supplier/orders')} className={menuClass('SUPPLIER_ORDERS')}><span>Chuẩn bị đơn hàng</span></button>
            <button type="button" onClick={() => navigate('/supplier/production')} className={menuClass('SUPPLIER_PRODUCTION')}><span>Sản xuất lô mới</span></button>
          </>
        ) : (
          user.role === 'OWNER' ? <>
            <button type="button" onClick={() => onSelectMenu('OVERVIEW')} className={menuClass('OVERVIEW')}><span>Tổng quan</span></button>
            <button type="button" onClick={() => navigate('/statistic')} className={menuClass('STATISTIC')}><span>Báo cáo chi tiết</span></button>
            <button type="button" onClick={() => navigate('/pos')} className={menuClass('POS')}><span>Bán hàng (POS)</span></button>
            <button type="button" onClick={() => navigate('/inventory')} className={menuClass('INVENTORY')}>
              <span>Quản lý kho</span>
              {lowStockCount > 0 && <span className="text-xs font-mono font-semibold text-amber-400">{lowStockCount}</span>}
            </button>
            <button type="button" onClick={() => navigate('/store/orders')} className={menuClass('STORE_ORDERS')}><span>Theo dõi đơn</span></button>
            <button type="button" onClick={() => navigate('/staff')} className={menuClass('STAFF')}><span>Nhân viên</span></button>
          </> : <>
            <button type="button" onClick={() => navigate('/pos')} className={menuClass('POS')}><span>Bán hàng (POS)</span></button>
            <button type="button" onClick={() => navigate('/store/orders')} className={menuClass('STORE_ORDERS')}><span>Nhận đơn hàng</span></button>
          </>
        )}
        <button type="button" onClick={() => navigate('/settings')} className={menuClass('SETTINGS')}><span>Cài đặt</span></button>
      </nav>

      <div className="border-t border-slate-800 p-3">
        <button type="button" onClick={onLogout} className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10">
          Đăng xuất
        </button>
      </div>
    </aside>
  );
};
