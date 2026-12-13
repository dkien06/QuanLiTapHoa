import uuid
from datetime import datetime
from decimal import Decimal
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class InventorySuggestionItem(BaseModel):
    product_id: uuid.UUID
    barcode: str
    name: str
    unit: Optional[str] = None
    selling_price: Decimal
    stock_quantity: int
    category_name: Optional[str] = None
    image_url: Optional[str] = None


class InventorySuggestionResponse(BaseModel):
    items: List[InventorySuggestionItem]
    count: int

    model_config = ConfigDict(from_attributes=True)


class InventoryListItem(BaseModel):
    product_id: uuid.UUID
    barcode: str
    name: str
    unit: Optional[str] = None
    category_id: Optional[uuid.UUID] = None
    category_name: Optional[str] = None
    system_category_name: Optional[str] = None
    image_url: Optional[str] = None
    stock_quantity: int
    cost_price: Decimal
    selling_price: Decimal
    min_stock_alert: int
    status: str
    updated_at: datetime


class InventoryStatsResponse(BaseModel):
    total_products: int
    total_stock_quantity: int
    low_stock_count: int
    critical_count: int
    total_cost_value: Decimal
    total_retail_value: Decimal


class InventoryListResponse(BaseModel):
    items: List[InventoryListItem]
    page: int
    page_size: int
    total: int
    total_pages: int
    categories: List[str]
    stats: InventoryStatsResponse


class InventoryUpdateRequest(BaseModel):
    selling_price: Optional[Decimal] = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    cost_price: Optional[Decimal] = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    min_stock_alert: Optional[int] = Field(default=None, ge=0, le=2_147_483_647)
    category_id: Optional[uuid.UUID] = None
    quantity: Optional[int] = Field(default=None, ge=-2_147_483_647, le=2_147_483_647)
    mode: str = Field(default="absolute", pattern="^(absolute|delta)$")


class ManualImportRequest(BaseModel):
    supplier_name: str = Field(min_length=1, max_length=150)
    product_name: str = Field(min_length=1, max_length=255)
    barcode: str = Field(min_length=1, max_length=50)
    quantity: int = Field(gt=0, le=2_147_483_647)
    cost_price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    selling_price: Optional[Decimal] = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    note: Optional[str] = Field(default=None, max_length=1000)


class ManualImportResponse(BaseModel):
    id: uuid.UUID
    order_code: str
    type: str = "MANUAL"
    status: str = "RECEIVED"
    status_label: str = "Đã nhập kho"
    supplier_name: str
    product_id: uuid.UUID
    barcode: str
    product_name: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    total_amount: Decimal
    note: Optional[str] = None
    created_at: datetime
    received_at: datetime


class ManualImportHistoryResponse(BaseModel):
    items: List[ManualImportResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class StoreCategoryItem(BaseModel):
    id: uuid.UUID
    name: str
    product_count: int = 0


class StoreCategoryListResponse(BaseModel):
    items: List[StoreCategoryItem]


class StoreCategoryCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class StoreCategoryUpdateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class StoreCategoryDeleteRequest(BaseModel):
    move_to_category_id: Optional[uuid.UUID] = None
