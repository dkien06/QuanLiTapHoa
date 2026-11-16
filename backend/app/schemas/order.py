import uuid
from decimal import Decimal
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field
from app.models.enums import PaymentMethod

class CheckoutItemRequest(BaseModel):
    product_id: uuid.UUID
    quantity: int = Field(..., gt=0, description="Số lượng mua lớn hơn 0")

class CheckoutRequest(BaseModel):
    items: List[CheckoutItemRequest] = Field(..., min_length=1, description="Giỏ hàng có ít nhất 1 món")
    payment_method: PaymentMethod = Field(default=PaymentMethod.CASH, description="CASH hoặc TRANSFER")
    discount_amount: Decimal = Field(default=Decimal("0.00"), ge=0)


class OrderItemResponse(BaseModel):
    product_id: uuid.UUID
    quantity: int
    unit_price: Decimal
    unit_cost: Decimal

    model_config = ConfigDict(from_attributes=True)

class OrderResponse(BaseModel):
    id: uuid.UUID
    store_id: uuid.UUID
    cashier_id: uuid.UUID
    total_amount: Decimal
    discount_amount: Decimal
    payment_method: PaymentMethod
    created_at: datetime
    items: List[OrderItemResponse]

    model_config = ConfigDict(from_attributes=True)

#=========Shcemas lien quan den lich su don hang============

#Thong tin tung mon trong don hang
class OrderItemHistoryResponse(BaseModel):
    product_id: uuid.UUID
    product_name: str
    barcode: str
    quantity: int
    unit_price: Decimal
    subtotal: Decimal
    model_config = ConfigDict(from_attributes=True)

# Thong tin don hang trong danh sach
class OrderHistoryItemResponse(BaseModel): #ten lu :))
    id: uuid.UUID
    cashier_id: uuid.UUID
    cashier_name: Optional[str] = None
    total_amount: Decimal
    discount_amount: Decimal
    payment_method: PaymentMethod
    created_at: datetime
    items: List[OrderItemHistoryResponse]
    model_config = ConfigDict(from_attributes=True)

class OrderHistoryListResponse(BaseModel):
    items: List[OrderHistoryItemResponse]
    total: int
    page: int #trang hien tai dang xem
    page_size: int
    total_pages: int #tong so trang
    model_config = ConfigDict(from_attributes=True)
