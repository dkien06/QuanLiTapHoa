export type NotificationType = 'PO_STATUS_CHANGED' | 'LOW_STOCK' | 'GENERAL';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  content: string;
  purchaseOrderId: string | null;
  storeInventoryId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface NotificationUnreadCountResponse {
  unreadCount: number;
}
