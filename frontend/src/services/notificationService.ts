import api from './api';
import { MOCK_MODE } from '../mock/mockConfig';
import type {
  NotificationItem,
  NotificationListResponse,
  NotificationType,
  NotificationUnreadCountResponse,
} from '../types/notification';

interface NotificationApiItem {
  id: string;
  type: NotificationType;
  title: string;
  content: string;
  purchase_order_id: string | null;
  store_inventory_id: string | null;
  is_read: boolean;
  created_at: string;
}

interface NotificationListApiResponse {
  items: NotificationApiItem[];
  total: number;
  unread_count: number;
  page: number;
  page_size: number;
  total_pages: number;
}

interface NotificationUnreadCountApiResponse {
  unread_count: number;
}

interface NotificationMarkReadApiResponse {
  id: string;
  is_read: boolean;
}

interface NotificationMarkAllReadApiResponse {
  updated_count: number;
}

const mapNotificationItem = (item: NotificationApiItem): NotificationItem => ({
  id: item.id,
  type: item.type,
  title: item.title,
  content: item.content,
  purchaseOrderId: item.purchase_order_id,
  storeInventoryId: item.store_inventory_id,
  isRead: item.is_read,
  createdAt: item.created_at,
});

// Dữ liệu giả lập chỉ dùng khi developer bật MOCK_MODE = true
let mockNotificationsState: NotificationItem[] = [
  {
    id: 'mock-noti-1',
    type: 'LOW_STOCK',
    title: 'Cảnh báo sắp hết hàng',
    content: "Sản phẩm 'Mì ăn liền Hảo Hảo Tôm Chua Cay' chỉ còn 5 món trong kho (Ngưỡng cảnh báo: 10).",
    purchaseOrderId: null,
    storeInventoryId: 'mock-inv-1',
    isRead: false,
    createdAt: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
  },
  {
    id: 'mock-noti-2',
    type: 'PO_STATUS_CHANGED',
    title: 'Đơn hàng PO-A1B2C3D4 đang được giao',
    content: 'Xưởng Thực Phẩm Acecook đã xuất kho và đang giao đơn hàng PO-A1B2C3D4 đến cửa hàng của bạn.',
    purchaseOrderId: 'mock-po-1',
    storeInventoryId: null,
    isRead: false,
    createdAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
  },
  {
    id: 'mock-noti-3',
    type: 'GENERAL',
    title: 'Chào mừng đến với hệ thống quản lý tạp hóa',
    content: 'Bạn có thể theo dõi tồn kho và đơn đặt hàng B2B ngay tại trung tâm thông báo này.',
    purchaseOrderId: null,
    storeInventoryId: null,
    isRead: true,
    createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
];

export const notificationService = {
  async getNotifications(params?: {
    unreadOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<NotificationListResponse> {
    const unreadOnly = params?.unreadOnly ?? false;
    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 20;

    if (MOCK_MODE) {
      const filtered = unreadOnly
        ? mockNotificationsState.filter((item) => !item.isRead)
        : mockNotificationsState;
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const start = (page - 1) * pageSize;
      return {
        items: filtered.slice(start, start + pageSize),
        total,
        unreadCount: mockNotificationsState.filter((item) => !item.isRead).length,
        page,
        pageSize,
        totalPages,
      };
    }

    const response = await api.get<NotificationListApiResponse>('/notifications', {
      params: {
        unread_only: unreadOnly,
        page,
        page_size: pageSize,
      },
    });

    return {
      items: response.data.items.map(mapNotificationItem),
      total: response.data.total,
      unreadCount: response.data.unread_count,
      page: response.data.page,
      pageSize: response.data.page_size,
      totalPages: response.data.total_pages,
    };
  },

  async getUnreadCount(): Promise<NotificationUnreadCountResponse> {
    if (MOCK_MODE) {
      return {
        unreadCount: mockNotificationsState.filter((item) => !item.isRead).length,
      };
    }

    const response = await api.get<NotificationUnreadCountApiResponse>('/notifications/unread-count');
    return {
      unreadCount: response.data.unread_count,
    };
  },

  async markAsRead(notificationId: string): Promise<{ id: string; isRead: boolean }> {
    if (MOCK_MODE) {
      mockNotificationsState = mockNotificationsState.map((item) =>
        item.id === notificationId ? { ...item, isRead: true } : item
      );
      return { id: notificationId, isRead: true };
    }

    const response = await api.patch<NotificationMarkReadApiResponse>(
      `/notifications/${notificationId}/read`
    );
    return {
      id: response.data.id,
      isRead: response.data.is_read,
    };
  },

  async markAllAsRead(): Promise<{ updatedCount: number }> {
    if (MOCK_MODE) {
      const unread = mockNotificationsState.filter((item) => !item.isRead).length;
      mockNotificationsState = mockNotificationsState.map((item) => ({
        ...item,
        isRead: true,
      }));
      return { updatedCount: unread };
    }

    const response = await api.patch<NotificationMarkAllReadApiResponse>('/notifications/read-all');
    return {
      updatedCount: response.data.updated_count,
    };
  },
};
