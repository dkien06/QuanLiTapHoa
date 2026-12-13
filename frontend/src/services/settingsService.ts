import api from './api';
import { authService } from './authService';
import { MOCK_DEFAULT_USER, MOCK_DELAY_MS, MOCK_MODE } from '../mock/mockConfig';
import type { FastApiValidationErrorItem, StoreType, User, UserRole } from '../types/auth';
import type {
  ChangePasswordPayload,
  ChangePasswordResult,
  ProfileUpdatePayload,
  StoreSettings,
  StoreSettingsUpdatePayload,
} from '../types/settings';

interface BackendProfileResponse {
  id: string;
  username: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  store_id: string;
  is_active: boolean;
  created_at?: string;
  store?: {
    id: string;
    name: string;
    store_type: StoreType;
    phone: string | null;
    address: string | null;
    default_low_stock_threshold?: number;
  };
}

interface BackendStoreSettingsResponse {
  id: string;
  name: string;
  store_type: StoreType;
  phone: string | null;
  address: string | null;
  default_low_stock_threshold: number;
}

const mapProfileToUser = (data: BackendProfileResponse): User => {
  const stored = authService.getStoredUser();
  return {
    id: data.id,
    username: data.username,
    fullName: data.full_name,
    phone: data.phone || '',
    role: data.role,
    storeId: data.store_id,
    storeType: data.store?.store_type || stored?.storeType || 'GROCERY',
    storeName: data.store?.name || stored?.storeName || 'Cửa hàng',
    storePhone: data.store?.phone ?? stored?.storePhone ?? '',
    storeAddress: data.store?.address ?? stored?.storeAddress ?? '',
    defaultLowStockThreshold:
      data.store?.default_low_stock_threshold ?? stored?.defaultLowStockThreshold ?? 30,
    supplierCompanyId: stored?.supplierCompanyId,
    createdAt: data.created_at ?? stored?.createdAt,
  };
};

const mapStoreSettings = (data: BackendStoreSettingsResponse): StoreSettings => ({
  id: data.id,
  name: data.name,
  storeType: data.store_type,
  phone: data.phone || '',
  address: data.address || '',
  defaultLowStockThreshold: data.default_low_stock_threshold,
});

const extractApiErrorMessage = (error: unknown, fallback: string): string => {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { data?: { detail?: unknown } } }).response;
    const detail = response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as FastApiValidationErrorItem;
      if (first?.msg) {
        return first.msg.replace(/^Value error,\s*/i, '');
      }
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
};

export const settingsService = {
  async getProfile(): Promise<User> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      return authService.getStoredUser() || MOCK_DEFAULT_USER;
    }

    try {
      const response = await api.get<BackendProfileResponse>('/settings/profile');
      const user = mapProfileToUser(response.data);
      return authService.setStoredUser(user);
    } catch (error) {
      throw new Error(extractApiErrorMessage(error, 'Không thể tải thông tin cá nhân.'));
    }
  },

  async updateProfile(payload: ProfileUpdatePayload): Promise<User> {
    const fullName = payload.fullName.trim();
    const phone = payload.phone?.trim() || null;

    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const updated = authService.syncStoredUser({
        fullName,
        phone: phone || '',
      });
      return updated || { ...MOCK_DEFAULT_USER, fullName, phone: phone || '' };
    }

    try {
      const response = await api.patch<BackendProfileResponse>('/settings/profile', {
        full_name: fullName,
        phone,
      });
      const user = mapProfileToUser(response.data);
      return authService.setStoredUser(user);
    } catch (error) {
      throw new Error(extractApiErrorMessage(error, 'Không thể cập nhật thông tin cá nhân.'));
    }
  },

  async changePassword(payload: ChangePasswordPayload): Promise<ChangePasswordResult> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      if (payload.currentPassword === payload.newPassword) {
        throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');
      }
      return { message: 'Đổi mật khẩu thành công.' };
    }

    try {
      const response = await api.post<ChangePasswordResult>('/settings/change-password', {
        current_password: payload.currentPassword,
        new_password: payload.newPassword,
      });
      return response.data;
    } catch (error) {
      throw new Error(extractApiErrorMessage(error, 'Không thể đổi mật khẩu.'));
    }
  },

  async getStoreSettings(): Promise<StoreSettings> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
      return {
        id: user.storeId,
        name: user.storeName,
        storeType: user.storeType,
        phone: user.storePhone || user.phone || '',
        address: user.storeAddress || '',
        defaultLowStockThreshold: user.defaultLowStockThreshold ?? 30,
      };
    }

    try {
      const response = await api.get<BackendStoreSettingsResponse>('/settings/store');
      const store = mapStoreSettings(response.data);
      authService.syncStoredUser({
        storeName: store.name,
        storePhone: store.phone,
        storeAddress: store.address,
        defaultLowStockThreshold: store.defaultLowStockThreshold,
      });
      return store;
    } catch (error) {
      throw new Error(extractApiErrorMessage(error, 'Không thể tải cấu hình cửa hàng.'));
    }
  },

  async updateStoreSettings(payload: StoreSettingsUpdatePayload): Promise<StoreSettings> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const user = authService.getStoredUser() || MOCK_DEFAULT_USER;
      const nextStore: StoreSettings = {
        id: user.storeId,
        name: payload.name !== undefined ? payload.name.trim() : user.storeName,
        storeType: user.storeType,
        phone:
          payload.phone !== undefined
            ? payload.phone?.trim() || ''
            : user.storePhone || '',
        address:
          payload.address !== undefined
            ? payload.address?.trim() || ''
            : user.storeAddress || '',
        defaultLowStockThreshold:
          payload.defaultLowStockThreshold ?? user.defaultLowStockThreshold ?? 30,
      };
      authService.syncStoredUser({
        storeName: nextStore.name,
        storePhone: nextStore.phone,
        storeAddress: nextStore.address,
        defaultLowStockThreshold: nextStore.defaultLowStockThreshold,
      });
      return nextStore;
    }

    const body: Record<string, unknown> = {};
    if (payload.name !== undefined) {
      body.name = payload.name.trim();
    }
    if (payload.phone !== undefined) {
      body.phone = payload.phone?.trim() || null;
    }
    if (payload.address !== undefined) {
      body.address = payload.address?.trim() || null;
    }
    if (payload.defaultLowStockThreshold !== undefined) {
      body.default_low_stock_threshold = payload.defaultLowStockThreshold;
    }

    try {
      const response = await api.patch<BackendStoreSettingsResponse>('/settings/store', body);
      const store = mapStoreSettings(response.data);
      authService.syncStoredUser({
        storeName: store.name,
        storePhone: store.phone,
        storeAddress: store.address,
        defaultLowStockThreshold: store.defaultLowStockThreshold,
      });
      return store;
    } catch (error) {
      throw new Error(extractApiErrorMessage(error, 'Không thể cập nhật cấu hình cửa hàng.'));
    }
  },
};
