import React, { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Phone,
  Search,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { staffService } from '../../services/staffService';
import type { StaffMember } from '../../types/staff';

interface BannerState {
  type: 'success' | 'error';
  message: string;
}

const formatCreatedDate = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export const StaffManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [user] = useState(() => authService.getStoredUser() || MOCK_DEFAULT_USER);
  const isSupplier = user.storeType === 'SUPPLIER';

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createFullName, setCreateFullName] = useState('');
  const [createUsername, setCreateUsername] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Edit / Reset password modal state
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    const fetchStaff = async () => {
      try {
        const items = await staffService.listStaff();
        if (isCancelled) return;
        setStaffList(items);
        setLoadError(null);
      } catch (error) {
        if (isCancelled) return;
        setLoadError(
          error instanceof Error ? error.message : 'Không thể tải danh sách nhân viên.',
        );
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void fetchStaff();
    return () => {
      isCancelled = true;
    };
  }, [reloadNonce]);

  const handleRetry = () => {
    setIsLoading(true);
    setLoadError(null);
    setReloadNonce((prev) => prev + 1);
  };

  const handleLogout = () => {
    authService.logout();
    navigate('/login', { replace: true });
  };

  const handleSelectMenu = (tab: DashboardTab) => {
    if (tab === 'STAFF') return;
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'STATISTIC') navigate('/statistic');
    else if (tab === 'POS') navigate('/pos');
    else if (tab === 'INVENTORY') navigate('/inventory');
    else if (tab === 'STORE_ORDERS') navigate('/store/orders');
    else if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else if (tab === 'SUPPLIER_PRODUCTION') navigate('/supplier/production');
    else if (tab === 'CATALOG') navigate('/supplier/inventory');
    else if (tab === 'SETTINGS') navigate('/settings');
  };

  const openCreateModal = () => {
    setCreateFullName('');
    setCreateUsername('');
    setCreatePhone('');
    setCreatePassword('');
    setShowCreatePassword(false);
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const openEditModal = (member: StaffMember) => {
    setEditingStaff(member);
    setEditFullName(member.fullName);
    setEditPhone(member.phone || '');
    setEditPassword('');
    setShowEditPassword(false);
    setEditError(null);
  };

  const handleCreateSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);

    const trimmedName = createFullName.trim();
    const trimmedUsername = createUsername.trim();
    if (trimmedName.length < 2) {
      setCreateError('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    if (trimmedUsername.length < 3 || /\s/.test(trimmedUsername)) {
      setCreateError('Tên đăng nhập tối thiểu 3 ký tự và không chứa khoảng trắng.');
      return;
    }
    if (createPassword.length < 6) {
      setCreateError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (new TextEncoder().encode(createPassword).length > 72) {
      setCreateError('Mật khẩu không được vượt quá 72 byte UTF-8.');
      return;
    }

    setIsCreating(true);
    try {
      const created = await staffService.createStaff({
        fullName: trimmedName,
        username: trimmedUsername,
        phone: createPhone.trim() || null,
        password: createPassword,
      });
      setStaffList((prev) => [created, ...prev]);
      setIsCreateOpen(false);
      setBanner({
        type: 'success',
        message: `Đã tạo tài khoản nhân viên "${created.fullName}" (@${created.username}).`,
      });
    } catch (error) {
      setCreateError(
        error instanceof Error ? error.message : 'Không thể tạo tài khoản nhân viên.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingStaff) return;
    setEditError(null);

    const trimmedName = editFullName.trim();
    if (trimmedName.length < 2) {
      setEditError('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    if (editPassword && editPassword.length < 6) {
      setEditError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (editPassword && new TextEncoder().encode(editPassword).length > 72) {
      setEditError('Mật khẩu mới không được vượt quá 72 byte UTF-8.');
      return;
    }

    setIsUpdating(true);
    try {
      const updated = await staffService.updateStaff(editingStaff.id, {
        fullName: trimmedName,
        phone: editPhone.trim() || null,
        ...(editPassword ? { password: editPassword } : {}),
      });
      setStaffList((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingStaff(null);
      setBanner({
        type: 'success',
        message: editPassword
          ? `Đã cập nhật thông tin và đặt lại mật khẩu cho "${updated.fullName}".`
          : `Đã cập nhật thông tin nhân viên "${updated.fullName}".`,
      });
    } catch (error) {
      setEditError(
        error instanceof Error ? error.message : 'Không thể cập nhật nhân viên.',
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    setBanner(null);
    setTogglingId(member.id);
    try {
      const nextActive = !member.isActive;
      const updated = await staffService.updateStaff(member.id, {
        isActive: nextActive,
      });
      setStaffList((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setBanner({
        type: 'success',
        message: nextActive
          ? `Đã mở khóa tài khoản "${updated.fullName}" (@${updated.username}).`
          : `Đã khóa tài khoản "${updated.fullName}" (@${updated.username}).`,
      });
    } catch (error) {
      setBanner({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Không thể thay đổi trạng thái tài khoản.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const query = searchTerm.trim().toLowerCase();
  const filteredStaff = staffList.filter((item) => {
    if (!query) return true;
    return (
      item.fullName.toLowerCase().includes(query) ||
      item.username.toLowerCase().includes(query) ||
      item.phone.toLowerCase().includes(query)
    );
  });

  const activeCount = staffList.filter((item) => item.isActive).length;
  const lockedCount = staffList.length - activeCount;

  return (
    <DashboardShell
      user={user}
      activeMenu="STAFF"
      onSelectMenu={handleSelectMenu}
      onLogout={handleLogout}
    >
      <div className="space-y-6">
        {/* Header action bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Quản lý tài khoản nhân viên
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {isSupplier
                ? 'Nhân viên xưởng được phép chuẩn bị & xuất giao đơn đã duyệt và ghi nhận lô sản xuất mới.'
                : 'Nhân viên cửa hàng được phép bán hàng tại quầy (POS) và xác nhận nhận hàng từ đơn đang giao tới.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Tạo tài khoản nhân viên</span>
          </button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Tổng nhân viên</p>
              <p className="text-xl font-bold text-slate-900 tabular-nums">{staffList.length}</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Đang hoạt động</p>
              <p className="text-xl font-bold text-emerald-700 tabular-nums">{activeCount}</p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <UserX className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Đã khóa</p>
              <p className="text-xl font-bold text-rose-700 tabular-nums">{lockedCount}</p>
            </div>
          </div>
        </div>

        {banner && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              aria-label="Đóng thông báo"
              className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="font-bold underline hover:text-amber-950 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {/* Staff table card */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Danh sách nhân viên ({filteredStaff.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm theo họ tên, username, SĐT..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              <p className="text-xs font-medium">Đang tải danh sách nhân viên...</p>
            </div>
          ) : filteredStaff.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Users className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                {staffList.length === 0
                  ? 'Chưa có tài khoản nhân viên nào'
                  : 'Không tìm thấy nhân viên phù hợp'}
              </p>
              <p className="max-w-sm text-xs text-slate-500">
                {staffList.length === 0
                  ? 'Bấm "Tạo tài khoản nhân viên" để cấp tài khoản làm việc cho nhân viên thuộc cơ sở của bạn.'
                  : 'Thử thay đổi từ khóa tìm kiếm.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Nhân viên</th>
                    <th className="px-4 py-3">Tên đăng nhập</th>
                    <th className="px-4 py-3">Số điện thoại</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Ngày tạo</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map((member) => {
                    const isRowToggling = togglingId === member.id;
                    return (
                      <tr key={member.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold uppercase text-blue-700">
                              {member.fullName.charAt(0) || 'N'}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900">{member.fullName}</p>
                              <p className="text-[11px] text-slate-400">Nhân viên (STAFF)</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-700">
                          @{member.username}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          {member.phone || <span className="text-slate-400">Chưa cập nhật</span>}
                        </td>
                        <td className="px-4 py-3.5">
                          {member.isActive ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                              Đã khóa
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-500 tabular-nums">
                          {formatCreatedDate(member.createdAt)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Sửa / Đổi MK</span>
                            </button>
                            <button
                              type="button"
                              disabled={isRowToggling}
                              onClick={() => void handleToggleActive(member)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer ${
                                member.isActive
                                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {isRowToggling ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : member.isActive ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                              <span>{member.isActive ? 'Khóa' : 'Mở khóa'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Modal tạo tài khoản nhân viên */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-staff-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <UserPlus className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="create-staff-title" className="text-sm font-bold text-slate-900">
                    Tạo tài khoản nhân viên
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Nhân viên được gán tự động vào {user.storeName}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 p-5">
              {createError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="create-staff-fullname"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  id="create-staff-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={createFullName}
                  onChange={(e) => setCreateFullName(e.target.value)}
                  placeholder="Ví dụ: Trần Thị Bình"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="create-staff-username"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Tên đăng nhập <span className="text-rose-500">*</span>
                </label>
                <input
                  id="create-staff-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={50}
                  value={createUsername}
                  onChange={(e) => setCreateUsername(e.target.value)}
                  placeholder="Ví dụ: nhanvien_01"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="create-staff-phone"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Số điện thoại
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="create-staff-phone"
                    type="tel"
                    maxLength={20}
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="Ví dụ: 0912345678"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-staff-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Mật khẩu <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    id="create-staff-password"
                    type={showCreatePassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={72}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    aria-label={showCreatePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                  >
                    {showCreatePassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isCreating ? 'Đang tạo...' : 'Tạo nhân viên'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal sửa thông tin / đặt lại mật khẩu nhân viên */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-staff-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="edit-staff-title" className="text-sm font-bold text-slate-900">
                    Cập nhật nhân viên
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    @{editingStaff.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 p-5">
              {editError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="edit-staff-fullname"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  id="edit-staff-fullname"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-staff-phone"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Số điện thoại
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="edit-staff-phone"
                    type="tel"
                    maxLength={20}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Nhập số điện thoại"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3.5 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-staff-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Đặt lại mật khẩu mới (để trống nếu giữ nguyên)
                </label>
                <div className="relative">
                  <input
                    id="edit-staff-password"
                    type={showEditPassword ? 'text' : 'password'}
                    maxLength={72}
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((prev) => !prev)}
                    aria-label={showEditPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                  >
                    {showEditPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {isUpdating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{isUpdating ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardShell>
  );
};
