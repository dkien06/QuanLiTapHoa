import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { authService } from './services/authService';

const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PosPage = lazy(() => import('./pages/store/PosPage').then((m) => ({ default: m.PosPage })));
const InventoryPage = lazy(() => import('./pages/store/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const SupplierOrdersPage = lazy(() => import('./pages/supplier/SupplierOrdersPage').then((m) => ({ default: m.SupplierOrdersPage })));
const StoreOrdersPage = lazy(() => import('./pages/store/StoreOrdersPage').then((m) => ({ default: m.StoreOrdersPage })));
const SupplierNewProductPage = lazy(() => import('./pages/supplier/SupplierNewProductPage').then((m) => ({ default: m.SupplierNewProductPage })));
const StoreStatisticPage = lazy(() => import('./pages/store/StoreStatisticPage').then((m) => ({ default: m.StoreStatisticPage })));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const StaffManagementPage = lazy(() => import('./pages/staff/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage })));

function PageLoader() {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center text-xs text-slate-400">
      Đang tải trang...
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoader />}>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/statistic"
          element={
            <ProtectedRoute>
              <StoreStatisticRoute />
            </ProtectedRoute>
          }
        />
        <Route
          path="/pos"
          element={
            <ProtectedRoute>
              <PosPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventory"
          element={
            <ProtectedRoute>
              <InventoryPage />
            </ProtectedRoute>
          }
        />
        <Route path="/supplier/inventory" element={<ProtectedRoute><InventoryPage /></ProtectedRoute>} />
        <Route path="/supplier/orders" element={<ProtectedRoute><SupplierOrdersPage /></ProtectedRoute>} />
        <Route path="/supplier/products/new" element={<ProtectedRoute><SupplierNewProductPage /></ProtectedRoute>} />
        <Route path="/supplier/production" element={<ProtectedRoute><Navigate to="/supplier/products/new?mode=production" replace /></ProtectedRoute>} />
        <Route path="/store/orders" element={<ProtectedRoute><StoreOrdersPage /></ProtectedRoute>} />
        <Route path="/staff" element={<ProtectedRoute><StaffManagementPage /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
        {/* Default route redirects to /dashboard (which redirects to /login if not logged in) */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        {/* Catch all wildcards redirect to /dashboard */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

function StoreStatisticRoute() {
  const navigate = useNavigate();
  const user = authService.getStoredUser();
  if (!user || user.storeType !== 'GROCERY' || user.role !== 'OWNER') {
    return <Navigate to="/dashboard" replace />;
  }
  const handleLogout = () => {
    authService.logout();
    navigate('/login', { replace: true });
  };
  return <StoreStatisticPage user={user} onLogout={handleLogout} />;
}

export default App;
