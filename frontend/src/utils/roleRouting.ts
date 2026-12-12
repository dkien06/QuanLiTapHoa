import type { User } from '../types/auth';

/**
 * Trang chủ mặc định theo loại hình cửa hàng và vai trò:
 * - OWNER (GROCERY & SUPPLIER) -> /dashboard
 * - GROCERY + STAFF -> /pos
 * - SUPPLIER + STAFF -> /supplier/orders
 */
export function getDefaultRoute(user: User | null | undefined): string {
  if (!user) return '/login';
  if (user.role === 'OWNER') return '/dashboard';
  return user.storeType === 'SUPPLIER' ? '/supplier/orders' : '/pos';
}

/**
 * Kiểm tra người dùng hiện tại có quyền truy cập đường dẫn (kèm query string) hay không.
 */
export function canAccessRoute(
  user: User | null | undefined,
  pathname: string,
  search: string = '',
): boolean {
  if (!user) return false;

  const isOwner = user.role === 'OWNER';
  const isGrocery = user.storeType === 'GROCERY';
  const isSupplier = user.storeType === 'SUPPLIER';

  // Trang Cài đặt cho phép cả OWNER và STAFF (Tab 2 & Tab 3 ẩn với STAFF bên trong SettingsPage)
  if (pathname === '/settings') {
    return true;
  }

  // Các trang quản trị chỉ dành cho OWNER (cả GROCERY & SUPPLIER)
  if (pathname === '/dashboard' || pathname === '/staff') {
    return isOwner;
  }

  // Các trang của GROCERY
  if (pathname === '/statistic' || pathname === '/inventory') {
    return isGrocery && isOwner;
  }
  if (pathname === '/pos' || pathname === '/store/orders') {
    return isGrocery;
  }

  // Các trang của SUPPLIER
  if (pathname === '/supplier/inventory') {
    return isSupplier && isOwner;
  }
  if (pathname === '/supplier/orders' || pathname === '/supplier/production') {
    return isSupplier;
  }
  if (pathname === '/supplier/products/new') {
    if (!isSupplier) return false;
    if (isOwner) return true;
    const params = new URLSearchParams(search);
    return params.get('mode') === 'production';
  }

  return false;
}
