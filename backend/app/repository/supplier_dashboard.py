from datetime import datetime
from decimal import Decimal
from typing import List, Tuple
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models.enums import PurchaseOrderStatus
from app.models.inventory import StoreInventory
from app.models.order import PurchaseOrder, PurchaseOrderItem
from app.models.store import Store


class SupplierDashboardRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_order_count(
        self, supplier_store_id: UUID, status: PurchaseOrderStatus
    ) -> int:
        result = await self.db.execute(
            select(func.count(PurchaseOrder.id)).where(
                PurchaseOrder.supplier_store_id == supplier_store_id,
                PurchaseOrder.status == status,
            )
        )
        return int(result.scalar_one() or 0)

    async def get_total_stock(self, supplier_store_id: UUID) -> int:
        result = await self.db.execute(
            select(func.coalesce(func.sum(StoreInventory.quantity), 0)).where(
                StoreInventory.store_id == supplier_store_id
            )
        )
        return int(result.scalar_one() or 0)

    async def get_monthly_order_value(
        self,
        supplier_store_id: UUID,
        start_at: datetime,
        end_at: datetime,
    ) -> Decimal:
        result = await self.db.execute(
            select(func.coalesce(func.sum(PurchaseOrder.total_amount), 0)).where(
                PurchaseOrder.supplier_store_id == supplier_store_id,
                PurchaseOrder.status != PurchaseOrderStatus.CANCELLED,
                PurchaseOrder.created_at >= start_at,
                PurchaseOrder.created_at < end_at,
            )
        )
        return Decimal(str(result.scalar_one() or 0))

    async def get_open_orders(
        self, supplier_store_id: UUID, limit: int = 4
    ) -> List[Tuple[PurchaseOrder, str]]:
        stmt = (
            select(PurchaseOrder, func.coalesce(Store.name, "Cửa hàng"))
            .outerjoin(
                Store,
                PurchaseOrder.grocery_store_id == Store.id,
            )
            .where(
                PurchaseOrder.supplier_store_id == supplier_store_id,
                PurchaseOrder.status.in_([
                    PurchaseOrderStatus.PENDING,
                    PurchaseOrderStatus.CONFIRMED,
                    PurchaseOrderStatus.SHIPPING,
                ]),
            )
            .options(selectinload(PurchaseOrder.items).joinedload(PurchaseOrderItem.product))
            .order_by(PurchaseOrder.created_at.desc())
            .limit(limit)
        )
        result = await self.db.execute(stmt)
        return [(order, retailer_name) for order, retailer_name in result.all()]
