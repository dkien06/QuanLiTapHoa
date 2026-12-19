import uuid
from typing import List, Optional, Tuple
from sqlalchemy import select, func
from sqlalchemy.orm import joinedload, selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.inventory import StoreInventory
from app.models.order import SalesOrder, SalesOrderItem
from datetime import datetime

class OrderRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_inventory_for_update( #xu ly ton kho
        self, store_id: uuid.UUID, product_id: uuid.UUID
    ) -> Optional[StoreInventory]:
        query = (
            select(StoreInventory)
            .with_for_update(of=StoreInventory)
            .options(joinedload(StoreInventory.product))
            .where(
                StoreInventory.store_id == store_id,
                StoreInventory.product_id == product_id
            )
        )
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    def add_order(self, order: SalesOrder):
        self.db.add(order)

    def add_order_items(self, items: List[SalesOrderItem]):
        self.db.add_all(items)

    async def get_orders_by_store(
        self,
        store_id: uuid.UUID,
        page: int = 1,
        page_size: int = 10, #mac dinh size cua page la 10
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> Tuple[List[SalesOrder], int]:
        # Lay danh sach don hang co phan trang va tong so don
        #Filter
        conditions = [SalesOrder.store_id == store_id]
        if start_date:
            conditions.append(SalesOrder.created_at >= start_date)
        if end_date:
            conditions.append(SalesOrder.created_at <= end_date)

        #Query so SaleOrder
        count_stmt = select(func.count(SalesOrder.id)).where(*conditions)
        total = (await self.db.execute(count_stmt)).scalar() or 0

        #query danh sach don co load kem items, product va cashier
        stmt = (
            select(SalesOrder)
            .where(*conditions)
            .options(
                joinedload(SalesOrder.cashier),
                selectinload(SalesOrder.items).joinedload(SalesOrderItem.product),
            )
            .order_by(SalesOrder.created_at.desc())
            .offset((page-1)*page_size)
            .limit(page_size)
        )

        result = await self.db.execute(stmt)
        orders = list(result.scalars().all())

        return orders, total

    async def get_order_by_id(
        self, store_id: uuid.UUID, order_id: uuid.UUID
    ) -> Optional[SalesOrder]:
        stmt = (
            select(SalesOrder)
            .where(SalesOrder.store_id == store_id, SalesOrder.id == order_id)
            .options(
                joinedload(SalesOrder.cashier),
                selectinload(SalesOrder.items).joinedload(SalesOrderItem.product),
            )
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_custom_names_by_product_ids(
        self, store_id: uuid.UUID, product_ids: List[uuid.UUID]
    ) -> dict[uuid.UUID, str]:
        if not product_ids:
            return {}
        stmt = select(StoreInventory.product_id, StoreInventory.custom_name).where(
            StoreInventory.store_id == store_id,
            StoreInventory.product_id.in_(product_ids),
            StoreInventory.custom_name.is_not(None),
        )
        result = await self.db.execute(stmt)
        return {pid: cname for pid, cname in result.all() if cname}



# Hiện tại OrderRepository đang tạm làm thêm việc của Kho(Inventory) và Thông báo (Notification).
# Khi có thời gian tối ưu kiến trúc (Clean Architecture), bạn hãy làm 2 bước sau:
#
# 1. TÁCH KHO SANG: app/repository/inventory.py
#    - Chuyển hàm `get_inventory_for_update` sang class `InventoryRepository`.
#
# 2. TÁCH THÔNG BÁO SANG: app/repository/notification.py
#    - Chuyển hàm `add_notifications` sang class `NotificationRepository`.
#
# -> Khi đó, OrderRepository ở file này sẽ chỉ giữ lại đúng 2 hàm:
#    `add_order` và `add_order_items`.
#
