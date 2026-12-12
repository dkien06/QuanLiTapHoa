import React, { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Eye,
  EyeOff,
  Factory,
  KeyRound,
  Loader2,
  MapPin,
  Phone,
  Save,
  Shield,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { DashboardShell } from '../../components/dashboard/DashboardShell';
import type { DashboardTab } from '../../components/dashboard/Sidebar';
import { MOCK_DEFAULT_USER } from '../../mock/mockConfig';
import { authService } from '../../services/authService';
import { settingsService } from '../../services/settingsService';
import type { User } from '../../types/auth';
import type { StoreSettings } from '../../types/settings';

type SettingsTab = 'PROFILE' | 'STORE' | 'INVENTORY';

interface FeedbackState {
  type: 'success' | 'error';
  message: string;
}

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User>(
    () => authService.getStoredUser() || MOCK_DEFAULT_USER,
  );
  const isOwner = user.role === 'OWNER';
  const isSupplier = user.storeType === 'SUPPLIER';
  const facilityLabel = isSupplier ? 'Xưởng / Nhà cung ứng' : 'Cửa hàng tạp hóa';

  const [activeTab, setActiveTab] = useState<SettingsTab>('PROFILE');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Tab 1: Profile form
  const [fullName, setFullName] = useState(user.fullName || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<FeedbackState | null>(null);

  // Tab 1: Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<FeedbackState | null>(null);

  // Tab 2 & Tab 3: Store & Inventory threshold (OWNER only)
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [storeName, setStoreName] = useState(user.storeName || '');
  const [storePhone, setStorePhone] = useState(user.storePhone || '');
  const [storeAddress, setStoreAddress] = useState(user.storeAddress || '');
  const [isSavingStore, setIsSavingStore] = useState(false);
  const [storeFeedback, setStoreFeedback] = useState<FeedbackState | null>(null);

  const [defaultThreshold, setDefaultThreshold] = useState<string>(
    String(user.defaultLowStockThreshold ?? 30),
  );
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);
  const [thresholdFeedback, setThresholdFeedback] = useState<FeedbackState | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const fetchSettings = async () => {
      try {
        const profile = await settingsService.getProfile();
        if (isCancelled) return;
        setUser(profile);
        setFullName(profile.fullName || '');
        setPhone(profile.phone || '');

        if (profile.role === 'OWNER') {
          const store = await settingsService.getStoreSettings();
          if (isCancelled) return;
          setStoreSettings(store);
          setStoreName(store.name);
          setStorePhone(store.phone);
          setStoreAddress(store.address);
          setDefaultThreshold(String(store.defaultLowStockThreshold));
          const synced = authService.getStoredUser();
          if (synced) {
            setUser(synced);
          }
        } else {
          setActiveTab('PROFILE');
        }
        setLoadError(null);
      } catch (error) {
        if (isCancelled) return;
        setLoadError(
          error instanceof Error ? error.message : 'Không thể tải dữ liệu cài đặt.',
        );
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    void fetchSettings();
    return () => {
      isCancelled = true;
    };
  }, [reloadNonce]);

  const handleRetryLoad = () => {
    setIsLoading(true);
    setLoadError(null);
    setReloadNonce((prev) => prev + 1);
  };

  const handleLogout = () => {
    authService.logout();
    navigate('/login', { replace: true });
  };

  const handleSelectMenu = (tab: DashboardTab) => {
    if (tab === 'SETTINGS') return;
    if (tab === 'OVERVIEW') navigate('/dashboard');
    else if (tab === 'STATISTIC') navigate('/statistic');
    else if (tab === 'POS') navigate('/pos');
    else if (tab === 'INVENTORY') navigate('/inventory');
    else if (tab === 'STORE_ORDERS') navigate('/store/orders');
    else if (tab === 'SUPPLIER_ORDERS') navigate('/supplier/orders');
    else if (tab === 'NEW_PRODUCT') navigate('/supplier/products/new');
    else if (tab === 'SUPPLIER_PRODUCTION') navigate('/supplier/production');
    else if (tab === 'CATALOG') navigate('/supplier/inventory');
  };

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileFeedback(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setProfileFeedback({
        type: 'error',
        message: 'Họ và tên phải có từ 2 đến 100 ký tự.',
      });
      return;
    }

    setIsSavingProfile(true);
    try {
      const updatedUser = await settingsService.updateProfile({
        fullName: trimmedName,
        phone: phone.trim() || null,
      });
      setUser(updatedUser);
      setFullName(updatedUser.fullName);
      setPhone(updatedUser.phone);
      setProfileFeedback({
        type: 'success',
        message: 'Đã cập nhật thông tin cá nhân thành công.',
      });
    } catch (error) {
      setProfileFeedback({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Không thể cập nhật thông tin cá nhân.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordFeedback({
        type: 'error',
        message: 'Vui lòng nhập mật khẩu hiện tại.',
      });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: 'error',
        message: 'Mật khẩu mới phải có ít nhất 6 ký tự.',
      });
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordFeedback({
        type: 'error',
        message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: 'error',
        message: 'Xác nhận mật khẩu mới không khớp.',
      });
      return;
    }

    setIsChangingPassword(true);
    try {
      const result = await settingsService.changePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({
        type: 'success',
        message: result.message || 'Đổi mật khẩu thành công.',
      });
    } catch (error) {
      setPasswordFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Không thể đổi mật khẩu.',
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleSaveStoreInfo = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOwner) return;
    setStoreFeedback(null);

    const trimmedStoreName = storeName.trim();
    if (trimmedStoreName.length < 2 || trimmedStoreName.length > 150) {
      setStoreFeedback({
        type: 'error',
        message: `Tên ${isSupplier ? 'xưởng' : 'cửa hàng'} phải có từ 2 đến 150 ký tự.`,
      });
      return;
    }

    setIsSavingStore(true);
    try {
      const updated = await settingsService.updateStoreSettings({
        name: trimmedStoreName,
        phone: storePhone.trim() || null,
        address: storeAddress.trim() || null,
      });
      setStoreSettings(updated);
      setStoreName(updated.name);
      setStorePhone(updated.phone);
      setStoreAddress(updated.address);
      const synced = authService.getStoredUser();
      if (synced) {
        setUser(synced);
      }
      setStoreFeedback({
        type: 'success',
        message: `Đã cập nhật thông tin ${isSupplier ? 'xưởng' : 'cửa hàng'} thành công.`,
      });
    } catch (error) {
      setStoreFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : `Không thể cập nhật thông tin ${isSupplier ? 'xưởng' : 'cửa hàng'}.`,
      });
    } finally {
      setIsSavingStore(false);
    }
  };

  const handleSaveThreshold = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOwner) return;
    setThresholdFeedback(null);

    const parsed = Number(defaultThreshold);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setThresholdFeedback({
        type: 'error',
        message: 'Ngưỡng cảnh báo tồn kho mặc định phải là số nguyên lớn hơn hoặc bằng 0.',
      });
      return;
    }

    setIsSavingThreshold(true);
    try {
      const updated = await settingsService.updateStoreSettings({
        defaultLowStockThreshold: parsed,
      });
      setStoreSettings(updated);
      setDefaultThreshold(String(updated.defaultLowStockThreshold));
      const synced = authService.getStoredUser();
      if (synced) {
        setUser(synced);
      }
      setThresholdFeedback({
        type: 'success',
        message: `Đã lưu ngưỡng cảnh báo tồn kho mặc định (${updated.defaultLowStockThreshold} sản phẩm).`,
      });
    } catch (error) {
      setThresholdFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Không thể cập nhật ngưỡng cảnh báo tồn kho mặc định.',
      });
    } finally {
      setIsSavingThreshold(false);
    }
  };

  const effectiveTab: SettingsTab = isOwner ? activeTab : 'PROFILE';

  const tabButtonClass = (tab: SettingsTab) =>
    `flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition cursor-pointer ${
      effectiveTab === tab
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <DashboardShell
      user={user}
      activeMenu="SETTINGS"
      onSelectMenu={handleSelectMenu}
      onLogout={handleLogout}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Cài đặt tài khoản & hệ thống
            </h3>
            <p className="text-xs text-slate-500">
              {isOwner
                ? `Quản lý hồ sơ cá nhân, mật khẩu, thông tin ${isSupplier ? 'xưởng' : 'cửa hàng'} và ngưỡng cảnh báo tồn kho mặc định.`
                : 'Cập nhật thông tin hồ sơ cá nhân và mật khẩu đăng nhập của bạn.'}
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-2xs">
            <Shield className="h-3.5 w-3.5 text-blue-600" />
            {user.role === 'OWNER'
              ? isSupplier
                ? 'Chủ xưởng (OWNER)'
                : 'Chủ tiệm (OWNER)'
              : 'Nhân viên (STAFF)'}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Nhóm cài đặt"
          className="inline-flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'PROFILE'}
            onClick={() => setActiveTab('PROFILE')}
            className={tabButtonClass('PROFILE')}
          >
            <UserIcon className="h-4 w-4" />
            <span>Tài khoản cá nhân</span>
          </button>

          {isOwner && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'STORE'}
                onClick={() => setActiveTab('STORE')}
                className={tabButtonClass('STORE')}
              >
                {isSupplier ? (
                  <Factory className="h-4 w-4" />
                ) : (
                  <Store className="h-4 w-4" />
                )}
                <span>{isSupplier ? 'Thông tin Xưởng' : 'Thông tin Cửa hàng'}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'INVENTORY'}
                onClick={() => setActiveTab('INVENTORY')}
                className={tabButtonClass('INVENTORY')}
              >
                <Boxes className="h-4 w-4" />
                <span>Cấu hình tồn kho</span>
              </button>
            </>
          )}
        </div>

        {loadError && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={handleRetryLoad}
              className="shrink-0 font-bold underline hover:text-amber-950 cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            <p className="text-xs font-medium">Đang tải cấu hình...</p>
          </div>
        ) : (
          <>
            {effectiveTab === 'PROFILE' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Hồ sơ cá nhân */}
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
                  <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <UserIcon className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Hồ sơ cá nhân</h4>
                      <p className="text-xs text-slate-500">
                        Cập nhật họ tên hiển thị và số điện thoại liên hệ.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Tên đăng nhập</p>
                      <p className="mt-0.5 font-mono font-semibold text-slate-900">
                        @{user.username}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">Vai trò</p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {user.role === 'OWNER' ? 'Chủ cơ sở (OWNER)' : 'Nhân viên (STAFF)'}
                      </p>
                    </div>
                  </div>

                  {profileFeedback && <FeedbackBanner feedback={profileFeedback} />}

                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div>
                      <label
                        htmlFor="profile-full-name"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Họ và tên <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="profile-full-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Nhập họ và tên"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="profile-phone"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Số điện thoại
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="profile-phone"
                          type="tel"
                          maxLength={20}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Ví dụ: 0901234567"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingProfile ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>{isSavingProfile ? 'Đang lưu...' : 'Lưu thông tin cá nhân'}</span>
                    </button>
                  </form>
                </section>

                {/* Đổi mật khẩu */}
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
                  <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Đổi mật khẩu</h4>
                      <p className="text-xs text-slate-500">
                        Mật khẩu mới cần tối thiểu 6 ký tự và khác mật khẩu hiện tại.
                      </p>
                    </div>
                  </div>

                  {passwordFeedback && <FeedbackBanner feedback={passwordFeedback} />}

                  <form onSubmit={handleChangePassword} className="space-y-4">
                    <PasswordField
                      id="current-password"
                      label="Mật khẩu hiện tại"
                      value={currentPassword}
                      onChange={setCurrentPassword}
                      visible={showCurrentPassword}
                      onToggleVisible={() => setShowCurrentPassword((prev) => !prev)}
                      placeholder="Nhập mật khẩu hiện tại"
                    />

                    <PasswordField
                      id="new-password"
                      label="Mật khẩu mới"
                      value={newPassword}
                      onChange={setNewPassword}
                      visible={showNewPassword}
                      onToggleVisible={() => setShowNewPassword((prev) => !prev)}
                      placeholder="Tối thiểu 6 ký tự"
                    />

                    <PasswordField
                      id="confirm-password"
                      label="Nhập lại mật khẩu mới"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      visible={showConfirmPassword}
                      onToggleVisible={() => setShowConfirmPassword((prev) => !prev)}
                      placeholder="Nhập lại mật khẩu mới"
                    />

                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      {isChangingPassword ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <KeyRound className="h-4 w-4" />
                      )}
                      <span>{isChangingPassword ? 'Đang cập nhật...' : 'Đổi mật khẩu'}</span>
                    </button>
                  </form>
                </section>
              </div>
            )}

            {isOwner && effectiveTab === 'STORE' && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    {isSupplier ? (
                      <Factory className="h-5 w-5" />
                    ) : (
                      <Store className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Thông tin {facilityLabel}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Cập nhật tên, số điện thoại và địa chỉ hiển thị trên hệ thống và đơn hàng B2B.
                    </p>
                  </div>
                </div>

                {storeFeedback && <FeedbackBanner feedback={storeFeedback} />}

                <form onSubmit={handleSaveStoreInfo} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label
                        htmlFor="store-name"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Tên {isSupplier ? 'xưởng / nhà cung ứng' : 'cửa hàng'}{' '}
                        <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="store-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={150}
                        value={storeName}
                        onChange={(e) => setStoreName(e.target.value)}
                        placeholder={
                          isSupplier ? 'Nhập tên xưởng cung ứng' : 'Nhập tên cửa hàng tạp hóa'
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="store-phone"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Số điện thoại liên hệ
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="store-phone"
                          type="tel"
                          maxLength={20}
                          value={storePhone}
                          onChange={(e) => setStorePhone(e.target.value)}
                          placeholder="Ví dụ: 02838154064"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="store-address"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Địa chỉ
                    </label>
                    <div className="relative">
                      <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                      <textarea
                        id="store-address"
                        rows={3}
                        maxLength={500}
                        value={storeAddress}
                        onChange={(e) => setStoreAddress(e.target.value)}
                        placeholder="Nhập địa chỉ cụ thể..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isSavingStore}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingStore ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>
                        {isSavingStore
                          ? 'Đang lưu...'
                          : `Lưu thông tin ${isSupplier ? 'xưởng' : 'cửa hàng'}`}
                      </span>
                    </button>
                  </div>
                </form>
              </section>
            )}

            {isOwner && effectiveTab === 'INVENTORY' && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Boxes className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Cấu hình tồn kho mặc định
                    </h4>
                    <p className="text-xs text-slate-500">
                      Thiết lập ngưỡng cảnh báo sắp hết hàng mặc định cho các mặt hàng mới nhập vào{' '}
                      {isSupplier ? 'kho xưởng' : 'kho cửa hàng'}.
                    </p>
                  </div>
                </div>

                {thresholdFeedback && <FeedbackBanner feedback={thresholdFeedback} />}

                <form onSubmit={handleSaveThreshold} className="space-y-4">
                  <div className="max-w-sm">
                    <label
                      htmlFor="default-low-stock-threshold"
                      className="mb-1.5 block text-xs font-semibold text-slate-700"
                    >
                      Ngưỡng cảnh báo tồn kho mặc định <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        id="default-low-stock-threshold"
                        type="number"
                        min={0}
                        step={1}
                        required
                        value={defaultThreshold}
                        onChange={(e) => setDefaultThreshold(e.target.value)}
                        className="w-36 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 tabular-nums transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <span className="text-xs font-medium text-slate-500">sản phẩm</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 space-y-1">
                    <p className="font-semibold text-slate-800">Cách áp dụng:</p>
                    <p>
                      • Giá trị này (hiện tại:{' '}
                      <strong className="text-slate-900">
                        {storeSettings?.defaultLowStockThreshold ??
                          user.defaultLowStockThreshold ??
                          30}
                      </strong>
                      ) được tự động gán khi{' '}
                      {isSupplier
                        ? 'tạo mặt hàng mới lần đầu vào kho xưởng.'
                        : 'nhận mặt hàng mới từ đơn nhập B2B hoặc phiếu nhập kho thủ công.'}
                    </p>
                    <p>
                      • Các mặt hàng đã có sẵn trong kho vẫn giữ nguyên ngưỡng cảnh báo riêng hiện tại; bạn có thể điều chỉnh từng sản phẩm ở màn hình Quản lý kho.
                    </p>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isSavingThreshold}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                    >
                      {isSavingThreshold ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>
                        {isSavingThreshold ? 'Đang lưu...' : 'Lưu cấu hình tồn kho'}
                      </span>
                    </button>
                  </div>
                </form>
              </section>
            )}
          </>
        )}
      </div>
    </DashboardShell>
  );
};

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisible: () => void;
  placeholder: string;
}

const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  placeholder,
}) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-slate-700">
      {label} <span className="text-rose-500">*</span>
    </label>
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        required
        maxLength={72}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-3.5 pr-10 text-xs text-slate-900 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
      <button
        type="button"
        onClick={onToggleVisible}
        aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  </div>
);

const FeedbackBanner: React.FC<{ feedback: FeedbackState }> = ({ feedback }) => (
  <div
    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
      feedback.type === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
        : 'border-rose-200 bg-rose-50 text-rose-700'
    }`}
  >
    {feedback.type === 'success' ? (
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
    ) : (
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
    )}
    <span>{feedback.message}</span>
  </div>
);
