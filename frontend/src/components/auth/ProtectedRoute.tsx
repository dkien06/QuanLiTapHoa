import React, { useState, useEffect, useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { authService } from '../../services/authService';
import { AlertCircle, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { MOCK_MODE } from '../../mock/mockConfig';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

let lastVerifiedToken: string | null = null;

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const initialToken = localStorage.getItem('token');
  const hasCachedValidSession = Boolean(
    initialToken && initialToken === lastVerifiedToken && authService.getStoredUser(),
  );
  const [isValidating, setIsValidating] = useState(!hasCachedValidSession);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return Boolean(initialToken && authService.getStoredUser());
  });
  const [sessionError, setSessionError] = useState<string | null>(null);

  const verifySession = useCallback(async (forceLoader = false) => {
    const token = localStorage.getItem('token');
    if (!token) {
      lastVerifiedToken = null;
      setIsAuthenticated(false);
      setSessionError(null);
      setIsValidating(false);
      return;
    }

    if (token === lastVerifiedToken && authService.getStoredUser() && !forceLoader) {
      setIsAuthenticated(true);
      setSessionError(null);
      setIsValidating(false);
      return;
    }

    setIsValidating(true);
    setSessionError(null);

    try {
      const user = await authService.getCurrentUser();
      if (user) {
        lastVerifiedToken = token;
        setIsAuthenticated(true);
      } else {
        lastVerifiedToken = null;
        setIsAuthenticated(false);
      }
    } catch (error: unknown) {
      // Lỗi mạng hoặc máy chủ (5xx): giữ nguyên trạng thái để tránh vòng lặp redirect với /login
      setIsAuthenticated(false);
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Không thể kết nối tới máy chủ để xác thực phiên đăng nhập.';
      setSessionError(message);
    } finally {
      setIsValidating(false);
    }
  }, []);

  useEffect(() => {
    void verifySession();
  }, [verifySession]);

  if (isValidating) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <p className="text-xs text-slate-400">Đang kiểm tra phiên làm việc...</p>
      </div>
    );
  }

  if (sessionError) {
    return (
      <main className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <section className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-800 p-6 text-white shadow-xl space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-bold">Không thể xác thực phiên làm việc</h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{sessionError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void verifySession(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
            <button
              type="button"
              onClick={() => {
                lastVerifiedToken = null;
                authService.logout();
                navigate('/login', { replace: true });
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-700/60 hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Keep store and supplier access scoped to their account type.
  if (location.pathname.startsWith('/supplier/')) {
    const user = authService.getStoredUser();
    if (user?.storeType !== 'SUPPLIER' || user.role !== 'OWNER') return <Navigate to="/dashboard" replace />;
  }
  if (location.pathname.startsWith('/store/')) {
    const user = authService.getStoredUser();
    if (user?.storeType !== 'GROCERY') return <Navigate to="/dashboard" replace />;
  }
  if (!MOCK_MODE && !location.pathname.startsWith('/supplier/') && location.pathname !== '/dashboard' && location.pathname !== '/statistic' && location.pathname !== '/pos' && location.pathname !== '/inventory' && location.pathname !== '/store/orders') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <section className="max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">API chưa sẵn sàng cho màn hình này</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            MOCK_MODE đang tắt nên ứng dụng không dùng dữ liệu mẫu. Dashboard vẫn tải dữ liệu qua API;
            Dashboard, POS và xem tồn kho dùng API thật; các thao tác nhập hàng chưa được kết nối trong chế độ này.
          </p>
        </section>
      </main>
    );
  }

  return <>{children}</>;
};
