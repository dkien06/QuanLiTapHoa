import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import { Store, ShoppingCart, Boxes, BarChart3, LogOut, MapPin, ClipboardList, PackageCheck, PackagePlus, Settings, Users, Factory } from 'lucide-react';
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
  const menuClass = (tab: DashboardTab) => `w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition ${activeMenu === tab ? 'bg-blue-600 text-white font-semibold shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`;

  return (
    <aside className="w-full shrink-0 border-r border-slate-800 bg-slate-900 text-white md:flex md:w-64 md:flex-col">
      <div className="flex items-center space-x-3 border-b border-slate-800 p-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 shadow-sm"><Store className="h-5 w-5 text-white" /></div>
        <div>
          <h1 className="text-sm font-bold leading-tight tracking-tight">{user.storeType === 'SUPPLIER' ? 'QUẢN LÝ NHÀ CUNG ỨNG' : 'QUẢN LÝ TẠP HÓA'}</h1>
          <span className="text-xs font-medium text-slate-400">{user.storeType === 'SUPPLIER' ? 'Sản xuất & Giao hàng' : 'Bán lẻ & Quản lý Kho'}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => navigate('/settings')}
        title="Mở Cài đặt & Thông tin cá nhân"
        className="mx-3 my-2.5 block w-[calc(100%-1.5rem)] space-y-2 rounded-xl border border-slate-700/70 bg-slate-800/90 p-3 text-left transition hover:border-blue-500/50 hover:bg-slate-800 cursor-pointer"
      >
        <div className="flex items-center space-x-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-500/30 bg-blue-500/20 text-xs font-bold uppercase text-blue-400">{user.fullName?.charAt(0) || 'U'}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{user.fullName}</p><p className="truncate font-mono text-xs text-slate-400">@{user.username}</p></div>
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">{user.role === 'STAFF' ? 'Nhân Viên' : (user.storeType === 'SUPPLIER' ? 'Nhà Cung Cấp' : 'Chủ Tiệm')}</span>
        </div>
        <div className="border-t border-slate-700/60 pt-1.5 text-xs text-slate-300">
          <div className="flex items-center gap-1.5 truncate font-medium text-white"><Store className="h-3.5 w-3.5 shrink-0 text-blue-400" /><span className="truncate">{user.storeName || MOCK_DEFAULT_USER.storeName}</span></div>
          {user.storeAddress && <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-400"><MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" /><span className="truncate">{user.storeAddress}</span></div>}
        </div>
      </button>

      <nav className="flex-1 space-y-1 px-3 py-2">
        <p className="mb-1.5 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Chức Năng Chính</p>
        {user.storeType === 'SUPPLIER' ? (
          user.role === 'OWNER' ? <>
            <button type="button" onClick={() => onSelectMenu('OVERVIEW')} className={menuClass('OVERVIEW')}><BarChart3 className="h-4 w-4" /><span>Tổng quan</span></button>
            <button type="button" onClick={() => navigate('/supplier/orders')} className={menuClass('SUPPLIER_ORDERS')}><ClipboardList className="h-4 w-4" /><span>Đơn cần giao</span></button>
            <button type="button" onClick={() => onSelectMenu('NEW_PRODUCT')} className={menuClass('NEW_PRODUCT')}><PackagePlus className="h-4 w-4" /><span>Tạo mặt hàng mới</span></button>
            <button type="button" onClick={() => navigate('/supplier/inventory')} className={menuClass('CATALOG')}><PackageCheck className="h-4 w-4" /><span>Kho & Điều chỉnh</span></button>
            <button type="button" onClick={() => navigate('/staff')} className={menuClass('STAFF')}><Users className="h-4 w-4" /><span>Nhân viên</span></button>
          </> : <>
            <button type="button" onClick={() => navigate('/supplier/orders')} className={menuClass('SUPPLIER_ORDERS')}><ClipboardList className="h-4 w-4" /><span>Chuẩn bị đơn hàng</span></button>
            <button type="button" onClick={() => navigate('/supplier/production')} className={menuClass('SUPPLIER_PRODUCTION')}><Factory className="h-4 w-4" /><span>Sản xuất lô mới</span></button>
          </>
        ) : (
          user.role === 'OWNER' ? <>
            <button type="button" onClick={() => onSelectMenu('OVERVIEW')} className={menuClass('OVERVIEW')}><BarChart3 className="h-4 w-4" /><span>Tổng Quan & Thống Kê</span></button>
            <button type="button" onClick={() => navigate('/statistic')} className={menuClass('STATISTIC')}><BarChart3 className="h-4 w-4" /><span>Báo Cáo Chi Tiết</span></button>
            <button type="button" onClick={() => navigate('/pos')} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"><span className="flex items-center gap-3"><ShoppingCart className="h-4 w-4 text-blue-400" />Bán Hàng (POS)</span><kbd className="keycap text-slate-800">F2</kbd></button>
            <button type="button" onClick={() => navigate('/inventory')} className={`${menuClass('INVENTORY')} justify-between`}><span className="flex items-center gap-3"><Boxes className="h-4 w-4 text-amber-400" />Quản Lý Kho</span>{lowStockCount > 0 && <span className="rounded-md border border-amber-500/40 bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-amber-300">{lowStockCount} sắp hết</span>}</button>
            <button type="button" onClick={() => navigate('/store/orders')} className={menuClass('STORE_ORDERS')}><ClipboardList className="h-4 w-4" /><span>Theo dõi đơn</span></button>
            <button type="button" onClick={() => navigate('/staff')} className={menuClass('STAFF')}><Users className="h-4 w-4" /><span>Nhân viên</span></button>
          </> : <>
            <button type="button" onClick={() => navigate('/pos')} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"><span className="flex items-center gap-3"><ShoppingCart className="h-4 w-4 text-blue-400" />Bán Hàng (POS)</span><kbd className="keycap text-slate-800">F2</kbd></button>
            <button type="button" onClick={() => navigate('/store/orders')} className={menuClass('STORE_ORDERS')}><ClipboardList className="h-4 w-4" /><span>Nhận đơn hàng</span></button>
          </>
        )}
        <button type="button" onClick={() => navigate('/settings')} className={menuClass('SETTINGS')}><Settings className="h-4 w-4" /><span>Cài đặt</span></button>
      </nav>

      <div className="border-t border-slate-800 p-3"><button type="button" onClick={onLogout} className="flex w-full items-center justify-center space-x-2 rounded-lg px-3 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/15"><LogOut className="h-4 w-4" /><span>Đăng Xuất</span></button></div>
    </aside>
  );
};
