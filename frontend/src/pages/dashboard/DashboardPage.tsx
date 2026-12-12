import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { getDefaultRoute } from '../../utils/roleRouting';
import { StoreDashboardPage } from '../store/StoreDashboardPage';
import { SupplierDashboardPage } from '../supplier/SupplierDashboardPage';

interface DashboardPageProps {
  user?: User;
  onLogout?: () => void;
}

/** Selects the dashboard page for the active store type. */
export function DashboardPage({ user: initialUser, onLogout: initialOnLogout }: DashboardPageProps) {
  const navigate = useNavigate();
  const [currentUser] = useState<User>(
    () => initialUser || authService.getStoredUser() || MOCK_DEFAULT_USER,
  );

  const handleLogout = () => {
    if (initialOnLogout) {
      initialOnLogout();
      return;
    }
    authService.logout();
    navigate('/login', { replace: true });
  };

  if (currentUser.role === 'STAFF') {
    return <Navigate to={getDefaultRoute(currentUser)} replace />;
  }

  return currentUser.storeType === 'SUPPLIER' ? (
    <SupplierDashboardPage user={currentUser} onLogout={handleLogout} />
  ) : (
    <StoreDashboardPage user={currentUser} onLogout={handleLogout} />
  );
}
