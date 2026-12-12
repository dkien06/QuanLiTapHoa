from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class SupplierProductCreateResponse(BaseModel):
    product_id: UUID
    barcode: str
    name: str
    category_name: str
    supplier_category_name: str
    production_cost: Decimal
    description: Optional[str] = None
    image_url: Optional[str] = None
    wholesale_price: Decimal
    stock_quantity: int
    reused_existing_product: bool

    model_config = ConfigDict(from_attributes=True)
