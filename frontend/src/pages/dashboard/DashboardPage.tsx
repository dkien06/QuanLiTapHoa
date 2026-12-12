import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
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

  return currentUser.storeType === 'SUPPLIER' ? (
    <SupplierDashboardPage user={currentUser} onLogout={handleLogout} />
  ) : (
    <StoreDashboardPage user={currentUser} onLogout={handleLogout} />
  );
}
