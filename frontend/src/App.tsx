import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { PosPage } from './pages/store/PosPage';
import { InventoryPage } from './pages/store/InventoryPage';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { SupplierOrdersPage } from './pages/supplier/SupplierOrdersPage';
import { StoreOrdersPage } from './pages/store/StoreOrdersPage';
import { SupplierNewProductPage } from './pages/supplier/SupplierNewProductPage';
import { StoreStatisticPage } from './pages/store/StoreStatisticPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { StaffManagementPage } from './pages/staff/StaffManagementPage';
import { authService } from './services/authService';

function App() {
  return (
    <BrowserRouter>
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
