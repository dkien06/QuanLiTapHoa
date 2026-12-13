import api from './api';
import { authService } from './authService';
import { MOCK_DELAY_MS, MOCK_MODE } from '../mock/mockConfig';
import type { FastApiValidationErrorItem } from '../types/auth';
import type {
  StaffCreatePayload,
  StaffMember,
  StaffUpdatePayload,
} from '../types/staff';

interface BackendStaffItem {
  id: string;
  store_id: string;
  username: string;
  full_name: string;
  phone: string | null;
  role: 'STAFF';
  is_active: boolean;
  created_at: string;
}

interface BackendStaffListResponse {
  items: BackendStaffItem[];
  total: number;
}

const mapStaffItem = (item: BackendStaffItem): StaffMember => ({
  id: item.id,
  storeId: item.store_id,
  username: item.username,
  fullName: item.full_name,
  phone: item.phone || '',
  role: item.role,
  isActive: item.is_active,
  createdAt: item.created_at,
});

const extractApiError = (error: unknown, fallback: string): string => {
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

const MOCK_STAFF_STORAGE_KEY = 'mock_staff_members';

const readMockStaff = (storeId: string): StaffMember[] => {
  try {
    const raw = localStorage.getItem(MOCK_STAFF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StaffMember[];
    return parsed.filter((item) => item.storeId === storeId);
  } catch {
    return [];
  }
};

const writeMockStaff = (items: StaffMember[]): void => {
  try {
    localStorage.setItem(MOCK_STAFF_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors in mock mode
  }
};

export const staffService = {
  async listStaff(): Promise<StaffMember[]> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const storeId = authService.getStoredUser()?.storeId || 'mock-store';
      return readMockStaff(storeId);
    }

    try {
      const response = await api.get<BackendStaffListResponse>('/staff');
      return response.data.items.map(mapStaffItem);
    } catch (error) {
      throw new Error(extractApiError(error, 'Không thể tải danh sách nhân viên.'));
    }
  },

  async createStaff(payload: StaffCreatePayload): Promise<StaffMember> {
    const username = payload.username.trim();
    const fullName = payload.fullName.trim();
    const phone = payload.phone?.trim() || null;

    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const storeId = authService.getStoredUser()?.storeId || 'mock-store';
      const existing = readMockStaff(storeId);
      if (existing.some((item) => item.username.toLowerCase() === username.toLowerCase())) {
        throw new Error('Tên đăng nhập đã được sử dụng.');
      }
      const created: StaffMember = {
        id: `staff-${Date.now()}`,
        storeId,
        username,
        fullName,
        phone: phone || '',
        role: 'STAFF',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      writeMockStaff([created, ...existing]);
      return created;
    }

    try {
      const response = await api.post<BackendStaffItem>('/staff', {
        username,
        password: payload.password,
        full_name: fullName,
        phone,
      });
      return mapStaffItem(response.data);
    } catch (error) {
      throw new Error(extractApiError(error, 'Không thể tạo tài khoản nhân viên.'));
    }
  },

  async updateStaff(staffId: string, payload: StaffUpdatePayload): Promise<StaffMember> {
    if (MOCK_MODE) {
      await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS / 2));
      const storeId = authService.getStoredUser()?.storeId || 'mock-store';
      const list = readMockStaff(storeId);
      const target = list.find((item) => item.id === staffId);
      if (!target) {
        throw new Error('Không tìm thấy nhân viên.');
      }
      const updated: StaffMember = {
        ...target,
        fullName: payload.fullName !== undefined ? payload.fullName.trim() : target.fullName,
        phone: payload.phone !== undefined ? payload.phone?.trim() || '' : target.phone,
        isActive: payload.isActive !== undefined ? payload.isActive : target.isActive,
      };
      writeMockStaff(list.map((item) => (item.id === staffId ? updated : item)));
      return updated;
    }

    const body: Record<string, unknown> = {};
    if (payload.fullName !== undefined) {
      body.full_name = payload.fullName.trim();
    }
    if (payload.phone !== undefined) {
      body.phone = payload.phone?.trim() || null;
    }
    if (payload.isActive !== undefined) {
      body.is_active = payload.isActive;
    }
    if (payload.password !== undefined && payload.password.length > 0) {
      body.password = payload.password;
    }

    try {
      const response = await api.patch<BackendStaffItem>(`/staff/${staffId}`, body);
      return mapStaffItem(response.data);
    } catch (error) {
      throw new Error(extractApiError(error, 'Không thể cập nhật tài khoản nhân viên.'));
    }
  },
};
