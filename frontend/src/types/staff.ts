export interface StaffMember {
  id: string;
  storeId: string;
  username: string;
  fullName: string;
  phone: string;
  role: 'STAFF';
  isActive: boolean;
  createdAt: string;
}

export interface StaffCreatePayload {
  username: string;
  password: string;
  fullName: string;
  phone: string | null;
}

export interface StaffUpdatePayload {
  fullName?: string;
  phone?: string | null;
  isActive?: boolean;
  password?: string;
}
