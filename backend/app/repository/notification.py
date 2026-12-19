from __future__ import annotations

import uuid
from typing import Sequence

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import NotificationType
from app.models.notification import Notification


class NotificationRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    def add_notifications(self, notifications: Sequence[Notification]) -> None:
        if notifications:
            self.db.add_all(list(notifications))

    async def list_by_user(
        self,
        user_id: uuid.UUID,
        unread_only: bool = False,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Notification], int]:
        conditions = [Notification.user_id == user_id]
        if unread_only:
            conditions.append(Notification.is_read.is_(False))

        count_stmt = select(func.count(Notification.id)).where(*conditions)
        total = int((await self.db.execute(count_stmt)).scalar() or 0)

        stmt = (
            select(Notification)
            .where(*conditions)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        result = await self.db.execute(stmt)
        items = list(result.scalars().all())
        return items, total

    async def count_unread(self, user_id: uuid.UUID) -> int:
        stmt = select(func.count(Notification.id)).where(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
        )
        return int((await self.db.execute(stmt)).scalar() or 0)

    async def get_by_id_for_user(
        self, notification_id: uuid.UUID, user_id: uuid.UUID
    ) -> Notification | None:
        stmt = select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def mark_as_read(
        self, notification_id: uuid.UUID, user_id: uuid.UUID
    ) -> Notification | None:
        notification = await self.get_by_id_for_user(notification_id, user_id)
        if notification is None:
            return None
        notification.is_read = True
        return notification

    async def mark_all_as_read(self, user_id: uuid.UUID) -> int:
        stmt = (
            update(Notification)
            .where(
                Notification.user_id == user_id,
                Notification.is_read.is_(False),
            )
            .values(is_read=True)
        )
        result = await self.db.execute(stmt)
        return int(result.rowcount or 0)

    async def get_unread_low_stock_by_inventory(
        self,
        store_inventory_id: uuid.UUID,
        user_ids: Sequence[uuid.UUID],
    ) -> list[Notification]:
        if not user_ids:
            return []
        stmt = select(Notification).where(
            Notification.type == NotificationType.LOW_STOCK,
            Notification.store_inventory_id == store_inventory_id,
            Notification.is_read.is_(False),
            Notification.user_id.in_(list(user_ids)),
        )
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get_unread_low_stock_user_ids(
        self,
        store_inventory_id: uuid.UUID,
        user_ids: Sequence[uuid.UUID],
    ) -> set[uuid.UUID]:
        if not user_ids:
            return set()
        stmt = select(Notification.user_id).where(
            Notification.type == NotificationType.LOW_STOCK,
            Notification.store_inventory_id == store_inventory_id,
            Notification.is_read.is_(False),
            Notification.user_id.in_(list(user_ids)),
        )
        result = await self.db.execute(stmt)
        return set(result.scalars().all())

    async def resolve_low_stock_by_inventory(
        self, store_inventory_id: uuid.UUID
    ) -> int:
        stmt = (
            update(Notification)
            .where(
                Notification.type == NotificationType.LOW_STOCK,
                Notification.store_inventory_id == store_inventory_id,
                Notification.is_read.is_(False),
            )
            .values(is_read=True)
        )
        result = await self.db.execute(stmt)
        return int(result.rowcount or 0)
