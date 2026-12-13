import type { StoreType } from './auth';

export interface ProfileUpdatePayload {
  fullName: string;
  phone: string | null;
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResult {
  message: string;
}

export interface StoreSettings {
  id: string;
  name: string;
  storeType: StoreType;
  phone: string;
  address: string;
  defaultLowStockThreshold: number;
}

export interface StoreSettingsUpdatePayload {
  name?: string;
  phone?: string | null;
  address?: string | null;
  defaultLowStockThreshold?: number;
}
