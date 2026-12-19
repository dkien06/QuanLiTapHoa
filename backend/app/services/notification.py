from __future__ import annotations

import math
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Sequence

from fastapi import HTTPException, status

from app.models.enums import NotificationType, PurchaseOrderStatus, UserRole
from app.models.inventory import StoreInventory
from app.models.notification import Notification
from app.models.order import PurchaseOrder
from app.models.user import User
from app.repository.notification import NotificationRepository
from app.repository.user import UserRepository
from app.schemas.notification import (
    NotificationItemResponse,
    NotificationListResponse,
    NotificationMarkAllReadResponse,
    NotificationMarkReadResponse,
    NotificationUnreadCountResponse,
)


def _format_vnd(amount: Decimal | int | float) -> str:
    return f"{int(round(float(amount))):,} đ".replace(",", ".")


class NotificationService:
    def __init__(
        self,
        notification_repo: NotificationRepository,
        user_repo: UserRepository,
    ):
        self.notification_repo = notification_repo
        self.user_repo = user_repo

    async def list_notifications(
        self,
        current_user: User,
        unread_only: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> NotificationListResponse:
        items, total = await self.notification_repo.list_by_user(
            user_id=current_user.id,
            unread_only=unread_only,
            page=page,
            page_size=page_size,
        )
        unread_count = await self.notification_repo.count_unread(current_user.id)
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1

        return NotificationListResponse(
            items=[NotificationItemResponse.model_validate(item) for item in items],
            total=total,
            unread_count=unread_count,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    async def get_unread_count(
        self, current_user: User
    ) -> NotificationUnreadCountResponse:
        unread_count = await self.notification_repo.count_unread(current_user.id)
        return NotificationUnreadCountResponse(unread_count=unread_count)

    async def mark_read(
        self, current_user: User, notification_id: uuid.UUID
    ) -> NotificationMarkReadResponse:
        notification = await self.notification_repo.mark_as_read(
            notification_id=notification_id,
            user_id=current_user.id,
        )
        if notification is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy thông báo.",
            )
        await self.notification_repo.db.commit()
        return NotificationMarkReadResponse(
            id=notification.id,
            is_read=notification.is_read,
        )

    async def mark_all_read(
        self, current_user: User
    ) -> NotificationMarkAllReadResponse:
        updated_count = await self.notification_repo.mark_all_as_read(current_user.id)
        await self.notification_repo.db.commit()
        return NotificationMarkAllReadResponse(updated_count=updated_count)

    async def _resolve_store_recipients(
        self,
        store_id: uuid.UUID,
        extra_user_ids: Sequence[uuid.UUID] = (),
    ) -> list[uuid.UUID]:
        users = await self.user_repo.get_by_store_id(store_id)
        active_users = [user for user in users if user.is_active]
        if not active_users:
            return []

        active_by_id = {user.id: user for user in active_users}
        owners = [user.id for user in active_users if user.role == UserRole.OWNER]
        recipient_ids = list(owners) if owners else [user.id for user in active_users]

        for extra_id in extra_user_ids:
            if extra_id in active_by_id and extra_id not in recipient_ids:
                recipient_ids.append(extra_id)

        return recipient_ids

    def _pending_low_stock_in_session(
        self, store_inventory_id: uuid.UUID
    ) -> list[Notification]:
        session = getattr(self.notification_repo, "db", None)
        pending_new = getattr(session, "new", None)
        if not pending_new:
            return []
        return [
            obj
            for obj in pending_new
            if isinstance(obj, Notification)
            and obj.type == NotificationType.LOW_STOCK
            and obj.store_inventory_id == store_inventory_id
            and not obj.is_read
        ]

    async def notify_low_stock(
        self,
        store_id: uuid.UUID,
        inventory: StoreInventory,
        product_name: str,
    ) -> list[Notification]:
        if inventory.id is None:
            return []

        recipient_ids = await self._resolve_store_recipients(store_id)
        if not recipient_ids:
            return []

        if inventory.quantity <= 0:
            title = "Cảnh báo hết hàng"
            content = (
                f"Sản phẩm '{product_name}' đã hết hàng trong kho "
                f"(Tồn: 0, Ngưỡng cảnh báo: {inventory.low_stock_threshold})."
            )
        else:
            title = "Cảnh báo sắp hết hàng"
            content = (
                f"Sản phẩm '{product_name}' chỉ còn {inventory.quantity} món trong kho "
                f"(Ngưỡng cảnh báo: {inventory.low_stock_threshold})."
            )

        now = datetime.now(timezone.utc)
        existing_db_notis = await self.notification_repo.get_unread_low_stock_by_inventory(
            store_inventory_id=inventory.id,
            user_ids=recipient_ids,
        )
        in_session_notis = self._pending_low_stock_in_session(inventory.id)

        # Cập nhật nội dung & thời gian cho cảnh báo chưa đọc đang có (giữ nguyên 1 thông báo, không spam trùng)
        already_notified: set[uuid.UUID] = set()
        for existing in [*existing_db_notis, *in_session_notis]:
            existing.title = title[:150]
            existing.content = content
            existing.created_at = now
            already_notified.add(existing.user_id)

        target_ids = [uid for uid in recipient_ids if uid not in already_notified]
        if not target_ids:
            return []

        notifications = [
            Notification(
                user_id=uid,
                type=NotificationType.LOW_STOCK,
                title=title[:150],
                content=content,
                purchase_order_id=None,
                store_inventory_id=inventory.id,
                is_read=False,
            )
            for uid in target_ids
        ]
        self.notification_repo.add_notifications(notifications)
        return notifications

    async def notify_purchase_order_event(
        self,
        order: PurchaseOrder,
        target_status: PurchaseOrderStatus,
        actor: User,
        grocery_store_name: str | None = None,
        supplier_store_name: str | None = None,
    ) -> list[Notification]:
        if order.id is None:
            return []

        order_code = f"PO-{order.id.hex[:8].upper()}"
        grocery_label = grocery_store_name or "Cửa hàng tạp hóa"
        supplier_label = supplier_store_name or "Nhà cung cấp"

        if target_status in {PurchaseOrderStatus.PENDING, PurchaseOrderStatus.RECEIVED}:
            recipient_ids = await self._resolve_store_recipients(order.supplier_store_id)
        else:
            recipient_ids = await self._resolve_store_recipients(
                order.grocery_store_id,
                extra_user_ids=[order.created_by],
            )

        recipient_ids = [uid for uid in recipient_ids if uid != actor.id]
        if not recipient_ids:
            return []

        if target_status == PurchaseOrderStatus.PENDING:
            title = f"Đơn đặt hàng mới {order_code}"
            content = (
                f"{grocery_label} vừa gửi đơn đặt hàng {order_code} "
                f"với tổng giá trị {_format_vnd(order.total_amount)}."
            )
        elif target_status == PurchaseOrderStatus.CONFIRMED:
            title = f"Đơn hàng {order_code} đã được xác nhận"
            content = (
                f"{supplier_label} đã xác nhận đơn hàng {order_code} "
                f"và đang chuẩn bị hàng."
            )
        elif target_status == PurchaseOrderStatus.SHIPPING:
            title = f"Đơn hàng {order_code} đang được giao"
            content = (
                f"{supplier_label} đã xuất kho và đang giao đơn hàng {order_code} "
                f"đến cửa hàng của bạn."
            )
        elif target_status == PurchaseOrderStatus.CANCELLED:
            title = f"Đơn hàng {order_code} đã bị hủy"
            reason_suffix = (
                f" Lý do: {order.cancellation_reason}."
                if order.cancellation_reason
                else ""
            )
            content = f"{supplier_label} đã hủy đơn hàng {order_code}.{reason_suffix}"
        elif target_status == PurchaseOrderStatus.RECEIVED:
            title = f"Đơn hàng {order_code} đã giao thành công"
            content = (
                f"{grocery_label} đã xác nhận nhận đủ hàng cho đơn {order_code} "
                f"({_format_vnd(order.total_amount)})."
            )
        else:
            title = f"Cập nhật đơn hàng {order_code}"
            content = f"Đơn hàng {order_code} đã chuyển sang trạng thái {target_status.value}."

        notifications = [
            Notification(
                user_id=uid,
                type=NotificationType.PO_STATUS_CHANGED,
                title=title[:150],
                content=content,
                purchase_order_id=order.id,
                store_inventory_id=None,
                is_read=False,
            )
            for uid in recipient_ids
        ]
        self.notification_repo.add_notifications(notifications)
        return notifications

    async def sync_low_stock_state(
        self,
        *,
        store_id: uuid.UUID,
        inventory: StoreInventory,
        product_name: str,
    ) -> None:
        if inventory.id is None:
            return
        if inventory.quantity <= inventory.low_stock_threshold:
            await self.notify_low_stock(
                store_id=store_id,
                inventory=inventory,
                product_name=product_name,
            )
            return
        resolve_fn = getattr(self.notification_repo, "resolve_low_stock_by_inventory", None)
        if callable(resolve_fn):
            await resolve_fn(inventory.id)
