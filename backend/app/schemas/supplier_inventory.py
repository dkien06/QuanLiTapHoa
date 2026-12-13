from datetime import datetime
from decimal import Decimal
from typing import List
import uuid

from pydantic import BaseModel, Field


class SupplierInventoryItem(BaseModel):
    product_id: uuid.UUID
    barcode: str
    name: str
    category_name: str
    store_category_id: uuid.UUID | None = None
    store_category_name: str | None = None
    image_url: str | None = None
    wholesale_price: Decimal
    production_cost: Decimal
    min_stock_alert: int
    stock_quantity: int
    updated_at: datetime


class SupplierInventoryStats(BaseModel):
    total_products: int
    total_stock_quantity: int
    low_stock_count: int


class SupplierInventoryResponse(BaseModel):
    items: List[SupplierInventoryItem]
    stats: SupplierInventoryStats


class SupplierInventorySearchResponse(BaseModel):
    items: List[SupplierInventoryItem]


class SupplierStockUpdateRequest(BaseModel):
    quantity: int | None = Field(default=None, ge=-2_147_483_647, le=2_147_483_647)
    mode: str = Field(default="absolute", pattern="^(absolute|delta)$")
    category_id: uuid.UUID | None = None
    wholesale_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    production_cost: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    min_stock_alert: int | None = Field(default=None, ge=0, le=2_147_483_647)


class SupplierStockAdjustmentRequest(BaseModel):
    quantity: int = Field(ge=-2_147_483_647, le=2_147_483_647)
    mode: str = Field(default="absolute", pattern="^(absolute|delta)$")


class SupplierStockUpdateResponse(SupplierInventoryItem):
    pass
