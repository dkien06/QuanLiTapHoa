import React from 'react';
import type { DashboardTab } from './Sidebar';
import type { User } from '../../types/auth';
import { NotificationDropdown } from '../notifications/NotificationDropdown';

interface HeaderProps {
  activeMenu: DashboardTab;
  user?: User;
}

export const Header: React.FC<HeaderProps> = ({ activeMenu, user }) => {
  const getTitle = () => {
    if (activeMenu === 'SETTINGS') {
      return 'Cài Đặt & Thông Tin Cá Nhân';
    }
    if (activeMenu === 'STAFF') {
      return 'Quản Lý Nhân Viên';
    }
    if (user?.storeType === 'SUPPLIER') {
      if (activeMenu === 'SUPPLIER_ORDERS') {
        return user.role === 'STAFF' ? 'Chuẩn Bị Đơn Hàng' : 'Đơn hàng cần giao';
      }
      if (activeMenu === 'SUPPLIER_PRODUCTION') return 'Sản xuất lô mới';
      if (activeMenu === 'NEW_PRODUCT') return 'Tạo mặt hàng mới';
      if (activeMenu === 'CATALOG') return 'Kho thành phẩm & Danh mục sỉ';
      return 'Bảng Điều Khiển Nhà Cung Ứng';
    }
    switch (activeMenu) {
      case 'OVERVIEW':
        return 'Bảng Điều Khiển & Thống Kê';
      case 'STATISTIC':
        return 'Báo Cáo Thống Kê';
      case 'POS':
        return 'Màn Hình Bán Hàng (Thu Ngân POS)';
      case 'INVENTORY':
        return 'Quản Lý Danh Mục & Nhập Xuất Kho';
      case 'STORE_ORDERS':
        return user?.role === 'STAFF' ? 'Nhận Đơn Hàng' : 'Theo Dõi Đơn Hàng';
      default:
        return 'Bảng Điều Khiển';
    }
  };

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0">
      <div>
        <h2 className="text-lg font-bold text-slate-900 leading-tight">{getTitle()}</h2>
        <p className="text-xs text-slate-500">{new Date().toLocaleDateString('vi-VN')}</p>
      </div>

      <div className="flex items-center">
        <NotificationDropdown user={user} />
      </div>
    </header>
  );
};
