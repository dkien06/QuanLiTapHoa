import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { User } from '../../types/auth';
import type { NotificationItem, NotificationType } from '../../types/notification';
import { notificationService } from '../../services/notificationService';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Inbox,
  Info,
  Loader2,
  Package,
  RefreshCw,
} from 'lucide-react';

interface NotificationDropdownProps {
  user?: User;
}

type NotificationFilter = 'ALL' | 'UNREAD';

const POLL_INTERVAL_MS = 30_000;

const formatRelativeTime = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Vừa xong';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;

  const timePart = date.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const datePart = date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
  });
  return `${timePart} ${datePart}`;
};

const getNotificationIconMeta = (type: NotificationType) => {
  switch (type) {
    case 'LOW_STOCK':
      return {
        Icon: AlertTriangle,
        wrapperClass: 'bg-amber-100 text-amber-700 border-amber-200',
      };
    case 'PO_STATUS_CHANGED':
      return {
        Icon: Package,
        wrapperClass: 'bg-blue-100 text-blue-700 border-blue-200',
      };
    default:
      return {
        Icon: Info,
        wrapperClass: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
};

export const NotificationDropdown: React.FC<NotificationDropdownProps> = ({ user }) => {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isOpenRef = useRef(isOpen);
  const filterRef = useRef(filter);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);

  const loadNotifications = useCallback(async (targetFilter: NotificationFilter) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await notificationService.getNotifications({
        unreadOnly: targetFilter === 'UNREAD',
        page: 1,
        pageSize: 20,
      });
      setItems(response.items);
      setUnreadCount(response.unreadCount);
    } catch {
      setErrorMessage('Không thể tải danh sách thông báo. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Polling số lượng thông báo chưa đọc mỗi 30 giây & làm mới khi quay lại tab
  useEffect(() => {
    if (!user?.id) return;

    let isCancelled = false;

    const refreshUnreadCount = async () => {
      try {
        const res = await notificationService.getUnreadCount();
        if (!isCancelled) {
          setUnreadCount(res.unreadCount);
        }
      } catch {
        // Bỏ qua lỗi nền khi polling định kỳ để không làm gián đoạn UI
      }
    };

    void refreshUnreadCount();
    const intervalId = window.setInterval(() => {
      void refreshUnreadCount();
    }, POLL_INTERVAL_MS);

    const handleWindowFocus = () => {
      void refreshUnreadCount();
      if (isOpenRef.current) {
        void loadNotifications(filterRef.current);
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    return () => {
      isCancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [user?.id, loadNotifications]);

  // Đóng dropdown khi click ra ngoài hoặc nhấn Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleOpen = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    if (nextOpen) {
      void loadNotifications(filter);
    }
  };

  const handleSelectFilter = (nextFilter: NotificationFilter) => {
    setFilter(nextFilter);
    void loadNotifications(nextFilter);
  };

  const handleMarkAllRead = async () => {
    if (unreadCount <= 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    try {
      await notificationService.markAllAsRead();
      setUnreadCount(0);
      setItems((prev) =>
        filter === 'UNREAD' ? [] : prev.map((item) => ({ ...item, isRead: true }))
      );
    } catch {
      setErrorMessage('Không thể đánh dấu tất cả là đã đọc.');
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleClickItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setItems((prev) =>
        filter === 'UNREAD'
          ? prev.filter((row) => row.id !== item.id)
          : prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row))
      );
      try {
        await notificationService.markAsRead(item.id);
      } catch {
        // Nếu gọi API thất bại, lần polling/mở tiếp theo sẽ đồng bộ lại trạng thái chuẩn
      }
    }

    setIsOpen(false);

    const isSupplier = user?.storeType === 'SUPPLIER';
    if (item.type === 'LOW_STOCK') {
      if (user?.role === 'OWNER') {
        navigate(isSupplier ? '/supplier/inventory' : '/inventory');
      }
    } else if (item.type === 'PO_STATUS_CHANGED') {
      navigate(isSupplier ? '/supplier/orders' : '/store/orders');
    }
  };

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        className={`p-2 rounded-xl transition relative cursor-pointer ${
          isOpen
            ? 'bg-blue-50 text-blue-700'
            : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
        }`}
        aria-label="Mở trung tâm thông báo"
        aria-expanded={isOpen}
        title="Thông báo"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none flex items-center justify-center absolute -top-0.5 -right-0.5 ring-2 ring-white tabular-nums">
            {badgeLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden flex flex-col">
          {/* Header popover */}
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Thông báo</h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold tabular-nums">
                  {unreadCount} chưa đọc
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                void handleMarkAllRead();
              }}
              disabled={unreadCount === 0 || isMarkingAll}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer transition"
              title="Đánh dấu tất cả đã đọc"
            >
              {isMarkingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              <span>Đọc tất cả</span>
            </button>
          </div>

          {/* Bộ lọc tab */}
          <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
            <div className="inline-flex p-0.5 rounded-lg bg-slate-200/70">
              <button
                type="button"
                onClick={() => handleSelectFilter('ALL')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  filter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => handleSelectFilter('UNREAD')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  filter === 'UNREAD'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chưa đọc
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                void loadNotifications(filter);
              }}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition cursor-pointer disabled:opacity-50"
              title="Làm mới"
              aria-label="Làm mới danh sách thông báo"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Danh sách thông báo */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {isLoading && items.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span className="text-xs font-medium">Đang tải thông báo...</span>
              </div>
            ) : errorMessage ? (
              <div className="p-6 text-center space-y-2.5">
                <p className="text-xs text-rose-600 font-medium">{errorMessage}</p>
                <button
                  type="button"
                  onClick={() => {
                    void loadNotifications(filter);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 px-6 flex flex-col items-center justify-center text-center gap-2 text-slate-400">
                <div className="p-3 rounded-full bg-slate-100 text-slate-400">
                  <Inbox className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-slate-600">
                  {filter === 'UNREAD'
                    ? 'Bạn không có thông báo chưa đọc'
                    : 'Chưa có thông báo nào'}
                </p>
                <p className="text-[11px] text-slate-400">
                  Các cảnh báo tồn kho và cập nhật đơn hàng B2B sẽ hiển thị tại đây.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const { Icon, wrapperClass } = getNotificationIconMeta(item.type);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      void handleClickItem(item);
                    }}
                    className={`w-full px-4 py-3 text-left flex items-start gap-3 transition cursor-pointer ${
                      item.isRead
                        ? 'bg-white hover:bg-slate-50'
                        : 'bg-blue-50/45 hover:bg-blue-50/80'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-xl border shrink-0 mt-0.5 ${wrapperClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.isRead
                              ? 'font-semibold text-slate-700'
                              : 'font-bold text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1"
                            aria-label="Chưa đọc"
                          />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                        {item.content}
                      </p>
                      <p className="text-[11px] text-slate-400 font-medium pt-0.5">
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
