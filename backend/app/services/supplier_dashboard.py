from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import PurchaseOrderStatus, StoreType
from app.models.store import Store
from app.repository.supplier_dashboard import SupplierDashboardRepository
from app.schemas.supplier_dashboard import (
    SupplierDashboardOrder,
    SupplierDashboardOrderItem,
    SupplierDashboardResponse,
)


class SupplierDashboardService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repository = SupplierDashboardRepository(db)

    async def get_dashboard(self, supplier_store_id: UUID) -> SupplierDashboardResponse:
        store = await self.db.get(Store, supplier_store_id)
        if store is None or store.store_type != StoreType.SUPPLIER:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Chỉ tài khoản nhà cung ứng mới được xem dashboard này.",
            )

        local_timezone = timezone(timedelta(hours=7))
        now = datetime.now(local_timezone)
        month_start = datetime.combine(now.date().replace(day=1), time.min, tzinfo=local_timezone)
        # Count this month's orders only up to the current local time.
        start_utc = month_start.astimezone(timezone.utc)
        end_utc = now.astimezone(timezone.utc)

        pending = await self.repository.get_order_count(
            supplier_store_id, PurchaseOrderStatus.PENDING
        )
        confirmed = await self.repository.get_order_count(
            supplier_store_id, PurchaseOrderStatus.CONFIRMED
        )
        shipping = await self.repository.get_order_count(
            supplier_store_id, PurchaseOrderStatus.SHIPPING
        )
        total_stock = await self.repository.get_total_stock(supplier_store_id)
        monthly_value = await self.repository.get_monthly_order_value(
            supplier_store_id, start_utc, end_utc
        )
        orders = await self.repository.get_open_orders(supplier_store_id)

        open_orders = []
        for order, retailer_name in orders:
            order_items = [
                SupplierDashboardOrderItem(
                    product_id=item.product_id,
                    name=item.product.original_name if item.product else "Sản phẩm không xác định",
                    barcode=item.product.barcode if item.product else "",
                    quantity=item.quantity,
                    unit_price=item.unit_price,
                    subtotal=item.quantity * item.unit_price,
                )
                for item in order.items
            ]
            open_orders.append(
                SupplierDashboardOrder(
                    id=order.id,
                    order_code=f"PO-{str(order.id)[:8].upper()}",
                    status=order.status,
                    created_at=order.created_at,
                    retailer_name=retailer_name,
                    total_amount=order.total_amount,
                    items=order_items,
                )
            )

        return SupplierDashboardResponse(
            pending_orders=pending,
            confirmed_orders=confirmed,
            shipping_orders=shipping,
            total_stock_quantity=total_stock,
            monthly_order_value=Decimal(monthly_value),
            open_orders=open_orders,
        )
