from datetime import datetime
from decimal import Decimal
from typing import List
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enums import PurchaseOrderStatus


class SupplierDashboardOrderItem(BaseModel):
    product_id: UUID
    name: str
    barcode: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal


class SupplierDashboardOrder(BaseModel):
    id: UUID
    order_code: str
    status: PurchaseOrderStatus
    created_at: datetime
    retailer_name: str
    total_amount: Decimal
    items: List[SupplierDashboardOrderItem]


class SupplierDashboardResponse(BaseModel):
    pending_orders: int
    confirmed_orders: int
    shipping_orders: int
    total_stock_quantity: int
    monthly_order_value: Decimal
    open_orders: List[SupplierDashboardOrder]

    model_config = ConfigDict(from_attributes=True)
