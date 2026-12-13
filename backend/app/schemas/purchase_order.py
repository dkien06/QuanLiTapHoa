import uuid
from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import PurchaseOrderStatus


class PurchaseOrderCreateLine(BaseModel):
    product_id: uuid.UUID
    quantity: int = Field(gt=0, le=2_147_483_647)


class PurchaseOrderCreateRequest(BaseModel):
    supplier_id: uuid.UUID
    items: List[PurchaseOrderCreateLine] = Field(min_length=1)
    note: Optional[str] = Field(default=None, max_length=1000)


class PurchaseOrderStatusRequest(BaseModel):
    status: PurchaseOrderStatus
    reason: Optional[str] = Field(default=None, max_length=1000)


class PurchaseOrderItemResponse(BaseModel):
    product_id: uuid.UUID
    barcode: str
    name: str
    unit: str = "sản phẩm"
    quantity: int
    unit_price: Decimal
    subtotal: Decimal


class PurchaseOrderResponse(BaseModel):
    id: uuid.UUID
    order_code: str
    type: str = "B2B"
    status: PurchaseOrderStatus
    status_label: str
    supplier_id: uuid.UUID
    supplier_name: str
    supplier_phone: Optional[str] = None
    supplier_address: Optional[str] = None
    retailer_name: str
    retailer_phone: Optional[str] = None
    items: List[PurchaseOrderItemResponse]
    total_amount: Decimal
    note: Optional[str] = None
    cancellation_reason: Optional[str] = None
    created_at: datetime
    received_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class SupplierCatalogLineResponse(BaseModel):
    product_id: uuid.UUID
    barcode: str
    name: str
    unit: str = "sản phẩm"
    wholesale_price: Decimal
    min_order_quantity: int = 1
    category_name: Optional[str] = None
    image_url: Optional[str] = None
    available_quantity: int


class OrderSupplierResponse(BaseModel):
    id: uuid.UUID
    name: str
    code: str
    phone: Optional[str] = None
    address: Optional[str] = None
    catalog: List[SupplierCatalogLineResponse]
